import { hashText } from "../hash";
import { loadProperties } from "../properties/loader";
import type { Backlinks } from "./backlinks";
import { applyEdits, checkRevision, singleDiff, type TextChange } from "./edits";
import { createSnapshotThrottle } from "./snapshot-throttle";
import { failure, MESSAGES, type McpFailure } from "./errors";
import { sliceLines } from "./line-range";
import { propertyChanges, withProperties } from "./properties";

const MAX_BYTES = 1_000_000;
const outside = () => failure("outside_folder", MESSAGES.outside);
const extension = () => failure("extension", MESSAGES.extension);
const tooLarge = () => failure("too_large", MESSAGES.tooLarge);
const conflict = () => failure("conflict", MESSAGES.conflict);
const diskConflict = () => failure("conflict", MESSAGES.diskConflict);

export type McpRequest = {
  requestId: string;
  client: string;
  tool: string;
  args: any;
};

export type HandlerDeps = {
  findOpenTab(path: string): { id: string; dirty: boolean; kind: "text" | "other" } | null;
  getText(id: string): string;
  applyChanges(id: string, changes: TextChange[]): void;
  saveTab(id: string): Promise<void>;
  readDisk(path: string): Promise<string>;
  /** Writes only if the file still holds `expected`; false when it does not. */
  writeDiskAtomic(path: string, text: string, expected: string): Promise<boolean>;
  /** Creates the file only if nothing is there yet; false when something is. */
  createDiskNew(path: string, text: string): Promise<boolean>;
  snapshot(path: string, text: string, label: string): Promise<void>;
  diskChanged(path: string): Promise<boolean>;
  /** Takes the file's current text into a tab without unsaved edits; does nothing to one that has some. */
  reloadTab(id: string): Promise<void>;
  refreshExplorer(): void;
  /** `folder` limits results to notes inside it, before the top `k` are taken. */
  searchIndex(q: string, k: number, folder?: string): Promise<{ path: string; snippet: string; score: number }[]>;
  /** Links to the note at `relative` inside this window's folder. */
  backlinks(relative: string): Promise<Backlinks>;
  activeSelection(): {
    path: string | null;
    kind: "text" | "other";
    text: string;
    selections: { text: string; fromLine: number; toLine: number }[];
  } | null;
  notice(client: string, path: string, undo: () => Promise<void>, stillAgentResult: () => boolean): void;
};

export type McpResult = { ok: true; result: unknown } | McpFailure;

function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

function isTextPath(path: string): boolean {
  return /\.(md|markdown|txt)$/i.test(path);
}

function isMarkdownPath(path: string): boolean {
  return /\.(md|markdown)$/i.test(path);
}

function success(result: unknown): McpResult { return { ok: true, result }; }

function optionalInteger(value: unknown): number | undefined | null {
  if (value === undefined || value === null) return undefined;
  return Number.isInteger(value) ? (value as number) : null;
}

export function createMcpHandler(deps: HandlerDeps): {
  handle(req: McpRequest): Promise<McpResult>;
} {
  const throttle = createSnapshotThrottle(() => Date.now());
  const queues = new Map<string, Promise<unknown>>();

  /** Saves the copy an agent edit can be undone from; refuses the edit if it fails. */
  async function requireSnapshot(path: string, text: string, label: string): Promise<McpResult | null> {
    try {
      await deps.snapshot(path, text, label);
      return null;
    } catch {
      return failure("snapshot_failed", MESSAGES.snapshotFailed);
    }
  }

  function enqueue(path: string, operation: () => Promise<McpResult>): Promise<McpResult> {
    const previous = queues.get(path) ?? Promise.resolve();
    const current = previous.catch(() => {}).then(operation);
    const tail = current.then(() => undefined, () => undefined);
    queues.set(path, tail);
    void tail.finally(() => {
      if (queues.get(path) === tail) queues.delete(path);
    });
    return current;
  }

  async function readNote(path: string, tabPath: string, args: any): Promise<McpResult> {
    if (!isTextPath(path)) return extension();
    const from = optionalInteger(args?.from_line);
    const count = optionalInteger(args?.line_count);
    if (from === null || count === null || (from === undefined && count !== undefined))
      return failure("invalid_args", "from_line and line_count must be whole numbers, and line_count needs from_line.");
    const tab = deps.findOpenTab(tabPath);
    if (tab?.kind === "other") return extension();
    const text = tab ? deps.getText(tab.id) : await deps.readDisk(path);
    if (byteLength(text) > MAX_BYTES) return tooLarge();
    const base = { revision: hashText(text), open: !!tab, dirty: tab?.dirty ?? false };
    if (from === undefined)
      return success({ text, ...base, total_lines: text.split("\n").length });
    const slice = sliceLines(text, from, count);
    if (!slice.ok)
      return slice.reason === "out_of_range"
        ? failure("out_of_range", "from_line is past the end of the note.")
        : failure("invalid_args", "from_line and line_count must be 1 or more.");
    return success({
      text: slice.text, ...base,
      total_lines: slice.totalLines, from_line: from, line_count: slice.lineCount, next_from_line: slice.next,
    });
  }

  async function readProperties(path: string, tabPath: string): Promise<McpResult> {
    if (!isMarkdownPath(path)) return failure("extension", MESSAGES.markdownOnly);
    const yaml = await loadProperties();
    const tab = deps.findOpenTab(tabPath);
    const text = tab ? deps.getText(tab.id) : await deps.readDisk(path);
    if (byteLength(text) > MAX_BYTES) return tooLarge();
    const base = { revision: hashText(text), open: !!tab, dirty: tab?.dirty ?? false };
    const read = yaml.readProperties(text);
    if (read && !read.ok) return success({ properties: null, problem: `${read.error} (line ${read.line}).`, ...base });
    return success({ properties: read?.props ?? {}, ...base });
  }

  async function backlinks(path: string, args: any): Promise<McpResult> {
    if (!isMarkdownPath(path) || typeof args?.relative !== "string") return failure("extension", MESSAGES.markdownOnly);
    const limit = optionalInteger(args.limit) === undefined ? 50 : args.limit;
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) return failure("invalid_args", "limit must be a whole number from 1 to 200.");
    const { links, incomplete } = await deps.backlinks(args.relative);
    return success({ path, backlinks: links.slice(0, limit), total: links.length, truncated: links.length > limit, incomplete });
  }

  async function updateProperties(req: McpRequest): Promise<McpResult> {
    if (!isMarkdownPath(req.args.path)) return failure("extension", MESSAGES.markdownOnly);
    const yaml = await loadProperties();
    const wanted = propertyChanges(req.args, yaml.validKey);
    if ("ok" in wanted) return wanted;
    return changeNote(req, before => {
      const next = withProperties(before, wanted, yaml);
      return next.ok ? { ok: true, text: next.text, changes: singleDiff(before, next.text) } : next;
    });
  }

  async function updateNote(req: McpRequest): Promise<McpResult> {
    const { edits, text } = req.args;
    const hasEdits = Array.isArray(edits);
    if (hasEdits === (typeof text === "string")) return failure("invalid_args", MESSAGES.eitherEditsOrText);
    // The whole-text form always needs a revision; the edits form checks one when given.
    if (hasEdits) return changeNote(req, before => {
      const applied = applyEdits(before, edits);
      return applied.ok ? applied : failure("edit_failed", applied.error);
    });
    return changeNote(req, before => ({ ok: true, text, changes: [{ from: 0, to: before.length, insert: text }] }), true);
  }

  /** The one way an agent changes a note: revision, recovery copy, conflict checks, then the tab or the file. */
  async function changeNote(
    req: McpRequest,
    change: (before: string) => { ok: true; text: string; changes: TextChange[] } | McpFailure,
    needsRevision = false,
  ): Promise<McpResult> {
    const { path } = req.args;
    if (!isTextPath(path)) return extension();
    const tabPath = typeof req.args?.tabPath === "string" ? req.args.tabPath : path;
    let tab = deps.findOpenTab(tabPath);
    // The native side sent this here because the tab was open here. It has moved or closed
    // since, and may be open in another window: writing the file would bypass that editor.
    if (!tab && typeof req.args?.tabPath === "string") return conflict();
    const operationPath = tab ? tabPath : path;
    if (tab?.kind === "other") return extension();
    // Another app wrote the file since the tab read it. Saving the tab would drop that text,
    // so a tab without edits takes it first; with edits on both sides only the owner can choose.
    if (tab && (await deps.diskChanged(operationPath))) {
      if (deps.findOpenTab(tabPath)?.dirty) return diskConflict();
      await deps.reloadTab(tab.id);
      tab = deps.findOpenTab(tabPath);
      if (!tab) return conflict();
      if (await deps.diskChanged(operationPath)) return tab.dirty ? diskConflict() : conflict();
    }
    const before = tab ? deps.getText(tab.id) : await deps.readDisk(path);
    if (byteLength(before) > MAX_BYTES) return tooLarge();

    if (needsRevision || req.args.revision !== undefined) {
      const revisionError = checkRevision(before, req.args.revision);
      if (revisionError) return failure("stale_revision", revisionError);
    }
    const changed = change(before);
    if (!changed.ok) return changed;
    const { text: next, changes } = changed;
    if (next === before && !tab?.dirty) return success({ revision: hashText(next), saved: true, snapshot: false });
    if (byteLength(next) > MAX_BYTES) return tooLarge();

    let snapshot = false;
    if (!tab) {
      if (throttle.due(operationPath, req.client, false)) {
        const refused = await requireSnapshot(operationPath, before, `Before ${req.client} edit`);
        if (refused) return refused;
        throttle.record(operationPath, req.client);
        snapshot = true;
      }
      // Opened in a tab meanwhile: writing under it would bypass the editor.
      if (deps.findOpenTab(tabPath)) return conflict();
      if (!(await deps.writeDiskAtomic(path, next, before))) return conflict();
      return success({ revision: hashText(next), saved: true, snapshot });
    }

    if (throttle.due(operationPath, req.client, tab.dirty)) {
      const refused = await requireSnapshot(operationPath, before, `Before ${req.client} edit`);
      if (refused) return refused;
      throttle.record(operationPath, req.client);
      snapshot = true;
    }
    // Another app may have written the file, or the owner typed or closed the tab, while
    // the snapshot was saved.
    if (await deps.diskChanged(operationPath)) return conflict();
    if (deps.findOpenTab(tabPath)?.id !== tab.id || deps.getText(tab.id) !== before) return conflict();
    deps.applyChanges(tab.id, changes);
    await deps.saveTab(tab.id);
    const finalText = next;
    deps.notice(
      req.client,
      operationPath,
      async () => {
        deps.applyChanges(tab.id, [{ from: 0, to: deps.getText(tab.id).length, insert: before }]);
        await deps.saveTab(tab.id);
      },
      () => deps.getText(tab.id) === finalText,
    );
    return success({ revision: hashText(next), saved: true, snapshot });
  }

  async function handle(req: McpRequest): Promise<McpResult> {
    try {
      switch (req.tool) {
        case "read_note": {
          const path = req.args?.path;
          if (typeof path !== "string") return outside();
          return await readNote(path, typeof req.args?.tabPath === "string" ? req.args.tabPath : path, req.args);
        }
        case "update_note": {
          const path = req.args?.path;
          if (typeof path !== "string") return outside();
          return await enqueue(path, () => updateNote(req));
        }
        case "read_properties": {
          const path = req.args?.path;
          if (typeof path !== "string") return outside();
          return await readProperties(path, typeof req.args.tabPath === "string" ? req.args.tabPath : path);
        }
        case "update_properties": {
          const path = req.args?.path;
          if (typeof path !== "string") return outside();
          return await enqueue(path, () => updateProperties(req));
        }
        case "get_backlinks": {
          const path = req.args?.path;
          if (typeof path !== "string") return outside();
          return await backlinks(path, req.args);
        }
        case "create_note": {
          const { path, text } = req.args ?? {};
          if (typeof path !== "string" || !isTextPath(path)) return extension();
          if (typeof text !== "string") return failure("invalid_args", "Note text is required.");
          if (byteLength(text) > MAX_BYTES) return tooLarge();
          // Rust creates only if nothing is there, so two creators cannot both succeed.
          if (!(await deps.createDiskNew(path, text))) return failure("exists", MESSAGES.exists);
          deps.refreshExplorer();
          return success({ path, created: true, revision: hashText(text) });
        }
        case "get_selection": {
          const active = deps.activeSelection();
          if (!active) return success({ path: null, selections: [], revision: null });
          if (active.kind !== "text") return extension();
          if (byteLength(active.text) > MAX_BYTES) return tooLarge();
          return success({ path: active.path, selections: active.selections, revision: hashText(active.text) });
        }
        case "search": {
          const query = typeof req.args?.query === "string" ? req.args.query : "";
          const limit = Math.max(1, Math.min(20, Number.isInteger(req.args?.limit) ? req.args.limit : 8));
          const folder = typeof req.args?.folder === "string" ? req.args.folder : undefined;
          return success((await deps.searchIndex(query, limit, folder)).slice(0, limit));
        }
        default:
          return failure("invalid_args", "Unknown tool.");
      }
    } catch (error) {
      return failure("failed", error instanceof Error ? error.message : String(error));
    }
  }

  return { handle };
}
