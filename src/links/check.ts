/** Read-only check of every note link in the folder. Says "missing" only for what is known to be missing. */
import type { IndexedNote } from "./index";
import { headingAnchors } from "./parse";
import { resolveLink } from "./resolve";

export type IssueKind = "note" | "heading" | "unverified";
export type LinkIssue = { path: string; line: number; target: string; /** The source line, trimmed: finds the link again after an edit. */ context: string; kind: IssueKind; reason: string };
export type LinkReport = { checked: number; skipped: string[]; capped: boolean; links: number; issues: LinkIssue[] };
export type CheckInput = {
  folder: string; notes: IndexedNote[]; skipped: readonly string[]; capped: boolean;
  /** "missing" only when the disk says so; anything unclear is "unknown". */
  onDisk(path: string): Promise<"exists" | "missing" | "unknown">;
};

export const isComplete = (report: LinkReport): boolean => !report.skipped.length && !report.capped && !report.issues.some(i => i.kind === "unverified");

/** Null when `current` turned false. Yields between batches so typing stays responsive. */
export async function checkLinks(input: CheckInput, current: () => boolean, progress: (done: number, total: number) => void = () => {}): Promise<LinkReport | null> {
  const notes = [...input.notes].sort((a, b) => a.path.localeCompare(b.path));
  const byPath = new Map(notes.map(note => [note.path, note]));
  const skipped = new Set(input.skipped);
  const anchors = new Map<string, Set<string>>();
  const anchorsOf = (note: IndexedNote): Set<string> => {
    let known = anchors.get(note.path);
    if (!known) anchors.set(note.path, known = new Set(headingAnchors(note.headings).map(h => h.anchor)));
    return known;
  };
  const disk = new Map<string, Awaited<ReturnType<CheckInput["onDisk"]>>>();
  const report: LinkReport = { checked: 0, skipped: [...input.skipped].sort(), capped: input.capped, links: 0, issues: [] };
  for (const note of notes) {
    if (report.checked && report.checked % 50 === 0) {
      progress(report.checked, notes.length);
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
    if (!current()) return null;
    let lines: string[] | null = null;
    for (const link of note.links) {
      const resolved = resolveLink(link.target, note.path, input.folder);
      if (resolved.kind !== "note" || !resolved.path) continue;
      report.links++;
      const add = (kind: IssueKind, reason: string): void => {
        lines ??= note.source.split("\n");
        report.issues.push({ path: note.path, line: link.line, target: link.target, context: (lines[link.line - 1] ?? "").trim(), kind, reason });
      };
      const target = byPath.get(resolved.path);
      if (target) {
        if (resolved.anchor && !anchorsOf(target).has(resolved.anchor)) add("heading", "Missing heading");
        continue;
      }
      if (skipped.has(resolved.path)) { add("unverified", "Not checked: the note is unreadable or over 2 MB"); continue; }
      let state = disk.get(resolved.path);
      if (!state) {
        state = await input.onDisk(resolved.path).catch(() => "unknown" as const);
        if (!current()) return null;
        disk.set(resolved.path, state);
      }
      if (state === "missing") add("note", "Missing note");
      else if (state === "unknown" || resolved.anchor) add("unverified", state === "exists" ? "Not checked: the note is outside the index" : "Not checked: the file could not be read");
      // The file is there and the link names no heading: it works, though the note is not indexed.
    }
    report.checked++;
  }
  return report;
}
