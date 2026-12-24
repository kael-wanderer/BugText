/**
 * The action being edited in Settings ▸ AI ▸ Actions. The form shows what the action reads and
 * where the result goes; an action that reads chosen notes, or writes a note or properties, is
 * saved with a `recipe` and asks before each run. Inputs, path and template stay in the draft
 * while the form is open, so switching back and forth loses nothing.
 */
import { validRecipe, type Recipe, type RecipeInput, type RecipeOutput, type SavedAction } from "../ai/actions-store";
import { outputPath } from "../recipes/path";

export type Reads = "selection" | "note" | "chosen";
export type Result = "edit" | "chat" | "note" | "properties";
export type ActionDraft = {
  action: SavedAction; // name, instruction, engine, panel and any field BugText does not know
  reads: Reads;
  result: Result;
  inputs: RecipeInput[]; // used when `reads` is "chosen"
  path: string; // used when `result` is "note"
  template: string;
};

export function freshAction(): SavedAction {
  return { id: crypto.randomUUID(), name: "", instruction: "", result: "edit", input: "selection-or-note", engine: null, panel: true };
}

export function openDraft(source: SavedAction): ActionDraft {
  const action = structuredClone(source);
  const recipe = action.recipe;
  if (!recipe) {
    return { action, reads: action.input === "note" ? "note" : "selection", result: action.result === "edit" ? "edit" : "chat",
      inputs: [{ kind: "changed", days: 7 }], path: "", template: "" };
  }
  const { output } = recipe;
  // The current note sent to Chat stays "chosen": as "Whole note" it would stop asking first.
  return { action, reads: wholeNote(recipe.inputs) && output.kind !== "chat" ? "note" : "chosen", result: output.kind,
    inputs: structuredClone(recipe.inputs), path: output.kind === "note" ? output.path : "", template: recipe.template ?? "" };
}

export function asksFirst(draft: ActionDraft): boolean {
  return draft.reads === "chosen" || draft.result === "note" || draft.result === "properties";
}

const RESULTS: { value: Result; label: string }[] = [
  { value: "edit", label: "Edit (review)" },
  { value: "chat", label: "Answer in Chat" },
  { value: "note", label: "Note…" },
  { value: "properties", label: "Properties of the current note" },
];
/** Several notes have no single text to edit. */
export function resultChoices(reads: Reads): typeof RESULTS {
  return RESULTS.filter(r => reads !== "chosen" || r.value !== "edit");
}

export function setReads(draft: ActionDraft, reads: Reads): void {
  draft.reads = reads;
  if (reads === "chosen" ? draft.result === "edit" : reads === "selection" && asksFirst(draft)) draft.result = "chat";
}
/** A note or properties are made from the whole note, never from a selection. */
export function setResult(draft: ActionDraft, result: Result): void {
  draft.result = result;
  if (draft.reads === "selection" && asksFirst(draft)) draft.reads = "note";
}

const wholeNote = (inputs: RecipeInput[]) => inputs.length === 1 && inputs[0].kind === "current-note";

function draftRecipe(draft: ActionDraft): Recipe {
  const old = draft.action.recipe;
  const kept = old && old.output.kind === draft.result ? old.output : {};
  const output = { ...kept, ...(draft.result === "note" ? { kind: "note", path: draft.path } : { kind: draft.result }) } as RecipeOutput;
  const recipe: Recipe = { ...old, inputs: draft.reads === "chosen" || wholeNote(draft.inputs) ? draft.inputs : [{ kind: "current-note" }], output };
  if (draft.template) recipe.template = draft.template; else delete recipe.template;
  return structuredClone(recipe);
}

/** The action to save. */
export function draftAction(draft: ActionDraft): SavedAction {
  const action = structuredClone(draft.action);
  if (asksFirst(draft)) return { ...action, result: "answer", input: "note", recipe: draftRecipe(draft) };
  delete action.recipe;
  return { ...action, result: draft.result === "edit" ? "edit" : "answer", input: draft.reads === "note" ? "note" : "selection-or-note" };
}

/** Why the inputs or the result cannot be saved yet, or null. A path is checked as a run would check it. */
export function draftProblem(draft: ActionDraft): string | null {
  if (!asksFirst(draft)) return null;
  const recipe = draftRecipe(draft);
  const { output } = recipe;
  const usesCurrent = recipe.inputs.some(i => i.kind === "current-note");
  if (output.kind === "note") {
    if (!output.path) return "Enter an output path.";
    const path = outputPath(output.path, { now: new Date(), current: usesCurrent ? "note.md" : null });
    if ("error" in path) return path.error;
  }
  if (validRecipe(recipe)) return null;
  if (output.kind === "properties" && !usesCurrent) return "Add Current note to the inputs to change its properties.";
  return "Complete the inputs.";
}
