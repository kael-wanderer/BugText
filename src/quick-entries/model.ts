/** Timestamped Quick Note entries in a note, and the exact edits that turn one into a task or a link. Pure. */
import { isMarkdownFile } from "../document-kind";
import { scanMarkdownLines } from "../markdown-blocks";
import { plainHeadingText } from "../outline";

export type QuickEntry = {
  time: string;
  /** The exact Markdown, continuation lines included, without the last line ending. */
  raw: string;
  from: number; to: number; line: number;
};
export type EntryEdit = { from: number; to: number; insert: string };

const START = /^- ([01]\d|2[0-3]):[0-5]\d \S/;
const LINK_ONLY = /^\[(?:[^\]\\]|\\.)*\]\((?:<([^<>]*)>|([^\s<>()]*))\)$/;

/** Nothing but one link to a note, as `linkEdit` leaves it. A web link or words after the link make it a real entry. */
function isFiled(text: string): boolean {
  const link = LINK_ONLY.exec(text);
  const target = link && (link[1] ?? link[2]).split("#")[0];
  return Boolean(target) && !/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(target!) && isMarkdownFile(target);
}

/** Entries as Quick Note writes them. Code, comments, tasks and entries already filed as a link are left out. */
export function quickEntries(source: string): QuickEntry[] {
  const lines = source.split("\n"), scanned = scanMarkdownLines(source);
  const entries: QuickEntry[] = [];
  let offset = 0;
  for (let i = 0; i < lines.length; i++) {
    const start = offset;
    offset += lines[i].length + 1;
    if (scanned[i].code || scanned[i].text !== lines[i] || !START.test(lines[i])) continue;
    let last = i;
    for (let j = i + 1; j < lines.length; j++) {
      if (/^(?: {2}|\t)[ \t]*\S/.test(lines[j])) last = j;
      else if (lines[j].trim()) break;
    }
    const raw = lines.slice(i, last + 1).join("\n").replace(/\r$/, "");
    if (last === i && isFiled(raw.slice(8).trim())) continue;
    entries.push({ time: raw.slice(2, 7), raw, from: start, to: start + raw.length, line: i + 1 });
  }
  return entries;
}

/** The entry's place in `now`, or null when that can't be told for certain. A time or a look-alike is never enough. */
export function findEntry(entry: QuickEntry, before: string, now: string): QuickEntry | null {
  if (now === before) return entry;
  const same = (text: string): QuickEntry[] => quickEntries(text).filter(e => e.raw === entry.raw);
  const found = same(now);
  return found.length === 1 && same(before).length === 1 ? found[0] : null;
}

/** The entry's words without the marker, the time and the two-space indent. */
export const entryText = (entry: QuickEntry): string => entry.raw.replace(/\r/g, "").split("\n").map((line, i) => i ? line.replace(/^(?: {2}|\t)/, "") : line.slice(8)).join("\n");
export const entryTitle = (entry: QuickEntry): string => plainHeadingText(entryText(entry).split("\n")[0]).replace(/\s+/g, " ").slice(0, 80).trim();
/** What the destination receives: the entry unchanged, with this app's line endings. */
export const filedText = (entry: QuickEntry): string => `${entry.raw.replace(/\r/g, "")}\n`;

export const taskEdit = (entry: QuickEntry): EntryEdit => ({ from: entry.from + 2, to: entry.from + 2, insert: "[ ] " });
export const linkEdit = (entry: QuickEntry, title: string, target: string): EntryEdit =>
  ({ from: entry.from, to: entry.to, insert: `- ${entry.time} [${title.replace(/([\\[\]])/g, "\\$1")}](${target})` });
export const edited = (raw: string, entry: QuickEntry, edit: EntryEdit): string => raw.slice(0, edit.from - entry.from) + edit.insert + raw.slice(edit.to - entry.from);
