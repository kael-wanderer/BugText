/** The Actions sheet: every saved action with what it does and Run; those that ask first show their status (spec 5.4). */
import type { Recipe, SavedAction } from "../ai/actions-store";
import { describeAction } from "../ai/describe-action";
import { action as button, node, organizeSheet } from "../notes/sheet";
import type { RunRecord } from "./runs";
import { starterMenu } from "./starter-menu";
import type { StarterAction } from "./starters";

export function statusText(recipe: Recipe, last: RunRecord | undefined, changed: number): string {
  if (!last) return "Never run";
  if (recipe.inputs.some(i => i.kind === "current-note")) {
    const at = new Date(last.at);
    return Number.isNaN(at.getTime()) ? "Run before" : `Last run ${at.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
  }
  if (!changed) return "Up to date";
  return `${changed} ${changed === 1 ? "source" : "sources"} changed since last run`;
}

export function openActionsSheet(host: HTMLElement, deps: {
  actions: () => SavedAction[];
  status: (a: SavedAction) => Promise<string>;
  run: (a: SavedAction) => void;
  newAction: (starter?: StarterAction) => void;
}): void {
  const sheet = organizeSheet(host, "Actions");
  sheet.body.classList.add("recipe-sheet");
  const list = node("ul"); list.className = "recipe-list";
  const actions = deps.actions();
  for (const saved of actions) {
    const li = node("li");
    const text = node("div");
    const title = node("div"); title.append(node("strong", saved.name));
    text.append(title, node("div", describeAction(saved)));
    if (saved.recipe) {
      const asks = node("span", "Asks first"); asks.className = "st-ask"; title.append(asks);
      const status = node("span"); status.className = "recipe-status"; text.append(status);
      void deps.status(saved).then(value => { status.textContent = value; }, () => {});
    }
    li.append(text, button("Run", () => { sheet.close(); deps.run(saved); }));
    list.append(li);
  }
  if (actions.length) sheet.body.append(list);
  else sheet.body.append(node("p", "No actions yet. Save a prompt you use often."));
  const create = button("New action…", () => { sheet.close(); deps.newAction(); });
  const row = node("div"); row.className = "organize-actions";
  row.append(starterMenu(starter => { sheet.close(); deps.newAction(starter); }), create); sheet.body.append(row);
  (list.querySelector("button") ?? create).focus();
}
