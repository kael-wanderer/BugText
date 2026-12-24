/** Files one Quick Note entry: the destination is on disk first, and only then does the entry become a link. */
import { writeCapture, type CaptureWriteDeps } from "../capture/write";
import type { ResolvedTarget } from "../capture/targets";
import { formatLinkTarget } from "../links/parse";
import { editedText, type RenameWriter } from "../links/rename-plan";
import { filedText, findEntry, linkEdit, taskEdit, type EntryEdit, type QuickEntry } from "./model";

export type EntryJob = { path: string; source: string; entry: QuickEntry };
export type Filed = { path: string; title: string; text: string };
export type EntryDeps = {
  capture: CaptureWriteDeps;
  source: RenameWriter;
  /** The file's text on disk, never an open tab's. */
  onDisk(path: string): Promise<string>;
};
export type Refusal = "changed" | "failed" | "destination";

const samePath = (a: string, b: string): boolean => a.normalize("NFC").toLowerCase() === b.normalize("NFC").toLowerCase();

/** One edit of the source note, at the entry's exact place: one undo step in an open tab, a Recovery copy first on disk. */
async function editSource(job: EntryJob, deps: EntryDeps, change: (entry: QuickEntry) => EntryEdit): Promise<Refusal | null> {
  const open = deps.source.findOpen(job.path);
  try {
    const text = open ? open.text : await deps.source.read(job.path);
    const entry = findEntry(job.entry, job.source, text);
    if (!entry) return "changed";
    const edit = change(entry);
    if (open) { open.apply([edit]); return null; }
    await deps.source.snapshot(job.path, text);
    await deps.source.write(job.path, editedText(text, [{ ...edit, line: entry.line, before: "", inside: true, checked: true }]), text);
    return null;
  } catch { return "failed"; }
}

export const makeTask = (job: EntryJob, deps: EntryDeps): Promise<Refusal | null> => editSource(job, deps, taskEdit);

/** Adds the entry to its destination. The source is checked first and not touched. */
export async function fileEntry(job: EntryJob, target: ResolvedTarget, title: string, fresh: boolean, deps: EntryDeps): Promise<{ filed: Filed; unsaved: boolean } | { error: Refusal }> {
  const { capture } = deps;
  const absolute = `${capture.folder.replace(/\/+$/, "")}/${target.relative}`;
  if (!fresh && samePath(absolute, job.path)) return { error: "destination" };
  try {
    const now = deps.source.findOpen(job.path)?.text ?? await deps.source.read(job.path);
    if (!findEntry(job.entry, job.source, now)) return { error: "changed" };
    const text = filedText(job.entry);
    // A new note never joins one that has its name: the file system gives it a free one.
    const path = fresh ? await capture.create({ folder: capture.folder, relativeDir: target.dir, stem: target.stem, contents: target.starter + text }) : (await writeCapture(capture, target, text)).path;
    if (fresh) { await capture.recordStat(path).catch(() => {}); capture.afterWrite(path); await capture.refreshExplorer().catch(() => {}); }
    return { filed: { path, title, text }, unsaved: Boolean(capture.findOpen(path)) };
  } catch { return { error: "failed" }; }
}

/** Replaces the entry with a link, once the destination file really holds the text. Safe to repeat: it adds nothing. */
export async function linkEntry(job: EntryJob, filed: Filed, deps: EntryDeps): Promise<Refusal | null> {
  try {
    if (!(await deps.onDisk(filed.path)).replace(/\r\n/g, "\n").includes(filed.text.trimEnd())) return "destination";
  } catch { return "destination"; }
  return editSource(job, deps, entry => linkEdit(entry, filed.title, formatLinkTarget(job.path, filed.path)));
}
