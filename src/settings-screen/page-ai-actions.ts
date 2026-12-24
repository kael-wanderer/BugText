import type { ActionsFile, SavedAction } from "../ai/actions-store";
import { parseActions } from "../ai/actions-store";
import { QUICK_ACTIONS } from "../ai/quick-actions";
import { engineKey, engineOptions, effortLevels, modelOptions } from "../ai/engines";
import type { ScreenDeps } from "./screen";
import type { Engine } from "../ai/aisettings";
import { describeAction } from "../ai/describe-action";
import { button, caption, row, toggle, select, group } from "./controls";
import { dragRow } from "./row-drag";
import { starterMenu } from "../recipes/starter-menu";
import { inputRows, type ActionEditorDeps } from "./action-inputs";
import { asksFirst, draftAction, draftProblem, freshAction, openDraft, resultChoices, setReads, setResult, type ActionDraft } from "./action-draft";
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
  let draft: ActionDraft | null = null;
  let editorDeps = api.recipes;
  if (!editorDeps && api.recipeHost) {
    const recipeHost = api.recipeHost();
    void import("../recipes/host").then(({ actionEditorDeps }) => { editorDeps = actionEditorDeps(recipeHost, () => draw()); const asked = take(); draw(); if (asked) focusField("Name"); });
  }
  /** True when an action was waiting to be edited. */
  function take(): boolean { const waiting = editorDeps?.takeEdit(); if (waiting) draft = openDraft(waiting); return !!waiting; }
  take();
  let deleted: { action: SavedAction; index: number } | null = null;
  const notice = document.createElement("div"); notice.className = "st-action-notice"; notice.setAttribute("role", "status");
  async function persist(actions: SavedAction[], saved?: ActionDraft): Promise<void> {
    try { await api!.save({ ...api!.getFile(), actions }); if (saved && draft === saved) draft = null; draw(); }
    catch (e) { notice.textContent = e instanceof Error ? e.message : "Could not save actions"; }
  }
  function engineName(engine: Engine): string {
    const key = engineKey(engine);
    return engineOptions(deps.getAISettings(), deps.getClis(), engine).find(o => o.value === key)?.label ?? key;
  }
  function edit(action: SavedAction): void { draft = openDraft(action); draw(); focusField("Name"); }
  function focusField(label: string): void { page.querySelector<HTMLElement>(`.st-action-form [aria-label="${label}"]`)?.focus(); }

  function actionRow(a: SavedAction, actions: SavedAction[]): HTMLElement {
    const item = row("my-actions", a.name, `${describeAction(a)}${a.engine ? ` · ${engineName(a.engine.engine)}` : ""}`, group(
      button("Edit", () => edit(a)),
      button("Duplicate", () => edit({ ...a, id: crypto.randomUUID(), name: `${a.name.slice(0, 50)} copy` })),
      button("Delete", () => { deleted = { action: a, index: actions.indexOf(a) }; if (draft?.action.id === a.id) draft = null; void persist(actions.filter(x => x.id !== a.id)); }),
    ));
    const grip = document.createElement("span"); grip.textContent = "⋮⋮"; grip.setAttribute("aria-hidden", "true"); grip.className = "st-action-grip";
    // Inside the label: the row is a two-column grid, and a third child pushes the buttons out of line.
    const label = item.querySelector(".st-row-label")!; label.prepend(grip);
    if (a.recipe) { const asks = document.createElement("span"); asks.className = "st-ask"; asks.textContent = "Asks first"; label.append(asks); }
    item.classList.add("st-action-row"); item.dataset.action = a.id;
    dragRow(item, ".st-action-row", target => {
      const next = [...actions]; const to = next.findIndex(x => x.id === target.dataset.action); if (to < 0) return;
      next.splice(actions.indexOf(a), 1); next.splice(to, 0, a); void persist(next);
    });
    return item;
  }

  /** Redraws the page; the field being typed in keeps its focus and caret. */
  function draw(): void {
    const typing = document.activeElement as HTMLInputElement | null;
    const label = typing && page.querySelector(".st-action-form")?.contains(typing) ? typing.getAttribute("aria-label") : null;
    const caret = label && typing!.matches("textarea, input:not([type])") ? [typing!.selectionStart, typing!.selectionEnd] : null;
    paint();
    if (!label) return;
    focusField(label);
    if (caret) (document.activeElement as HTMLInputElement).setSelectionRange?.(caret[0], caret[1]);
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
    if (draft) { const form = document.createElement("div"); form.className = "st-action-form"; page.append(form); paintForm(form, draft); }
    notice.replaceChildren();
    if (deleted) notice.append(document.createTextNode(`Deleted "${deleted.action.name}" · `), button("Undo", () => { const next = [...api!.getFile().actions]; next.splice(deleted!.index, 0, deleted!.action); deleted = null; void persist(next); }));
    page.append(notice);
  }

  function paintForm(form: HTMLElement, current: ActionDraft): void {
    const a = current.action;
    const asks = asksFirst(current);
    const repaint = (focus: string) => { paintForm(form, current); focusField(focus); };
    form.replaceChildren();
    function field(label: string, key: "name" | "instruction"): void {
      const input = document.createElement(key === "instruction" ? "textarea" : "input"); input.className = "st-text"; input.value = a[key]; input.maxLength = key === "name" ? 60 : 8000; input.setAttribute("aria-label", label); input.addEventListener("input", () => { a[key] = input.value; }); form.append(row("my-actions", label, null, input));
    }
    field("Name", "name"); field("Instruction", "instruction");
    form.append(row("my-actions", "Reads", null, select("Reads", [{ value: "selection", label: "Selection, else whole note" }, { value: "note", label: "Whole note" }, { value: "chosen", label: "Chosen notes and tasks…" }], current.reads, value => { setReads(current, value); repaint("Reads"); })));
    form.append(row("my-actions", "Result", null, select("Result", resultChoices(current.reads), current.result, value => { setResult(current, value); repaint("Result"); })));

    const save = button("Save", () => { const next = validated(); if (next) void persist(next, current); }, "primary");
    const problem = document.createElement("p"); problem.className = "st-note st-action-problem"; problem.setAttribute("role", "status");
    if (asks) inputRows(form, current, editorDeps, () => { const text = draftProblem(current); problem.textContent = text ?? ""; save.disabled = text !== null; });
    engineRows();
    if (!asks) form.append(row("my-actions", "Show in AI panel", null, toggle("Show in AI panel", a.panel, value => { a.panel = value; })));
    form.append(Object.assign(document.createElement("p"), { className: "st-note st-action-rule", textContent: asks ? ASKS : AT_ONCE }), problem);
    const cancel = button("Cancel", () => { draft = null; draw(); });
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
    /** The whole list with this action in its place, or null (and a reason) when it cannot be saved. */
    function validated(): SavedAction[] | null {
      const next = [...api!.getFile().actions]; const at = next.findIndex(x => x.id === a.id);
      if (at < 0) next.push(draftAction(current)); else next[at] = draftAction(current);
      if (parseActions(JSON.stringify({ version: 2, actions: next }))) return next;
      notice.textContent = "Enter a unique name (up to 60 characters) and an instruction (up to 8,000 characters).";
      return null;
    }
  }
  draw();
}
