/** One line about a saved action: what it reads and where the result goes. */
import type { Recipe, RecipeInput, SavedAction } from "./actions-store";

function inputLabel(input: RecipeInput): string {
  switch (input.kind) {
    case "current-note": return "Current note";
    case "files": return "Selected files";
    case "glob": return `Notes matching ${input.folder ? `${input.folder.replace(/\/$/, "")}/` : ""}${input.glob}`;
    case "view": return "Saved view";
    case "changed": return `Changed in ${input.days} days`;
    case "completed-tasks": return `Completed tasks in ${input.days} days`;
  }
}

function describeRecipe(recipe: Recipe): string {
  const inputs = recipe.inputs.map((input, i) => {
    // Completed tasks over the same days as a "changed" input before it need no second range.
    const label = input.kind === "completed-tasks" && recipe.inputs.some(o => o.kind === "changed" && o.days === input.days) ? "Completed tasks" : inputLabel(input);
    return i === 0 ? label : label[0].toLowerCase() + label.slice(1);
  }).join(" + ");
  const output = recipe.output.kind === "chat" ? "Chat" : recipe.output.kind === "properties" ? "properties as a diff" : recipe.output.path;
  return `${inputs} → ${output}`;
}

/** "Changed in 7 days + completed tasks → Reviews/{{year}}-W{{week}}.md" */
export function describeAction(action: Pick<SavedAction, "input" | "result" | "recipe">): string {
  if (action.recipe) return describeRecipe(action.recipe);
  return `${action.input === "note" ? "Whole note" : "Selection, else whole note"} → ${action.result === "edit" ? "review as a diff" : "Chat"}`;
}
