/** Renames one `#` heading and plans the fragments that pointed at it, and at same-named headings whose numbers shift. */
import { markdownOutline, plainHeadingText } from "../outline";
import type { IndexedNote } from "./index";
import { headingAnchors, noteLinks } from "./parse";
import { applyRename, type LinkEdit, type NoteEdits, type RenameWriter } from "./rename-plan";
import { resolveLink } from "./resolve";

export type EditableHeading = { line: number; marks: string; text: string; from: number; to: number };
export type HeadingPlan = {
  path: string; source: string; heading: EditableHeading; text: string;
  /** Links to update, the renamed note first. Unchecked ones stay as they are. */
  notes: NoteEdits[];
};
export type RenameOutcome = { links: number; skipped: { path: string; reason: "changed" | "failed" }[] };
export const HEADING_LIMIT = 500;

/** The heading on `line`, or null for a form this does not edit: underlined, in code, or with a comment in it. */
export function editableHeading(source: string, line: number): EditableHeading | null {
  if (!markdownOutline(source).some(h => h.line === line)) return null;
  const lines = source.split("\n");
  const raw = lines[line - 1];
  const match = /^( {0,3}(#{1,6})[ \t]+)(\S.*?)(?:[ \t]+#+)?[ \t]*\r?$/.exec(raw);
  if (!match || raw.includes("<!--") || raw.includes("-->")) return null;
  const from = lines.slice(0, line - 1).reduce((sum, l) => sum + l.length + 1, 0) + match[1].length;
  return { line, marks: match[2], text: match[3], from, to: from + match[3].length };
}

export function planHeadingRename(notes: readonly IndexedNote[], path: string, source: string, line: number, typed: string, folder: string | null): HeadingPlan | { error: string } {
  const heading = editableHeading(source, line);
  if (!heading) return { error: "This heading can only be changed in the editor." };
  if (/[\r\n]/.test(typed)) return { error: "A heading is one line." };
  const text = typed.trim();
  if (!text) return { error: "Type the new heading." };
  if (text.length > HEADING_LIMIT) return { error: `A heading can have up to ${HEADING_LIMIT} characters.` };
  if (text === heading.text) return { error: "This is the current heading." };
  const renamed = source.slice(0, heading.from) + text + source.slice(heading.to);
  const before = headingAnchors(markdownOutline(source)), after = headingAnchors(markdownOutline(renamed));
  const at = before.findIndex(h => h.line === line);
  // The new words must read back as this one heading: `#` at the end or a comment would change the note's structure.
  if (before.length !== after.length || before.some((h, i) => h.line !== after[i].line || h.level !== after[i].level) || after[at].text !== plainHeadingText(text) || editableHeading(renamed, line)?.text !== text) {
    return { error: "These characters would not stay a heading. Change them in the editor." };
  }
  const moved = new Map(before.flatMap((h, i) => h.anchor === after[i].anchor ? [] : [[h.anchor, after[i].anchor] as const]));
  const here = { path, source, links: noteLinks(source) };
  const plans: NoteEdits[] = [];
  for (const note of [here, ...notes.filter(n => n.path !== path)]) {
    const edits: LinkEdit[] = [];
    for (const link of note.links) {
      const hash = link.target.indexOf("#");
      if (hash < 0) continue;
      const resolved = resolveLink(link.target, note.path, folder);
      if (resolved.path !== path || !resolved.anchor || (resolved.kind !== "note" && note !== here)) continue;
      const anchor = moved.get(resolved.anchor);
      if (anchor === undefined || (note === here && link.start < heading.to && link.end > heading.from)) continue;
      const fragment = link.target.slice(hash + 1);
      edits.push({ from: link.start + hash + 1, to: link.end, insert: /%[\da-f]{2}/i.test(fragment) ? encodeURIComponent(anchor) : anchor, line: link.line, before: link.target, inside: note === here, checked: true });
    }
    if (edits.length) plans.push({ path: note.path, source: note.source, edits });
  }
  return { path, source, heading, text, notes: plans };
}

export const selectedLinks = (plan: HeadingPlan): number => plan.notes.reduce((sum, note) => sum + note.edits.filter(e => e.checked).length, 0);

/** The heading and its own note's links go in one step; if that is refused nothing else is touched. Other notes follow one by one. */
export async function applyHeadingRename(plan: HeadingPlan, folder: string | null, writer: RenameWriter, changeNote: (source: string, changes: { from: number; to: number; insert: string }[]) => boolean): Promise<RenameOutcome | null> {
  const own = plan.notes.find(note => note.path === plan.path)?.edits.filter(e => e.checked) ?? [];
  const changes = [{ from: plan.heading.from, to: plan.heading.to, insert: plan.text }, ...own.map(({ from, to, insert }) => ({ from, to, insert }))].sort((a, b) => a.from - b.from);
  if (!changeNote(plan.source, changes)) return null;
  const outcome: RenameOutcome = { links: own.length, skipped: [] };
  for (const note of plan.notes) {
    const count = note.edits.filter(e => e.checked).length;
    if (note.path === plan.path || !count || !folder) continue;
    let failed = false;
    const skipped = await applyRename([note], folder, { ...writer, onFailure: () => { failed = true; } });
    if (skipped) outcome.skipped.push({ path: note.path, reason: failed ? "failed" : "changed" });
    else outcome.links += count;
  }
  return outcome;
}
