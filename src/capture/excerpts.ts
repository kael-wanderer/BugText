/** Finds the excerpts Capture saved and says whether each one still reads the same in its source. Changes nothing. */
import { scanMarkdownLines } from "../markdown-blocks";
import type { IndexedNote } from "../links/index";
import { headingAnchors } from "../links/parse";
import { resolveLink } from "../links/resolve";
import { flattenPane, lineOffset, matchesInSource } from "./follow";

export type SavedExcerpt = { path: string; /** The attribution line. */ line: number; context: string; quote: string; target: string };
export type ExcerptState = "matches" | "elsewhere" | "review" | "missing" | "unchecked";
export type Passage = { line: number; heading: string | null; context: string };
export type ExcerptResult = SavedExcerpt & { state: ExcerptState; source: string | null; reason: string; /** Places the quote was found. */ found: Passage[]; /** What the linked section says now, when the quote is not in it. */ current: string | null };
export type ExcerptReport = { results: ExcerptResult[]; notes: number; skipped: number; capped: boolean };

const ATTRIBUTION = /^> — \[[^\]\n]*\]\((?:<[^>\n]*>|\S*)\) · \d{4}-\d{2}-\d{2}\s*$/;
const SECTION_LIMIT = 4000;

/** Quote, "— [label](target) · date" and nothing after it in the same block quote, as Capture writes it. Tasks are not excerpts. */
export function savedExcerpts(note: Pick<IndexedNote, "path" | "source" | "links">): SavedExcerpt[] {
  if (!note.source.includes("> — [")) return [];
  const lines = scanMarkdownLines(note.source);
  const found: SavedExcerpt[] = [];
  const quoted = (i: number): boolean => Boolean(lines[i]) && !lines[i].code && lines[i].text.startsWith(">");
  for (let i = 1; i < lines.length; i++) {
    if (!quoted(i) || !ATTRIBUTION.test(lines[i].text) || quoted(i + 1)) continue;
    const links = note.links.filter(link => link.line === i + 1);
    if (links.length !== 1) continue;
    let first = i;
    while (quoted(first - 1)) first--;
    const quote = lines.slice(first, i).map(line => line.text.replace(/^> ?/, "").replace(/\r$/, "")).join("\n").trim();
    if (quote) found.push({ path: note.path, line: i + 1, context: lines[i].text.trim(), quote, target: links[0].target });
  }
  return found;
}

const unescape = (text: string): string => text.replace(/\\([\\`*_[\]<>&#+\-.])/g, "$1");

export type ExcerptInput = {
  folder: string; notes: IndexedNote[]; skipped: readonly string[]; capped: boolean;
  onDisk(path: string): Promise<"exists" | "missing" | "unknown">;
  /** Markdown as an inert document: nothing in it loads or runs. */
  render(markdown: string): HTMLElement;
};

/** Null when `current` turned false. */
export async function checkExcerpts(input: ExcerptInput, current: () => boolean, progress: (done: number, total: number) => void = () => {}): Promise<ExcerptReport | null> {
  const byPath = new Map(input.notes.map(note => [note.path, note]));
  const saved = [...input.notes].sort((a, b) => a.path.localeCompare(b.path)).flatMap(savedExcerpts);
  const rendered = new Map<string, ReturnType<typeof flattenPane>>();
  const visible = (note: IndexedNote) => {
    let text = rendered.get(note.path);
    if (!text) rendered.set(note.path, text = flattenPane(input.render(note.source)));
    return text;
  };
  const results: ExcerptResult[] = [];
  for (const excerpt of saved) {
    if (results.length && results.length % 20 === 0) {
      progress(results.length, saved.length);
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
    if (!current()) return null;
    const add = (state: ExcerptState, reason: string, source: string | null, found: Passage[] = [], now: string | null = null): void => { results.push({ ...excerpt, state, reason, source, found, current: now }); };
    const resolved = resolveLink(excerpt.target, excerpt.path, input.folder);
    if (!resolved.path || resolved.kind === "web" || !resolved.path.startsWith(`${input.folder.replace(/\/$/, "")}/`)) { add("unchecked", "The source is not a file in this folder", null); continue; }
    const note = byPath.get(resolved.path);
    if (!note) {
      const disk = input.skipped.includes(resolved.path) ? "unknown" : await input.onDisk(resolved.path).catch(() => "unknown" as const);
      if (!current()) return null;
      if (disk === "missing") add("missing", "The source is not there", null);
      else add("unchecked", disk === "exists" ? "Only Markdown sources can be checked" : "The source could not be read", resolved.path);
      continue;
    }
    const lines = matchLines(note, excerpt.quote, visible, input.render);
    const headings = headingAnchors(note.headings);
    const at = resolved.anchor ? headings.findIndex(h => h.anchor === resolved.anchor) : -1;
    const section = resolved.anchor && at < 0 ? null : { from: at < 0 ? 1 : headings[at].line, to: headings[at + 1]?.line ?? Infinity };
    const source = note.source.split("\n");
    const places = lines.map((line): Passage => ({ line, heading: headings.filter(h => h.line <= line).pop()?.text ?? null, context: (source[line - 1] ?? "").trim() }));
    const inside = section ? places.filter(p => p.line >= section.from && p.line < section.to) : [];
    const text = section ? source.slice(section.from - 1, section.to === Infinity ? undefined : section.to - 1).join("\n").trim().slice(0, SECTION_LIMIT) : null;
    if (inside.length === 1) add("matches", "Same text in its section", note.path, inside);
    else if (inside.length > 1) add("review", `${inside.length} passages match`, note.path, inside);
    else if (places.length === 1) add("elsewhere", places[0].heading ? `Now under ${places[0].heading}` : "Now above the first heading", note.path, places, text);
    else if (places.length > 1) add("review", `${places.length} passages match, none in the linked section`, note.path, places, text);
    else add("review", section ? "The passage is not in the source as saved" : "The linked section and the passage were not found", note.path, [], text);
  }
  return { results, notes: input.notes.length, skipped: input.skipped.length, capped: input.capped };
}

/** 1-based lines where the quote starts: as written first, then as it reads once rendered. */
function matchLines(note: IndexedNote, quote: string, visible: (note: IndexedNote) => ReturnType<typeof flattenPane>, render: ExcerptInput["render"]): number[] {
  for (const wanted of new Set([quote, unescape(quote)])) {
    const offsets = matchesInSource(note.source, wanted);
    if (offsets.length) return offsets.map(([from]) => note.source.slice(0, from).split("\n").length);
  }
  // Rendering drops images and HTML, so what is left of such a quote could match by accident.
  if (/(?:^|[^\\])(?:<[a-z!/]|!\[)/i.test(quote)) return [];
  const wanted = flattenPane(render(quote)).flat.trim();
  if (!wanted) return [];
  const { flat, map } = visible(note);
  const lines: number[] = [];
  for (let at = flat.indexOf(wanted); at >= 0; at = flat.indexOf(wanted, at + wanted.length)) {
    const block = map[at][0].parentElement?.closest<HTMLElement>("[data-line]");
    // A passage without a known line still counts, so that it can't pass for a missing one.
    lines.push(Number(block?.dataset.line) || 1);
  }
  return lines;
}

/** The line a stored passage is on now, or null when it moved or changed. */
export function placeNow(text: string, passage: { line: number; context: string }): number | null {
  const from = lineOffset(text, passage.line);
  return text.slice(from, text.indexOf("\n", from) < 0 ? undefined : text.indexOf("\n", from)).trim() === passage.context ? passage.line : null;
}
