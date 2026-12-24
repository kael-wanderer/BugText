/** "Start from…": opens a copy of a ready-made action in the editor. */
import { STARTER_ACTIONS, type StarterAction } from "./starters";

export function starterMenu(pick: (starter: StarterAction) => void): HTMLSelectElement {
  const menu = document.createElement("select"); menu.className = "st-select"; menu.setAttribute("aria-label", "Start from");
  menu.append(new Option("Start from…", ""), ...STARTER_ACTIONS.map(s => new Option(s.name, s.name)));
  menu.addEventListener("change", () => {
    const starter = STARTER_ACTIONS.find(s => s.name === menu.value);
    menu.value = "";
    if (starter) pick(starter);
  });
  return menu;
}
