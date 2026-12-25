/** File ▸ Export ▸ Combine Notes: choose notes, put them in order and export them as one document. */
import "./combine.css";
import { pickNote } from "../capture/note-picker";
import { formatLinkTarget } from "../links/parse";
import { action, field, node, organizeSheet } from "../notes/sheet";
import { fontAvailable } from "./checks";
import { samePath } from "./combine";
import { readNote, summarize, type NoteDeps, type NoteInfo } from "./combine-check";
import type { ExportDiagnostics } from "./export-sheet";
import { lastCombine, presetsFor, presetSummary, type CombineContents, type ExportFormat, type ExportPreset, type ExportSettings } from "./presets";

export const COMBINE_LIMIT = 200;
/** Rust refuses a longer one. */
const TITLE_LIMIT = 200;
export type CombineJob = { out: string; paths: string[]; title: string; format: ExportFormat; preset: ExportPreset; contents: CombineContents; fonts: string[] };
export type CombineSheetDeps = NoteDeps & {
  /** Absolute paths. */
  start: string[];
  title: string;
  settings: ExportSettings;
  /** The folder's notes, folder-relative. */
  notes(): string[];
  /** Copied links are written for this folder, absolute. */
  linksFor: string;
  diagnostics(refresh: boolean): Promise<ExportDiagnostics>;
  copy(text: string): Promise<void>;
  pickOut(format: ExportFormat, title: string): Promise<string | null>;
  run(job: CombineJob): Promise<void>;
  editPreset(preset: ExportPreset): void;
  toast(text: string): void;
};
type State =
  | { phase: "checking" } | { phase: "ready" }
  /** The save panel is open, or Pandoc runs. */
  | { phase: "exporting" }
  | { phase: "failed"; message: string };

export function showCombineSheet(host: HTMLElement, deps: CombineSheetDeps): void {
  const sheet = organizeSheet(host, "Combine notes");
  const root = deps.folder.replace(/\/$/, "");
  const relative = (path: string): string => path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path;
  const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
  const last = lastCombine(deps.settings), presets = presetsFor(deps.settings);
  let paths = deps.start.slice(0, COMBINE_LIMIT), state: State = { phase: "checking" }, turn = 0;
  let infos = new Map<string, NoteInfo>(), tools: ExportDiagnostics | null = null;
  let note = deps.start.length > COMBINE_LIMIT ? tooMany() : "";
  /** The one row Tab reaches. */
  let current = 0;

  const choose = <T extends string>(options: [T, string][], value: T): HTMLSelectElement => {
    const select = node("select");
    for (const [id, label] of options) { const option = node("option", label); option.value = id; select.append(option); }
    select.value = value; select.addEventListener("change", draw); return select;
  };
  const title = node("input"); title.value = deps.title.slice(0, TITLE_LIMIT); title.maxLength = TITLE_LIMIT;
  const count = node("span"); count.className = "combine-count";
  const linked = action("Add linked notes", addLinked), add = action("Add note…", () => void addNote()), copy = action("Copy as links", () => void copyLinks());
  const chapters = node("div"); chapters.className = "combine-bar"; chapters.append(node("strong", "Chapters"), count, linked, add, copy);
  const list = node("ol"); list.className = "combine-list"; list.setAttribute("aria-label", "Chapters");
  const format = choose<ExportFormat>([["pdf", "PDF"], ["docx", "Word"]], last.format);
  const preset = choose(presets.map(p => [p.id, p.name] as [string, string]), last.preset);
  const contents = choose<CombineContents>([["chapters", "Chapters"], ["sections", "Chapters and sections"], ["none", "None"]], last.contents);
  const options = node("div"); options.className = "combine-options"; options.append(field("Format", format), field("Preset", preset), field("Contents page", contents));
  const summary = node("p"); summary.className = "organize-note";
  const checks = node("div"); checks.className = "export-sheet-checks";
  const said = node("div"); said.className = "combine-said"; said.setAttribute("role", "status");
  const edit = action("Edit presets…", () => { sheet.close(); deps.editPreset(chosen()); });
  const again = action("Check again", () => { infos = new Map(); void check(true); });
  const go = action("Export…", () => void run()); go.className = "combine-export";
  const footer = node("div"); footer.className = "combine-bar combine-footer"; footer.append(edit, again, go);
  sheet.body.classList.add("combine-sheet");
  sheet.body.append(field("Title", title), chapters, list, options, summary, checks, said, footer);

  function tooMany(): string { return `Only the first ${COMBINE_LIMIT} notes are in the list.`; }
  const chosen = (): ExportPreset => presets.find(p => p.id === preset.value) ?? presets[0];
  const listed = (): NoteInfo[] => paths.flatMap(path => infos.get(path) ?? []);
  const has = (path: string): boolean => paths.some(known => samePath(known) === samePath(path));
  /** The indexed notes the first chapter links to and the list does not have yet. */
  const linkedNotes = (): string[] => {
    const first = infos.get(paths[0]);
    if (!first || first.error) return [];
    const known = new Map(deps.notes().map(path => [samePath(`${root}/${path}`), `${root}/${path}`]));
    return first.links.flatMap(path => has(path) ? [] : known.get(samePath(path)) ?? []);
  };
  const busy = (): boolean => state.phase === "exporting";
  const show = (next: State): void => { state = next; if (!sheet.closed) draw(); };

  async function check(refresh = false): Promise<void> {
    const mine = ++turn; show({ phase: "checking" });
    if (refresh || !tools) {
      const found = await deps.diagnostics(refresh).catch((): ExportDiagnostics => ({ pandoc: { found: false, version: "", path: "" }, typst: { found: false, version: "", path: "" }, fonts: [] }));
      if (sheet.closed || mine !== turn) return;
      tools = found;
    }
    for (const path of paths.filter(path => !infos.has(path))) {
      const info = await readNote(path, deps);
      if (sheet.closed || mine !== turn) return;
      infos.set(path, info);
    }
    show({ phase: "ready" });
  }
  function put(next: string[]): void {
    note = next.length > COMBINE_LIMIT ? tooMany() : "";
    paths = next.slice(0, COMBINE_LIMIT); current = Math.max(0, Math.min(current, paths.length - 1)); void check();
  }
  function addLinked(): void {
    const first = infos.get(paths[0]), found = linkedNotes();
    if (!first || first.error || !found.length) return;
    // A note that is only a list of links is a saved order, not a chapter.
    put([...(first.onlyLinks ? [] : [paths[0]]), ...found, ...paths.slice(1)]);
  }
  async function addNote(): Promise<void> {
    const picked = await pickNote(document, deps.notes().filter(path => !has(`${root}/${path}`)));
    if (sheet.closed) return;
    if (picked) { current = paths.length; put([...paths, `${root}/${picked}`]); }
    add.focus();
  }
  async function copyLinks(): Promise<void> {
    const from = `${deps.linksFor}/note.md`;
    const lines = listed().map(info => `- [${(info.error ? relative(info.path) : info.title).replace(/[\\[\]]/g, "\\$&")}](${formatLinkTarget(from, info.path)})`);
    try { await deps.copy(lines.join("\n")); note = `Copied ${plural(lines.length, "link")} for a note in ${relative(deps.linksFor) === deps.linksFor ? "the open folder" : relative(deps.linksFor)}.`; }
    catch { note = "Could not copy."; }
    if (!sheet.closed) draw();
  }
  function move(from: number, to: number, control = ""): void {
    if (busy() || from === to || to < 0 || to >= paths.length) return;
    const next = [...paths], [path] = next.splice(from, 1); next.splice(to, 0, path);
    paths = next; current = to; note = ""; draw(); focusRow(to, control);
    said.textContent = `${name(path)}, chapter ${to + 1} of ${paths.length}`;
  }
  function remove(index: number): void {
    if (busy()) return;
    const path = paths[index]; paths = paths.filter((_, i) => i !== index); current = Math.max(0, Math.min(index, paths.length - 1)); note = "";
    draw(); focusRow(current); said.textContent = `Removed ${name(path)}`;
  }
  function focusRow(index: number, control = ""): void {
    const row = list.children[index] as HTMLElement | undefined;
    if (!row) { add.focus(); return; }
    const button = control ? row.querySelector<HTMLButtonElement>(`[data-control="${control}"]:not(:disabled)`) : null;
    (button ?? row).focus({ preventScroll: true }); row.scrollIntoView?.({ block: "nearest" });
  }
  const name = (path: string): string => { const info = infos.get(path); return info && !info.error ? info.title : relative(path); };

  async function run(): Promise<void> {
    if (go.disabled) return;
    const kind = format.value as ExportFormat, text = title.value.trim();
    const job = { paths: [...paths], title: text, format: kind, preset: chosen(), contents: contents.value as CombineContents, fonts: tools?.fonts ?? [] };
    const mine = ++turn; show({ phase: "exporting" });
    try {
      const out = await deps.pickOut(kind, text);
      if (!out) { if (mine === turn) show({ phase: "ready" }); return; }
      said.textContent = "Exporting";
      await deps.run({ ...job, out }); sheet.close();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      // Closed while Pandoc ran: say it where it can still be seen.
      if (sheet.closed) deps.toast(`Export failed: ${message}`); else show({ phase: "failed", message });
    }
  }

  function row(path: string, index: number, libraries: string[]): HTMLElement {
    const info = infos.get(path), item = node("li"); item.tabIndex = index === current ? 0 : -1;
    const number = node("span", String(index + 1)); number.className = "combine-number";
    const text = node("span"), main = node("span", name(path)), small = node("small", relative(path)); main.className = "combine-title"; text.append(main, small);
    const problem = !info ? "" : info.error ? "This note can't be read" : libraries.length > 1 && info.library ? `Uses ${relative(info.library)}` : info.unreadable ? "Its properties can't be read, so the file name is the title" : "";
    if (problem) { small.textContent = `${relative(path)} · ${problem}`; small.className = "combine-problem"; }
    const controls = node("span"); controls.className = "combine-controls";
    const control = (id: string, sign: string, label: string, off: boolean, act: () => void): void => {
      const button = action(sign, act); button.dataset.control = id; button.title = label; button.setAttribute("aria-label", `${label}: ${name(path)}`); button.tabIndex = -1; button.disabled = off || busy(); controls.append(button);
    };
    control("up", "↑", "Move up", index === 0, () => move(index, index - 1, "up"));
    control("down", "↓", "Move down", index === paths.length - 1, () => move(index, index + 1, "down"));
    control("remove", "✕", "Remove", false, () => remove(index));
    item.append(number, text, controls);
    item.addEventListener("focus", () => { current = index; [...list.children].forEach((el, i) => { (el as HTMLElement).tabIndex = i === index ? 0 : -1; }); });
    item.addEventListener("keydown", event => {
      const step = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
      if (step && event.altKey) { event.preventDefault(); move(index, index + step); }
      else if (step) { event.preventDefault(); if (list.children[index + step]) focusRow(index + step); }
      else if ((event.key === "Backspace" || event.key === "Delete") && event.target === item) { event.preventDefault(); remove(index); }
    });
    item.addEventListener("pointerdown", event => startDrag(event, index));
    return item;
  }

  // Pointer events, not HTML5 drag: WebKit's native drag session never reaches the page (see explorer.ts).
  let stopDrag = (): void => {};
  sheet.cleanup(() => stopDrag());
  function startDrag(down: PointerEvent, from: number): void {
    if (down.button !== 0 || busy() || (down.target as HTMLElement).closest("button")) return;
    let to = from, dragging = false;
    const clear = () => list.querySelectorAll(".drop-before,.drop-after").forEach(el => el.classList.remove("drop-before", "drop-after"));
    const onMove = (event: PointerEvent): void => {
      if (!dragging && Math.abs(event.clientY - down.clientY) < 5) return;
      dragging = true; list.classList.add("dragging"); event.preventDefault();
      const box = list.getBoundingClientRect();
      if (event.clientY < box.top + 24) list.scrollBy(0, -14); else if (event.clientY > box.bottom - 24) list.scrollBy(0, 14);
      const rows = [...list.children], at = rows.findIndex(el => event.clientY < el.getBoundingClientRect().bottom);
      to = at < 0 ? rows.length - 1 : at; clear();
      if (to !== from) rows[to].classList.add(to < from ? "drop-before" : "drop-after");
    };
    const end = (drop: boolean) => (): void => { stopDrag(); if (drop && dragging) move(from, to); };
    const up = end(true), cancel = end(false);
    stopDrag = () => { stopDrag = () => {}; document.removeEventListener("pointermove", onMove); document.removeEventListener("pointerup", up); document.removeEventListener("pointercancel", cancel); clear(); list.classList.remove("dragging"); };
    document.addEventListener("pointermove", onMove); document.addEventListener("pointerup", up); document.addEventListener("pointercancel", cancel);
  }

  function draw(): void {
    const all = summarize(listed()), pdf = format.value === "pdf", scroll = list.scrollTop, hadFocus = list.contains(document.activeElement);
    list.replaceChildren(...paths.map((path, i) => row(path, i, all.libraries))); list.scrollTop = scroll;
    if (hadFocus) focusRow(current);
    count.textContent = plural(paths.length, "note"); summary.textContent = presetSummary({ ...chosen(), contents: { ...chosen().contents, toc: false } }) + (pdf ? "" : ". Page size, margins, font and page numbers apply to PDF only.");
    checks.replaceChildren();
    const line = (mark: string, text: string): HTMLElement => { const el = node("div"); el.className = "export-check"; el.append(node("span", mark), node("span", text)); checks.append(el); return el; };
    let stop = paths.length < 2 || !tools || state.phase === "checking" || busy();
    if (state.phase === "exporting") line("…", `Exporting ${plural(paths.length, "chapter")}…`);
    else if (state.phase === "checking" || !tools) line("…", "Checking…");
    else {
      if (state.phase === "failed") line("✕", `Not exported: ${state.message}`).setAttribute("role", "alert");
      for (const [id, label] of [["pandoc", "Pandoc"], ...(pdf ? [["typst", "Typst"]] : [])] as ["pandoc" | "typst", string][]) {
        if (tools[id].found) { line("✓", tools[id].version || label); continue; }
        stop = true; const command = `brew install ${id}`, el = line("✕", `${label} is not installed. Install with ${command}`);
        el.append(action("Copy", () => void deps.copy(command)));
      }
      const font = chosen().type.font;
      if (pdf && chosen().id !== "standard" && !fontAvailable(font, tools.fonts)) line("!", `${font} is not installed for Typst. Typst will use its default font.`);
      if (paths.length < 2) line("!", paths.length ? "Add at least one more note." : "Add the notes to combine.");
      if (all.unread.length) { stop = true; line("✕", `${plural(all.unread.length, "note")} can't be read. Remove ${all.unread.length === 1 ? "it" : "them"} to export.`); }
      if (all.libraries.length > 1) { stop = true; line("✕", `The notes use different reference files: ${all.libraries.map(relative).join(", ")}. Keep notes that use one of them.`); }
      if (all.badLibrary) line("!", "Bibliography could not be read.");
      if (all.missing.length) line("!", `${plural(all.missing.length, "image")} could not be found: ${all.missing.slice(0, 3).join(", ")}${all.missing.length > 3 ? "…" : ""}`);
      else if (paths.length > 1) line("✓", "All images found");
      if (all.leftOut) line("!", `Links to ${plural(all.leftOut, "note")} not in the list become plain text`);
      if (all.dirty) line("✓", `${plural(all.dirty, "note has", "notes have")} unsaved changes, which are included`);
    }
    if (note) line("·", note).setAttribute("role", "status");
    for (const control of [title, format, preset, contents, add, again, edit]) control.disabled = busy();
    linked.disabled = busy() || !linkedNotes().length; copy.disabled = busy() || !paths.length; go.disabled = stop;
    add.disabled = busy() || paths.length >= COMBINE_LIMIT;
    queueMicrotask(sheet.keepFocus);
  }
  void check(); title.focus(); title.select();
}
