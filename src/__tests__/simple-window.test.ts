// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { mountSimpleWindow } from "../simple-window";

it("renders empty, single and multiple document states with safe titles", () => {
  document.body.innerHTML = '<div id="app"><header id="titlebar"><button id="titlebar-recovery"></button><button id="ab-settings"></button></header></div>';
  const action = vi.fn();
  const surface = mountSimpleWindow({ newNote: action, openFile: action, openFolder: action,
    openRecent: action, closeTab: action, save: action, saveAs: action, find: action, wrap: action, tabActions: action, compare: action, moveToWorkspace: action });
  const home = document.querySelector<HTMLElement>(".simple-home")!;
  const more = document.querySelector<HTMLButtonElement>('#titlebar [aria-label="Document actions"]')!;
  surface.render("", false, 0);
  expect(home.hidden).toBe(false);
  expect(more.hidden).toBe(true);
  home.querySelector("button")!.click();
  expect(action).toHaveBeenCalledOnce();
  surface.render("<img>", true, 1);
  expect(home.hidden).toBe(true);
  expect(more.hidden).toBe(false);
  expect(document.querySelector(".simple-title")!.textContent).toBe("<img> •");
  expect(document.querySelector("img")).toBeNull();
  surface.render("second.md", false, 2);
  expect(document.querySelector(".simple-title")!.textContent).toBe("second.md");
});
