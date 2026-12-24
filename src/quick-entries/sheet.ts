/** Process Quick Note entries: pick one, preview what happens to it, apply. Nothing is ever deleted. */
import { pickNote } from "../capture/note-picker";
import type { ResolvedTarget } from "../capture/targets";
import { formatLinkTarget } from "../links/parse";
import { action, field, node, organizeSheet } from "../notes/sheet";
import { relativeDestination } from "../templates/naming";
import { edited, entryText, entryTitle, filedText, linkEdit, quickEntries, taskEdit, type QuickEntry } from "./model";
import { fileEntry, linkEntry, makeTask, type EntryDeps, type EntryJob, type Filed, type Refusal } from "./run";

export type EntrySheetDeps = EntryDeps & {
  folder: string; sources: string[]; notes(): string[];
  save(path: string): Promise<boolean>; open(path: string, line: number): void; current(): boolean;
};
type Plan = { kind: "task" } | { kind: "append"; target: ResolvedTarget } | { kind: "new"; name: string };
type State =
  | { phase: "loading" } | { phase: "writing" } | { phase: "unreadable" }
  | { phase: "list"; message: string }
  | { phase: "preview"; job: EntryJob; plan: Plan; error: string }
  /** The destination tab holds the text and waits for the writer's save. */
  | { phase: "unsaved"; job: EntryJob; filed: Filed; error: string }
  /** The text is filed; only the link in the source is missing. */
  | { phase: "partial"; job: EntryJob; filed: Filed; reason: Refusal };

export function showQuickEntries(host: HTMLElement, deps: EntrySheetDeps): void {
  const sheet = organizeSheet(host, "Process Quick Note entries");
  const content = node("div"); content.className = "quick-entries"; sheet.body.append(content);
  const root = deps.folder.replace(/\/$/, "");
  const relative = (path: string): string => path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path;
  const name = (path: string): string => path.split("/").pop()!;
  let source = deps.sources[0] ?? "", text = "", entries: QuickEntry[] = [];
  let state: State = { phase: "loading" };
  let turn = 0;

  const show = (next: State): void => { state = next; if (!sheet.closed) draw(); };
  const alive = (mine: number): boolean => !sheet.closed && mine === turn && deps.current();

  async function load(message = ""): Promise<void> {
    const mine = ++turn; show({ phase: "loading" });
    try {
      const path = `${root}/${source}`;
      const now = deps.source.findOpen(path)?.text ?? await deps.source.read(path);
      if (!alive(mine)) return;
      text = now; entries = quickEntries(now); show({ phase: "list", message });
    } catch { if (alive(mine)) show({ phase: "unreadable" }); }
  }
  function preview(entry: QuickEntry, plan: Plan): void { show({ phase: "preview", job: { path: `${root}/${source}`, source: text, entry }, plan, error: "" }); }
  async function chooseNote(entry: QuickEntry): Promise<void> {
    const picked = await pickNote(document, deps.notes().filter(f => f !== source));
    if (!picked || sheet.closed) return;
    const slash = picked.lastIndexOf("/");
    preview(entry, { kind: "append", target: { relative: picked, dir: picked.slice(0, Math.max(0, slash)), stem: picked.slice(slash + 1).replace(/\.md$/i, ""), starter: "" } });
  }

  const newNote = (plan: { name: string }) => relativeDestination(source.includes("/") ? source.slice(0, source.lastIndexOf("/")) : "", plan.name.trim());

  async function apply(job: EntryJob, plan: Plan): Promise<void> {
    const mine = ++turn;
    if (!deps.current()) { sheet.close(); return; }
    if (plan.kind === "new" && !plan.name.trim()) { show({ phase: "preview", job, plan, error: "Type a name for the note." }); return; }
    show({ phase: "writing" });
    if (plan.kind === "task") {
      const refused = await makeTask(job, deps);
      if (alive(mine)) await load(refused ? refusal(refused) : "Made a task.");
      return;
    }
    let target: ResolvedTarget;
    if (plan.kind === "append") target = plan.target;
    else {
      const place = newNote(plan);
      if ("error" in place) { show({ phase: "preview", job, plan, error: place.error }); return; }
      target = { relative: place.path, dir: place.dir, stem: place.stem, starter: `# ${plan.name.trim()}\n\n` };
    }
    const result = await fileEntry(job, target, plan.kind === "new" ? plan.name.trim() : target.stem, plan.kind === "new", deps);
    if (!alive(mine)) return;
    if ("error" in result) { await load(refusal(result.error)); return; }
    if (result.unsaved) show({ phase: "unsaved", job, filed: result.filed, error: "" });
    else await link(job, result.filed);
  }
  async function saveThenLink(job: EntryJob, filed: Filed): Promise<void> {
    const mine = ++turn; show({ phase: "writing" });
    const saved = await deps.save(filed.path).catch(() => false);
    if (!alive(mine)) return;
    if (saved) await link(job, filed);
    else show({ phase: "unsaved", job, filed, error: `${name(filed.path)} was not saved. The original entry is unchanged.` });
  }
  async function link(job: EntryJob, filed: Filed): Promise<void> {
    const mine = ++turn; show({ phase: "writing" });
    const refused = await linkEntry(job, filed, deps);
    if (!alive(mine)) return;
    if (refused) show({ phase: "partial", job, filed, reason: refused });
    else await load(`Filed in ${relative(filed.path)}.`);
  }
  const refusal = (reason: Refusal): string => reason === "destination" ? "Choose another note: this entry is already in it."
    : reason === "changed" ? `${source} changed. Nothing was written; the entries are read again.` : "Could not write the change. The original entry is unchanged.";

  const line = (type: "add" | "del", value: string) => { const el = node("div", value.split("\n").map(l => `${type === "add" ? "+" : "-"} ${l}`).join("\n")); el.className = `ai-diff-line ${type}`; return el; };
  const buttons = (...items: HTMLElement[]) => { const row = node("div"); row.className = "organize-actions"; row.append(...items); return row; };
  const alert = (message: string) => { const p = node("p", message); p.setAttribute("role", "alert"); return p; };

  function draw(): void {
    content.replaceChildren();
    queueMicrotask(sheet.keepFocus);
    if (state.phase === "loading" || state.phase === "writing") { const p = node("p", state.phase === "loading" ? "Reading entries…" : "Saving…"); p.setAttribute("role", "status"); content.append(p); }
    else if (state.phase === "unreadable") content.append(alert(`${source || "The note"} could not be read.`), ...(source ? [sourceField(), buttons(action("Retry", () => void load()))] : []));
    else if (state.phase === "list") drawList(state.message);
    else if (state.phase === "preview") drawPreview(state.job, state.plan, state.error);
    else if (state.phase === "unsaved") {
      const { job, filed, error } = state;
      content.append(node("p", `The entry is in ${relative(filed.path)}, which is open and not saved yet. Save it to replace the original entry with a link. Saving also keeps your other changes in that note.`));
      if (error) content.append(alert(error));
      content.append(buttons(action("Keep both", () => void load()), action(`Save ${name(filed.path)}`, () => void saveThenLink(job, filed))));
    } else {
      const { job, filed, reason } = state;
      const why = reason === "destination" ? `${name(filed.path)} no longer holds the text on disk` : reason === "changed" ? `${name(job.path)} changed` : `${name(job.path)} could not be written`;
      content.append(alert(`Saved to ${relative(filed.path)}. ${why}, so the original entry remains.`));
      content.append(buttons(action("Open both notes", () => { sheet.close(); deps.open(job.path, job.entry.line); deps.open(filed.path, 1); }), action("Keep both", () => void load()), action("Retry link only", () => void link(job, filed))));
    }
    if (state.phase !== "loading" && state.phase !== "writing" && !content.contains(document.activeElement)) content.querySelector<HTMLElement>("input,.organize-actions button:last-child,.quick-entry button,select")?.focus();
  }
  function sourceField(): HTMLElement {
    const select = node("select");
    for (const path of deps.sources) { const option = node("option", path); option.value = path; select.append(option); }
    select.value = source; select.onchange = () => { source = select.value; void load(); };
    return field("From", select);
  }
  function drawList(message: string): void {
    content.append(sourceField());
    if (message) { const p = node("p", message); p.setAttribute("role", "status"); content.append(p); }
    content.append(node("p", entries.length ? `${entries.length} entr${entries.length === 1 ? "y" : "ies"}` : "No Quick Note entries to process here."));
    for (const entry of entries) {
      const card = node("section"); card.className = "quick-entry";
      card.append(node("strong", `${entry.time} · line ${entry.line}`), node("pre", entryText(entry)));
      card.append(buttons(action("Make task", () => preview(entry, { kind: "task" })), action("Append to note…", () => void chooseNote(entry)), action("New note…", () => preview(entry, { kind: "new", name: entryTitle(entry) }))));
      content.append(card);
    }
  }
  function drawPreview(job: EntryJob, plan: Plan, error: string): void {
    const { entry } = job;
    const run = action(plan.kind === "task" ? "Make task" : plan.kind === "append" ? "Append and link" : "Create and link", () => void apply(job, plan));
    if (plan.kind === "new") {
      const input = node("input"); input.type = "text"; input.value = plan.name; input.maxLength = 120;
      const after = node("div");
      const update = (): void => { after.replaceChildren(...changes(entry, plan)); };
      input.oninput = () => { plan.name = input.value; update(); };
      input.onkeydown = event => { if (event.key === "Enter" && !event.isComposing) { event.preventDefault(); run.click(); } };
      content.append(field("New note", input), after); update();
    } else content.append(...changes(entry, plan));
    if (error) content.append(alert(error));
    const at = entries.indexOf(entry), next = entries[at + 1];
    content.append(buttons(action("Back", () => show({ phase: "list", message: "" })), ...(next ? [action("Skip", () => preview(next, plan.kind === "new" ? { kind: "new", name: entryTitle(next) } : plan))] : []), run));
  }
  function changes(entry: QuickEntry, plan: Plan): HTMLElement[] {
    const raw = entry.raw.replace(/\r/g, "");
    if (plan.kind === "task") return [node("h3", source), line("del", raw), line("add", edited(entry.raw, entry, taskEdit(entry)).replace(/\r/g, ""))];
    const place = plan.kind === "append" ? plan.target.relative : newNote(plan);
    const path = typeof place === "string" ? place : "error" in place ? "" : place.path;
    const title = plan.kind === "append" ? plan.target.stem : plan.name.trim();
    if (!path || !title) return [];
    const link = edited(entry.raw, entry, linkEdit(entry, title, formatLinkTarget(`${root}/${source}`, `${root}/${path}`)));
    return [node("h3", path), line("add", `${plan.kind === "new" ? `# ${title}\n\n` : ""}${filedText(entry).trimEnd()}`), node("h3", `Then in ${source}`), line("del", raw), line("add", link)];
  }
  if (source) void load();
  else { content.append(node("p", "No inbox or daily note in this folder yet. Quick Note creates one with the first entry.")); }
}
