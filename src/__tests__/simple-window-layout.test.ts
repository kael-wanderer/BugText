// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { startingUi } from "../window-sessions";
import { freshState } from "../state";

// The project has no Node type definitions; give fs the one call used here.
const { readFileSync } = (await import("node:fs" as string)) as {
  readFileSync: (path: string, encoding: "utf8") => string;
};

const el = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const shown = (selector: string) => {
  for (let node: HTMLElement | null = el(selector); node; node = node.parentElement)
    if (getComputedStyle(node).display === "none") return false;
  return getComputedStyle(el(selector)).visibility !== "hidden";
};
const columns = () => getComputedStyle(el(".workbench")).gridTemplateColumns;

/** The page's own structure and stylesheets, as a Simple window. */
beforeEach(() => {
  const page = new DOMParser().parseFromString(readFileSync("index.html", "utf8"), "text/html");
  page.querySelectorAll("script, link").forEach(node => node.remove());
  document.head.innerHTML = "";
  for (const file of ["styles", "workbench", "simple-window"]) {
    const style = document.createElement("style");
    style.textContent = readFileSync(`src/${file}.css`, "utf8");
    document.head.append(style);
  }
  document.body.innerHTML = page.body.innerHTML;
  document.body.className = "ai-hidden";
  document.body.dataset.windowKind = "simple";
});

describe("Settings with no document open (BUG-086)", () => {
  beforeEach(() => document.body.classList.add("simple-empty"));

  it("hides the empty editor behind the start screen", () => {
    expect(shown("#editorarea")).toBe(false);
  });

  it("shows the Settings page and its navigation", () => {
    document.body.classList.add("settings-active");
    for (const id of ["#settings-pane", "#settings-rail"]) {
      el(id).hidden = false;
      expect(shown(id), id).toBe(true);
    }
    expect(shown("#editorarea")).toBe(false);
  });
});

describe("AI panel in a Simple window (BUG-087)", () => {
  it("takes no room until something opens it", () => {
    // jsdom ignores selector weight, so it cannot judge `body.ai-hidden #ai-panel` itself.
    expect(columns()).toBe("0 0 minmax(0, 1fr) 0 0");
  });

  it.each([["with a document", ""], ["on the start screen", "simple-empty"]])("shows %s once it is open", (_, state) => {
    document.body.className = state;
    expect(shown("#ai-panel")).toBe(true);
    expect(columns()).toContain("--ai-w");
  });

  it("stays out of focus mode and Settings", () => {
    document.body.className = "focus-active";
    expect(columns()).toBe("0 0 minmax(0, 1fr) 0 0");
    document.body.className = "settings-active";
    expect(shown("#ai-panel")).toBe(false);
  });

  it("starts closed in a Simple window, and as it was in a Workspace", () => {
    const saved = { ...freshState(), aiVisible: true };
    expect(startingUi("simple", saved).aiVisible).toBe(false);
    expect(startingUi("workspace", saved)).toEqual(saved);
    expect(saved.aiVisible).toBe(true);
  });
});
