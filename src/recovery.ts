import { invoke } from "@tauri-apps/api/core";
import { confirm } from "@tauri-apps/plugin-dialog";
import { showComparison } from "./compareview";
import { runSerialized } from "./save-binding";
import {
  changeDecision,
  draftIdFor,
  fileIdFor,
  hashText,
  isRecoverableDraft,
  shouldSnapshot,
  snapshotsToPrune,
  type DiskState,
  type DraftRecord,
  type SnapshotEntry,
} from "./recovery-policy";

const DRAFT_DEBOUNCE_MS = 1500;
const draftTimers = new Map<string, ReturnType<typeof setTimeout>>();
const diskStats = new Map<string, DiskState>();
const pendingStats = new Map<string, Promise<void>>();
// Disk versions the user answered "Keep mine" to; not asked again until the file changes again.
const keptStats = new Map<string, DiskState>();
const lastSnapshotHashes = new Map<string, string>();

export type DiscardedDraft = { file: string; name: string; path: string | null; updatedAt: number; discardedAt: number };

// Drafts this page wrote or restored. Any other draft under the same id is older unsaved text
// still waiting for a decision (after a relaunch or a reload), so it is never overwritten or cleared.
const ownDrafts = new Set<string>();

/** This page answers for the draft from now on: it was restored here, or moved in with its tab. */
export function adoptDraft(id: string): void { ownDrafts.add(id); }

/** The draft left with its tab. */
export function releaseDraft(id: string): void { ownDrafts.delete(id); }

async function writeOwnDraft(draft: DraftRecord): Promise<void> {
  if (!ownDrafts.has(draft.id)) {
    await invoke("recovery_set_aside_draft", { id: draft.id });
    ownDrafts.add(draft.id);
  }
  await invoke("recovery_write_draft", { draft });
}

export async function discardDraft(id: string): Promise<string | null> {
  const timer = draftTimers.get(id);
  if (timer) clearTimeout(timer);
  draftTimers.delete(id);
  return runSerialized(`draft:${id}`, async () => {
    const file = await invoke<string | null>("recovery_discard_draft", { id });
    ownDrafts.delete(id);
    return file;
  });
}

export function listDiscarded(): Promise<DiscardedDraft[]> {
  return invoke("recovery_list_discarded");
}

export function bringBackDiscarded(file: string): Promise<void> {
  return invoke("recovery_restore_discarded", { file });
}

export function clearDraftById(id: string): void {
  void runSerialized(`draft:${id}`, () => invoke("recovery_clear_draft", { id })).catch(() => {});
}

type DraftInput = {
  windowId: string; tabId: string; path: string | null; name: string; contents: string; replacedDraftId?: string;
};

export async function writeDraftNow(record: DraftInput): Promise<void> {
  const id = draftIdFor(record.path, record.tabId);
  const timer = draftTimers.get(id);
  if (timer) clearTimeout(timer);
  draftTimers.delete(id);
  await runSerialized(`draft:${id}`, () => writeOwnDraft({ id, path: record.path, name: record.name, contents: record.contents, updatedAt: Date.now(), windowId: record.windowId }));
  if (record.replacedDraftId && record.replacedDraftId !== id) {
    const previous = record.replacedDraftId;
    await runSerialized(`draft:${previous}`, () => invoke("recovery_clear_draft", { id: previous }));
  }
}

export function scheduleDraft(record: {
  windowId: string;
  tabId: string;
  path: string | null;
  name: string;
  contents: string;
  replacedDraftId?: string;
}): void {
  const id = draftIdFor(record.path, record.tabId);
  const existing = draftTimers.get(id);
  if (existing) clearTimeout(existing);
  draftTimers.set(
    id,
    setTimeout(() => {
      draftTimers.delete(id);
      const draft: DraftRecord = {
        id,
        path: record.path,
        name: record.name,
        contents: record.contents,
        updatedAt: Date.now(),
        windowId: record.windowId,
      };
      void runSerialized(`draft:${id}`, () => writeOwnDraft(draft))
        .then(() => {
          // A restored draft is superseded once the tab's own draft holds newer text.
          if (record.replacedDraftId && record.replacedDraftId !== id) clearDraftById(record.replacedDraftId);
        })
        .catch(() => {});
    }, DRAFT_DEBOUNCE_MS),
  );
}

export function clearDraft(path: string | null, tabId: string): void {
  const id = draftIdFor(path, tabId);
  const existing = draftTimers.get(id);
  if (existing) {
    clearTimeout(existing);
    draftTimers.delete(id);
  }
  void runSerialized(`draft:${id}`, async () => {
    if (!ownDrafts.delete(id)) return;
    await invoke("recovery_clear_draft", { id });
  }).catch(() => {});
}

export async function restoreDrafts(deps: {
  review: () => void;
  restoreAll: () => void;
  host: HTMLElement;
  /** Recovered drafts still waiting for a decision; 0 once Restore all is chosen. Later keeps them pending. */
  onPending?: (count: number) => void;
  /** The window's page stopped and started again while other windows went on. */
  reloaded?: boolean;
}): Promise<void> {
  let drafts: DraftRecord[];
  // A tab of this window that holds the draft, such as one just moved here, lost nothing.
  try { drafts = (await invoke<DraftRecord[]>("recovery_list_drafts")).filter(draft => isRecoverableDraft(draft) && !ownDrafts.has(draft.id)); }
  catch { return; }
  // A draft of a note open in another window is that window's unsaved text, not something lost here.
  // At launch a restored window can have a note open whose draft is from the last session: that one counts.
  if (deps.reloaded || drafts.some(draft => draft.thisRun)) {
    const elsewhere = await Promise.all(drafts.map(({ path, thisRun }) =>
      path && (deps.reloaded || thisRun) ? invoke<boolean>("document_owned_elsewhere", { path }).catch(() => false) : false));
    drafts = drafts.filter((_, index) => !elsewhere[index]);
  }
  if (!drafts.length) return;
  deps.host.querySelector(".recovery-banner")?.remove();
  const banner = document.createElement("div");
  banner.className = "recovery-banner";
  const summary = document.createElement("span");
  summary.textContent = `BugText recovered ${drafts.length} unsaved ${drafts.length === 1 ? "document" : "documents"} ${deps.reloaded ? "after this window reloaded" : "from your last session"}.`;
  const actions = document.createElement("span"); actions.className = "recovery-actions";
  const review = document.createElement("button"); review.type = "button"; review.textContent = "Review…";
  review.addEventListener("click", deps.review);
  const restore = document.createElement("button"); restore.type = "button"; restore.textContent = "Restore all";
  restore.addEventListener("click", () => { deps.restoreAll(); banner.remove(); });
  const later = document.createElement("button"); later.type = "button"; later.textContent = "Later ✕";
  later.addEventListener("click", () => banner.remove());
  actions.append(review, restore, later); banner.append(summary, actions);
  const header = deps.host.querySelector(".editor-header");
  if (header) header.after(banner); else deps.host.prepend(banner);
  deps.onPending?.(drafts.length);
}

async function statOf(path: string): Promise<DiskState> {
  try {
    return await invoke<{ mtimeMs: number; size: number }>("file_stat", {
      path,
    });
  } catch {
    return null;
  }
}

export async function recordStat(path: string): Promise<void> {
  const pending = statOf(path).then((stat) => {
    diskStats.set(path, stat);
    keptStats.delete(path);
  });
  pendingStats.set(path, pending);
  await pending;
  if (pendingStats.get(path) === pending) pendingStats.delete(path);
}

export async function readRecordedStat(path: string): Promise<DiskState> {
  await pendingStats.get(path);
  return diskStats.get(path) ?? null;
}

export function restoreRecordedStat(path: string, stat: DiskState): void {
  diskStats.set(path, stat);
  keptStats.delete(path);
}

export function forgetStat(path: string): void {
  diskStats.delete(path);
  pendingStats.delete(path);
  keptStats.delete(path);
}

export async function hasDiskChanged(path: string): Promise<boolean> {
  await pendingStats.get(path);
  const recorded = diskStats.get(path) ?? null;
  const current = await statOf(path);
  const decision = changeDecision(recorded, current, true);
  return decision === "conflict";
}

type ExternalChangeDeps = {
  /** Replaces the tab's text; returns false when the tab kept its own. */
  reload: (text: string, options: { discardEdits: boolean }) => boolean;
  markDirty: () => void;
  host: HTMLElement;
};
type ExternalChangeResult = "unchanged" | "reload" | "conflict" | "deleted" | "kept";
const checking = new Map<string, Promise<ExternalChangeResult>>();

/**
 * Compares an open file with the disk and, when both changed, asks once. A check
 * already running for the same file is joined, so focus and refresh arriving
 * together do not show the dialog twice.
 */
export function checkExternalChange(
  path: string,
  dirty: boolean,
  bufferText: string,
  deps: ExternalChangeDeps,
): Promise<ExternalChangeResult> {
  const running = checking.get(path);
  if (running) return running;
  const run = checkExternalChangeOnce(path, dirty, bufferText, deps).finally(() => {
    if (checking.get(path) === run) checking.delete(path);
  });
  checking.set(path, run);
  return run;
}

async function checkExternalChangeOnce(
  path: string,
  dirty: boolean,
  bufferText: string,
  deps: ExternalChangeDeps,
): Promise<ExternalChangeResult> {
  await pendingStats.get(path);
  const current = await statOf(path);
  const decision = changeDecision(diskStats.get(path) ?? null, current, dirty);
  if (decision === "unchanged") return decision;
  if (decision === "conflict" && keptStats.has(path) && changeDecision(keptStats.get(path)!, current, true) === "unchanged") return "kept";
  if (decision === "deleted") {
    deps.markDirty();
    return decision;
  }
  if (decision === "reload") {
    try {
      const text = await invoke<string>("read_file", { path });
      if (!deps.reload(text, { discardEdits: false })) return "kept";
      diskStats.set(path, current);
      return "reload";
    } catch {
      return "kept";
    }
  }

  const shouldReload = await confirm(
    `"${path}" changed on disk. Reload it and discard your unsaved changes?`,
    {
      title: "File changed on disk",
      kind: "warning",
      okLabel: "Reload",
      cancelLabel: "Keep mine",
    },
  );
  if (shouldReload) {
    try {
      const text = await invoke<string>("read_file", { path });
      // A refused reload leaves the change recorded as unseen, so Save still warns.
      if (!deps.reload(text, { discardEdits: true })) return "kept";
      diskStats.set(path, current);
      return "reload";
    } catch {
      return "kept";
    }
  }

  keptStats.set(path, current);
  try {
    const onDisk = await invoke<string>("read_file", { path });
    showComparison(
      deps.host,
      { name: "On disk", path, text: onDisk },
      { name: "In editor (mine)", path, text: bufferText },
    );
  } catch {
    // The user's buffer remains authoritative if the comparison cannot be loaded.
  }
  return "kept";
}

async function writeSnapshot(
  path: string,
  contents: string,
  label?: string,
  required = false,
): Promise<void> {
  const fileId = fileIdFor(path);
  const ts = Date.now();
  try {
    if (label === undefined) {
      await invoke("recovery_save_snapshot", { fileId, ts, contents });
    } else {
      await invoke("recovery_save_snapshot_labeled", {
        fileId,
        ts,
        contents,
        label,
      });
    }
    lastSnapshotHashes.set(fileId, hashText(contents));
  } catch (error) {
    if (required) throw error;
    // Version history is best-effort and must never block a real save.
    return;
  }
  await pruneSnapshots(fileId);
}

/** Pruning old copies never fails a snapshot: the new copy is already saved. */
async function pruneSnapshots(fileId: string): Promise<void> {
  try {
    const entries = await invoke<SnapshotEntry[]>("recovery_list_snapshots", {
      fileId,
    });
    const timestamps = snapshotsToPrune(entries, Date.now());
    if (timestamps.length > 0) {
      await invoke("recovery_delete_snapshots", { fileId, timestamps });
    }
  } catch {
    // Old copies stay until the next snapshot prunes them.
  }
}

async function writeBinarySnapshot(
  path: string,
  bytes: Uint8Array,
  label: string,
): Promise<void> {
  const fileId = fileIdFor(path);
  const ts = Date.now();
  try {
    await invoke("recovery_save_snapshot_bytes_labeled", {
      fileId,
      ts,
      bytes: Array.from(bytes),
      label,
    });
    const entries = await invoke<SnapshotEntry[]>("recovery_list_snapshots", {
      fileId,
    });
    const timestamps = snapshotsToPrune(entries, Date.now());
    if (timestamps.length > 0) {
      await invoke("recovery_delete_snapshots", { fileId, timestamps });
    }
  } catch {
    // Version history is best-effort and must never block a real save.
  }
}

export async function snapshotOnSave(
  path: string,
  contents: string,
): Promise<void> {
  const fileId = fileIdFor(path);
  const hash = hashText(contents);
  if (!lastSnapshotHashes.has(fileId)) {
    try {
      const entries = await listSnapshots(path);
      if (entries[0]) {
        lastSnapshotHashes.set(
          fileId,
          hashText(await readSnapshot(path, entries[0].ts)),
        );
      }
    } catch {
      // If the existing history cannot be read, save a fresh safety snapshot.
    }
  }
  if (!shouldSnapshot(lastSnapshotHashes.get(fileId) ?? null, hash)) return;
  await writeSnapshot(path, contents);
}

/**
 * Before a save replaces a file version the tab never loaded, puts that version in the
 * history. `known` is the text the tab last loaded or saved. Throws when the copy cannot
 * be stored, so the save stops and nothing is lost.
 */
export async function keepReplacedFile(path: string, known: string | undefined, next: string): Promise<void> {
  if ((await statOf(path)) === null) return;
  try {
    const onDisk = await invoke<string>("read_file", { path });
    if (onDisk === known || onDisk === next) return;
    // Typing during a save leaves `known` one save behind; that save is already in the history.
    if (lastSnapshotHashes.get(fileIdFor(path)) === hashText(onDisk)) return;
    await writeSnapshot(path, onDisk, "Before overwrite", true);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`BugText could not keep a copy of the version on disk, so the note was not saved. Try again, or use Save As to keep both. (${reason})`);
  }
}

export async function manualSnapshot(
  path: string,
  contents: string,
  label?: string,
  required = false,
): Promise<void> {
  await writeSnapshot(path, contents, label, required);
}

export async function manualBinarySnapshot(
  path: string,
  bytes: Uint8Array,
  label: string,
): Promise<void> {
  await writeBinarySnapshot(path, bytes, label);
}

export async function listSnapshots(path: string): Promise<SnapshotEntry[]> {
  try {
    return await invoke<SnapshotEntry[]>("recovery_list_snapshots", {
      fileId: fileIdFor(path),
    });
  } catch {
    return [];
  }
}

export function readSnapshot(path: string, ts: number): Promise<string> {
  return invoke<string>("recovery_read_snapshot", {
    fileId: fileIdFor(path),
    ts,
  });
}

export async function readBinarySnapshot(
  path: string,
  ts: number,
): Promise<Uint8Array> {
  const bytes = await invoke<number[]>("recovery_read_snapshot_bytes", {
    fileId: fileIdFor(path),
    ts,
  });
  return new Uint8Array(bytes);
}
