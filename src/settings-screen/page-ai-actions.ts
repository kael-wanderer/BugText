import type { ActionsFile, SavedAction } from "../ai/actions-store";
import { ActionsChanged, parseActions } from "../ai/actions-store";
import { QUICK_ACTIONS } from "../ai/quick-actions";
import { engineKey, engineOptions, effortLevels, modelOptions } from "../ai/engines";
import type { ScreenDeps } from "./screen";
import type { Engine } from "../ai/aisettings";
import { describeAction } from "../ai/describe-action";
import { button, caption, row, toggle, select, group } from "./controls";
import { dragRow } from "./row-drag";
import { starterMenu } from "../recipes/starter-menu";
import { inputRows, type ActionEditorDeps } from "./action-inputs";
import { asksFirst, draftAction, draftProblem, freshAction, resultChoices, setReads, setResult } from "./action-draft";
import { actionSession, conflictOf, copyOf, startEdit, touched, type ActionEdit } from "./action-edit";
import { focusPlace, restorePlace } from "./focus-place";
import type { RecipeHost } from "../recipes/host";
export type ActionsPageDeps = {
  getFile(): ActionsFile;
  hasError(): boolean;
  save(file: ActionsFile): Promise<void>;
  run(action: SavedAction): void;
  openFile(): void;
  /** The editor's view of the open folder (R16). */
  recipes?: ActionEditorDeps;
  /** In the app: the editor deps are derived from the host on first use. */
  recipeHost?: () => RecipeHost;
};
const ASKS = "Asks first: before each run you see which notes are sent and where the result goes.";
const AT_ONCE = "Runs at once on the note in front of you. A change is shown as a diff before it is made.";

export function renderActions(host: HTMLElement, deps: ScreenDeps): void {
  const api = deps.actions;
  if (!api) return;
  const page = document.createElement("div"); host.append(page);
  const session = actionSession(api);
  session.draw = () => draw();
  session.say = text => { notice.textContent = text; };
  session.editorDeps ??= api.recipes;
  /** An action the Actions sheet or a failed run sent here. */
  let waiting: SavedAction | null = null;
  if (!session.editorDeps && api.recipeHost) {
    const recipeHost = api.recipeHost();
    void import("../recipes/host").then(({ actionEditorDeps }) => { session.editorDeps ??= actionEditorDeps(recipeHost, () => session.draw()); waiting = session.editorDeps.takeEdit(); draw(); if (waiting) edit(waiting); });
  } else waiting = session.editorDeps?.takeEdit() ?? null;
  let deleted: { action: SavedAction; index: number } | null = null;
  const notice = document.createElement("div"); notice.className = "st-action-notice"; notice.setAttribute("role", "status");
  /** Applies `change` to the list as it is now, and once more when another window saved in between. */
  async function persist(change: (actions: SavedAction[]) => SavedAction[] | null, saved?: ActionEdit): Promise<void> {
    if (saved) { if (saved.phase === "saving") return; saved.phase = "saving"; draw(); }
    let problem = "";
    try {
      for (let attempt = 0; ; attempt++) {
        const actions = change([...api!.getFile().actions]);
        if (!actions) break;
        try { await api!.save({ ...api!.getFile(), actions }); if (saved && session.edit === saved) session.edit = null; break; }
        catch (e) { if (attempt || !(e instanceof ActionsChanged)) throw e; }
      }
    } catch (e) { problem = e instanceof Error ? e.message : "Could not save actions"; }
    if (saved) saved.phase = "editing";
    session.draw();
    if (problem) session.say(problem);
  }
  function engineName(engine: Engine): string {
    const key = engineKey(engine);
    return engineOptions(deps.getAISettings(), deps.getClis(), engine).find(o => o.value === key)?.label ?? key;
  }
  function edit(action: SavedAction): void {
    leave(() => { session.edit = startEdit(action, api!.getFile().actions); draw(); focusField("Name"); });
  }
  /** Runs `next` now, or after the person agrees to drop unfinished work. */
  function leave(next: () => void): void {
    const open = session.edit;
    if (!open || !touched(open)) { session.edit = null; next(); return; }
    if (open.phase === "saving") return;
    const keep = button("Keep editing", () => { notice.replaceChildren(); focusField("Name"); });
    notice.replaceChildren(document.createTextNode(`"${open.draft.action.name || "New action"}" has unsaved changes. `), keep,
      button("Discard", () => { session.edit = null; next(); }));
    keep.focus();
  }
  function focusField(label: string): void { page.querySelector<HTMLElement>(`.st-action-form [aria-label="${label}"]`)?.focus(); }

  function actionRow(a: SavedAction, actions: SavedAction[]): HTMLElement {
    const item = row("my-actions", a.name, `${describeAction(a)}${a.engine ? ` · ${engineName(a.engine.engine)}` : ""}`, group(
      button("Edit", () => edit(a)),
      button("Duplicate", () => edit({ ...a, id: crypto.randomUUID(), name: `${a.name.slice(0, 50)} copy` })),
      button("Delete", () => { deleted = { action: a, index: actions.indexOf(a) }; if (session.edit?.draft.action.id === a.id && !touched(session.edit)) session.edit = null; void persist(now => now.filter(x => x.id !== a.id)); }),
    ));
    const grip = document.createElement("span"); grip.textContent = "⋮⋮"; grip.setAttribute("aria-hidden", "true"); grip.className = "st-action-grip";
    // Inside the label: the row is a two-column grid, and a third child pushes the buttons out of line.
    const label = item.querySelector(".st-row-label")!; label.prepend(grip);
    if (a.recipe) { const asks = document.createElement("span"); asks.className = "st-ask"; asks.textContent = "Asks first"; label.append(asks); }
    item.classList.add("st-action-row"); item.dataset.action = a.id;
    dragRow(item, ".st-action-row", target => {
      void persist(next => {
        const from = next.findIndex(x => x.id === a.id), to = next.findIndex(x => x.id === target.dataset.action);
        if (from < 0 || to < 0) return null;
        const [moved] = next.splice(from, 1); next.splice(to, 0, moved); return next;
      });
    });
    return item;
  }

  /** Redraws the page; the field being typed in keeps its focus and caret. */
  function draw(): void {
    const place = focusPlace(page, document.activeElement);
    paint();
    restorePlace(page, place);
  }

  function paint(): void {
    page.replaceChildren(caption("Built-in"));
    for (const a of QUICK_ACTIONS) page.append(row(`action-${a.feature}`, a.label, describeAction({ input: "selection-or-note", result: a.kind === "edit" ? "edit" : "answer" }), toggle(a.label, deps.getAISettings().enabled[a.feature], value => {
      const next = structuredClone(deps.getAISettings()); next.enabled[a.feature] = value; deps.onAISettingsChange(next);
    })));
    page.append(caption("My actions")); page.dataset.setting = "my-actions";
    if (api!.hasError()) { const warning = document.createElement("p"); warning.textContent = "ai-actions.json could not be read. Built-in actions still work; your file was not changed."; page.append(warning, button("Open file", api!.openFile)); }
    const actions = api!.getFile().actions;
    page.append(...actions.map(a => actionRow(a, actions)));
    if (!actions.length) page.append(Object.assign(document.createElement("p"), { textContent: "No actions yet. Save a prompt you use often." }));
    const add = group(button("＋ New action", () => edit(freshAction())), starterMenu(starter => edit({ ...freshAction(), ...starter })));
    add.classList.add("st-action-add"); page.append(add);
    if (session.edit) { const form = document.createElement("div"); form.className = "st-action-form"; page.append(form); paintForm(form, session.edit); }
    notice.replaceChildren();
    if (deleted) notice.append(document.createTextNode(`Deleted "${deleted.action.name}" · `), button("Undo", () => { const { action, index } = deleted!; deleted = null; void persist(next => { next.splice(index, 0, action); return next; }); }));
    page.append(notice);
  }

  function paintForm(form: HTMLElement, open: ActionEdit): void {
    const current = open.draft;
    const a = current.action;
    const conflict = conflictOf(open, api!.getFile().actions);
    form.inert = open.phase === "saving";
    const asks = asksFirst(current);
    const repaint = (focus: string) => { paintForm(form, open); focusField(focus); };
    form.replaceChildren();
    if (conflict) form.append(conflictNote(open, conflict));
    function field(label: string, key: "name" | "instruction"): void {
      const input = document.createElement(key === "instruction" ? "textarea" : "input"); input.className = "st-text"; input.value = a[key]; input.maxLength = key === "name" ? 60 : 8000; input.setAttribute("aria-label", label); input.addEventListener("input", () => { a[key] = input.value; }); form.append(row("my-actions", label, null, input));
    }
    field("Name", "name"); field("Instruction", "instruction");
    form.append(row("my-actions", "Reads", null, select("Reads", [{ value: "selection", label: "Selection, else whole note" }, { value: "note", label: "Whole note" }, { value: "chosen", label: "Chosen notes and tasks…" }], current.reads, value => { setReads(current, value); repaint("Reads"); })));
    form.append(row("my-actions", "Result", null, select("Result", resultChoices(current.reads), current.result, value => { setResult(current, value); repaint("Result"); })));

    const save = conflict
      ? button("Save as copy", () => { const copy = copyOf(current, api!.getFile().actions); if (valid([...api!.getFile().actions, copy])) void persist(now => [...now, copy], open); }, "primary")
      : button("Save", () => { if (validated()) void persist(withDraft, open); }, "primary");
    const problem = document.createElement("p"); problem.className = "st-note st-action-problem"; problem.setAttribute("role", "status");
    if (asks) inputRows(form, current, session.editorDeps, () => { const text = draftProblem(current); problem.textContent = text ?? ""; save.disabled = text !== null; }, () => session.draw());
    engineRows();
    if (!asks) form.append(row("my-actions", "Show in AI panel", null, toggle("Show in AI panel", a.panel, value => { a.panel = value; })));
    form.append(Object.assign(document.createElement("p"), { className: "st-note st-action-rule", textContent: asks ? ASKS : AT_ONCE }), problem);
    const cancel = button("Cancel", () => leave(() => draw()));
    form.append(asks ? group(cancel, save) : group(button("Try on selection", () => { if (validated()) api!.run(draftAction(current)); }), cancel, save));

    function engineRows(): void {
      const choices = engineOptions(deps.getAISettings(), deps.getClis(), a.engine?.engine ?? { kind: "none" });
      form.append(row("my-actions", "Engine", null, select("Engine", [{ value: "chat", label: "Same as Chat" }, ...choices], a.engine ? engineKey(a.engine.engine) : "chat", value => { a.engine = value === "chat" ? null : { engine: choices.find(x => x.value === value)!.engine, model: "", effort: "" }; repaint("Engine"); })));
      if (!a.engine) return;
      const engine = a.engine;
      form.append(row("my-actions", "Model", null, select("Model", modelOptions(engine.engine, deps.getAISettings(), deps.getClis(), deps.getModelsCache(), engine.model).filter(x => x.value !== "__custom"), engine.model, value => { engine.model = value; })));
      const custom = document.createElement("input"); custom.className = "st-text"; custom.value = engine.model; custom.setAttribute("aria-label", "Custom model"); custom.addEventListener("input", () => { engine.model = custom.value; }); form.append(custom);
      const levels = effortLevels(engine.engine); if (levels.length) form.append(row("my-actions", "Effort", null, select("Effort", [{ value: "", label: "Default" }, ...levels.map(value => ({ value, label: value }))], engine.effort, value => { engine.effort = value; })));
    }
    /** The whole list with this action in its place, or null when another window changed the action. */
    function withDraft(next: SavedAction[]): SavedAction[] | null {
      if (conflictOf(open, next)) return null;
      const at = next.findIndex(x => x.id === a.id);
      if (at < 0) next.push(draftAction(current)); else next[at] = draftAction(current);
      return next;
    }
    function valid(next: SavedAction[]): boolean {
      if (parseActions(JSON.stringify({ version: 2, actions: next }))) return true;
      notice.textContent = "Enter a unique name (up to 60 characters) and an instruction (up to 8,000 characters).";
      return false;
    }
    function validated(): boolean {
      const others = api!.getFile().actions.filter(x => x.id !== a.id);
      return valid([...others, draftAction(current)]);
    }
  }
  function conflictNote(open: ActionEdit, conflict: "changed" | "deleted"): HTMLElement {
    const box = document.createElement("div"); box.className = "st-action-conflict"; box.setAttribute("role", "alert");
    const text = document.createElement("p");
    text.textContent = conflict === "deleted" ? "This action was deleted. Your draft is still here." : "Another window saved this action. Your draft is still here.";
    box.append(text);
    const saved = api!.getFile().actions.find(x => x.id === open.draft.action.id);
    if (!saved) return box;
    const compare = button(open.comparing ? "Hide comparison" : "Compare", () => { open.comparing = !open.comparing; draw(); });
    compare.setAttribute("aria-label", "Compare with the saved version");
    box.append(compare);
    if (open.comparing) {
      const sides = document.createElement("div"); sides.className = "st-action-compare";
      for (const [title, version] of [["Your draft", draftAction(open.draft)], ["Saved version", saved]] as const) {
        const side = document.createElement("section");
        for (const [tag, line] of [["h4", title], ["strong", version.name], ["small", `${describeAction(version)}${version.engine ? ` · ${engineName(version.engine.engine)}` : ""}`], ["pre", version.instruction]] as const)
          side.append(Object.assign(document.createElement(tag), { textContent: line }));
        sides.append(side);
      }
      box.append(sides);
    }
    return box;
  }
  draw();
  if (waiting) edit(waiting);
}
