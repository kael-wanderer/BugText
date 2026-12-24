/** Rename heading: name it, look at every change, apply, and hear what was skipped. */
import { action, node, organizeSheet } from "../notes/sheet";
import { applyHeadingRename, editableHeading, planHeadingRename, selectedLinks, type HeadingPlan, type RenameOutcome } from "./heading-rename";
import type { IndexedNote } from "./index";
import type { RenameWriter } from "./rename-plan";

export type HeadingRenameDeps = {
  host: HTMLElement; path: string; name: string; line: number; folder: string | null;
  text(): string | null;
  /** Fresh notes with what the scan left out. Throws when the folder could not be read. */
  scan(): Promise<{ notes: IndexedNote[]; skipped: number; capped: boolean }>;
  writer: RenameWriter;
  /** Changes the open note as one undo step; false when its text is no longer `source`. */
  change(source: string, changes: { from: number; to: number; insert: string }[]): boolean;
  open(path: string): void;
  checkLinks(): void;
};
type Coverage = { skipped: number; capped: boolean; failed: boolean };
type Step = { phase: "naming"; error: string } | { phase: "scanning" } | { phase: "applying" } | { phase: "preview"; plan: HeadingPlan; coverage: Coverage } | { phase: "done"; plan: HeadingPlan; outcome: RenameOutcome };

const links = (n: number): string => `${n} link${n === 1 ? "" : "s"}`;

export function showHeadingRename(deps: HeadingRenameDeps): void {
  const heading = editableHeading(deps.text() ?? "", deps.line)!;
  const sheet = organizeSheet(deps.host, "Rename heading");
  const content = node("div"); content.className = "heading-rename"; sheet.body.append(content);
  let typed = heading.text;
  const relative = (path: string): string => deps.folder && path.startsWith(`${deps.folder}/`) ? path.slice(deps.folder.length + 1) : path.split("/").pop()!;
  const buttons = (...items: HTMLElement[]) => { const row = node("div"); row.className = "organize-actions"; row.append(...items); return row; };
  const line = (type: "add" | "del", text: string) => { const el = node("div", `${type === "add" ? "+ " : "- "}${text}`); el.className = `ai-diff-line ${type}`; return el; };

  async function preview(): Promise<void> {
    const source = deps.text();
    if (source === null) { sheet.close(); return; }
    const early = planHeadingRename([], deps.path, source, deps.line, typed, deps.folder);
    if ("error" in early) { show({ phase: "naming", error: early.error }); return; }
    show({ phase: "scanning" });
    let notes: IndexedNote[] = [], coverage: Coverage = { skipped: 0, capped: false, failed: false };
    try { const scan = await deps.scan(); notes = scan.notes; coverage = { skipped: scan.skipped, capped: scan.capped, failed: false }; }
    catch { coverage = { skipped: 0, capped: false, failed: true }; }
    if (sheet.closed) return;
    const now = deps.text();
    const plan = now === null ? { error: "The note was closed." } : planHeadingRename(notes, deps.path, now, deps.line, typed, deps.folder);
    show("error" in plan ? { phase: "naming", error: plan.error } : { phase: "preview", plan, coverage });
  }
  async function apply(plan: HeadingPlan): Promise<void> {
    show({ phase: "applying" });
    const outcome = await applyHeadingRename(plan, deps.folder, deps.writer, deps.change);
    if (sheet.closed) { if (outcome?.skipped.length) deps.checkLinks(); return; }
    show(outcome ? { phase: "done", plan, outcome } : { phase: "naming", error: "The note changed. Preview the rename again." });
  }

  function show(step: Step): void {
    content.replaceChildren();
    queueMicrotask(sheet.keepFocus);
    if (step.phase === "naming") {
      const input = node("input"); input.type = "text"; input.value = typed; input.setAttribute("aria-label", "New heading"); input.maxLength = 500;
      input.addEventListener("input", () => { typed = input.value; });
      input.addEventListener("keydown", event => { if (event.key === "Enter" && !event.isComposing) { event.preventDefault(); void preview(); } });
      content.append(node("p", `${deps.name} · Heading ${heading.marks.length}`), input);
      if (step.error) { const error = node("p", step.error); error.className = "search-error"; error.setAttribute("role", "alert"); content.append(error); }
      content.append(buttons(action("Cancel", sheet.close), action("Preview", () => void preview())));
      input.focus(); input.select();
    } else if (step.phase === "scanning" || step.phase === "applying") {
      const status = node("p", step.phase === "scanning" ? "Looking for links to this heading…" : "Updating…"); status.setAttribute("role", "status");
      content.append(status);
    } else if (step.phase === "preview") renderPreview(step.plan, step.coverage);
    else renderDone(step.plan, step.outcome);
  }

  function renderPreview(plan: HeadingPlan, coverage: Coverage): void {
    const { marks } = plan.heading;
    content.append(node("p", plan.path.split("/").pop()), line("del", `${marks} ${plan.heading.text}`), line("add", `${marks} ${plan.text}`));
    const run = action("", () => void apply(plan));
    const label = (): void => { const n = selectedLinks(plan); run.textContent = n ? `Apply heading and ${links(n)}` : "Apply heading only"; };
    const total = plan.notes.reduce((sum, n) => sum + n.edits.length, 0);
    content.append(node("h3", total ? `Links to update · ${total}` : "No links to update"));
    for (const note of plan.notes) {
      const group = node("section"); group.className = "heading-rename-note"; group.append(node("strong", relative(note.path)));
      for (const edit of note.edits) {
        const box = node("input"); box.type = "checkbox"; box.checked = edit.checked;
        box.addEventListener("change", () => { edit.checked = box.checked; label(); });
        const row = node("label"), text = node("span");
        const after = edit.before.slice(0, edit.before.length - (edit.to - edit.from)) + edit.insert;
        text.append(node("small", `Line ${edit.line}`), line("del", edit.before), line("add", after));
        row.append(box, text); group.append(row);
      }
      content.append(group);
    }
    const missed = coverage.failed ? "The folder could not be checked for links." : [coverage.skipped && `${coverage.skipped} unreadable or large ${coverage.skipped === 1 ? "note was" : "notes were"} not checked.`, coverage.capped && "Only the first 5,000 files of this folder were checked."].filter(Boolean).join(" ");
    if (missed) { const note = node("p", `${missed} Links there are not updated.`); note.setAttribute("role", "alert"); content.append(note); }
    else if (!deps.folder) content.append(node("p", "No folder is open, so only this note was checked."));
    label();
    content.append(buttons(action("Back", () => show({ phase: "naming", error: "" })), ...(missed ? [action("Retry", () => void preview())] : []), run));
    run.focus();
  }

  function renderDone(plan: HeadingPlan, outcome: RenameOutcome): void {
    const status = node("p", `Heading${outcome.links ? ` and ${links(outcome.links)}` : ""} updated. ${plan.path.split("/").pop()} has unsaved changes: save it to keep the new heading.`); status.setAttribute("role", "status");
    content.append(status);
    for (const { path, reason } of outcome.skipped) {
      const row = node("p", `${relative(path)} ${reason === "changed" ? "changed since the preview and was skipped." : "could not be updated safely and was skipped."} `);
      row.append(action("Open", () => { sheet.close(); deps.open(path); })); content.append(row);
    }
    const done = action("Done", sheet.close);
    content.append(buttons(...(deps.folder ? [action("Check folder links", () => { sheet.close(); deps.checkLinks(); })] : []), done));
    done.focus();
  }
  show({ phase: "naming", error: "" });
}
