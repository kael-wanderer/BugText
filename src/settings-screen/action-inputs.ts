/** Settings ▸ AI ▸ Actions: the inputs, output path and template of an action that asks first (spec 5.3). All text by textContent / .value. */
import type { RecipeInput, SavedAction } from "../ai/actions-store";
import type { ActionDraft } from "./action-draft";
import { button, group, row, select } from "./controls";

export type ActionEditorDeps = {
  folder(): string | null;
  notes(): string[]; // the folder's notes, relative to it
  pickNote(files: string[]): Promise<string | null>;
  views(): { id: string; name: string }[];
  /** An action the editor should open with (from the Actions sheet or a failed run), once. */
  takeEdit(): SavedAction | null;
};

const KINDS: { value: RecipeInput["kind"]; label: string }[] = [
  { value: "current-note", label: "Current note" },
  { value: "files", label: "Selected files" },
  { value: "glob", label: "Notes in a folder" },
  { value: "view", label: "Saved view" },
  { value: "changed", label: "Changed in the last N days" },
  { value: "completed-tasks", label: "Completed tasks in the last N days" },
];
const NO_FOLDER = "Open a folder to choose notes.";

function text(label: string, value: string, change: (value: string) => void, area = false): HTMLInputElement | HTMLTextAreaElement {
  const input = document.createElement(area ? "textarea" : "input"); input.className = "st-text";
  input.value = value; input.setAttribute("aria-label", label);
  input.addEventListener("input", () => change(input.value));
  return input;
}

/**
 * Draws the rows of an action that asks first: its inputs (when it reads chosen notes), the output
 * path and the template. `changed` runs after every edit so the caller can enable Save; `redraw`
 * draws the page that replaced this form.
 */
export function inputRows(form: HTMLElement, draft: ActionDraft, deps: ActionEditorDeps | undefined, changed: () => void, redraw: () => void = () => {}): void {
  const box = document.createElement("div"); box.className = "st-action-inputs";
  form.append(box);
  const folder = deps?.folder() ?? null;
  const { inputs } = draft;

  function inputControls(input: RecipeInput, index: number): HTMLElement {
    const controls = document.createElement("div"); controls.className = "st-action-input";
    controls.append(select("Input kind", KINDS, input.kind, kind => {
      inputs[index] = kind === "files" ? { kind, paths: [] } : kind === "glob" ? { kind, folder: "", glob: "**/*.md" } :
        kind === "view" ? { kind, viewId: deps?.views()[0]?.id ?? "" } : kind === "changed" || kind === "completed-tasks" ? { kind, days: 7 } : { kind };
      paint();
    }));
    if (input.kind === "changed" || input.kind === "completed-tasks") {
      const days = text("Days", String(input.days), value => { input.days = Number(value); changed(); }) as HTMLInputElement;
      days.type = "number"; days.min = "1"; days.max = "365"; controls.append(days);
    } else if (input.kind === "glob") {
      controls.append(text("Folder", input.folder, value => { input.folder = value.trim(); changed(); }), text("Glob", input.glob, value => { input.glob = value.trim(); changed(); }));
    } else if (input.kind === "files") {
      const list = document.createElement("ul"); list.className = "st-action-files";
      input.paths.forEach((path, i) => {
        const li = document.createElement("li"); li.append(document.createTextNode(path), button("Remove", () => { input.paths.splice(i, 1); paint(); }));
        list.append(li);
      });
      const add = button("Add note…", () => {
        if (!deps || !folder) return;
        const notes = deps.notes();
        void deps.pickNote(notes).then(picked => {
          if (!picked || !notes.includes(picked)) return;
          if (!input.paths.includes(picked) && input.paths.length < 50) input.paths.push(picked);
          // The page may have been drawn again while the picker was open.
          if (box.isConnected) paint(); else redraw();
        });
      });
      add.disabled = !folder || !deps;
      controls.append(list, add);
      if (!folder) controls.append(Object.assign(document.createElement("p"), { className: "st-note", textContent: NO_FOLDER }));
    } else if (input.kind === "view") {
      const views = deps?.views() ?? [];
      const options = [...views.map(v => ({ value: v.id, label: v.name }))];
      if (input.viewId && !views.some(v => v.id === input.viewId)) options.push({ value: input.viewId, label: "Missing view" });
      if (!options.length) options.push({ value: "", label: "No saved views" });
      const picker = select("Saved view", options, input.viewId, value => { input.viewId = value; changed(); });
      picker.disabled = !folder;
      controls.append(picker);
      if (!folder) controls.append(Object.assign(document.createElement("p"), { className: "st-note", textContent: NO_FOLDER }));
    }
    if (inputs.length > 1) controls.append(button("Remove input", () => { inputs.splice(index, 1); paint(); }));
    return controls;
  }

  function paint(): void {
    box.replaceChildren();
    if (draft.reads === "chosen") {
      inputs.forEach((input, index) => box.append(row("my-actions", index === 0 ? "Inputs" : "", null, inputControls(input, index))));
      if (inputs.length < 6) box.append(group(button("＋ Add input", () => { inputs.push({ kind: "changed", days: 7 }); paint(); })));
    }
    if (draft.result === "note") {
      box.append(row("my-actions", "Output path", "Placeholders: {{date}} {{year}} {{month}} {{day}} {{week}} {{title}} {{dir}}",
        text("Output path", draft.path, value => { draft.path = value.trim(); changed(); })));
    }
    box.append(row("my-actions", "Template (optional)", null, text("Template", draft.template, value => { draft.template = value; changed(); }, true)));
    changed();
  }
  paint();
}
