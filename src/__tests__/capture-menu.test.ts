// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { createCaptureMenu } from "../capture/menu";

describe("capture menu", () => {
  it("shows four actions above the selection and keeps it on mousedown", () => {
    const run = vi.fn();
    const menu = createCaptureMenu(document, run);
    menu.show(new DOMRect(100, 200, 50, 20));
    const element = document.querySelector<HTMLElement>(".capture-menu")!;
    expect(element.hidden).toBe(false);
    const buttons = [...element.querySelectorAll("button")];
    expect(buttons.map((b) => b.textContent)).toEqual(["Excerpt", "Task", "Ask AI", "Copy link"]);
    const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    buttons[0].dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    buttons[1].click();
    expect(run).toHaveBeenCalledWith("task");
    expect(element.hidden).toBe(true);
    expect(element.style.top).toBe("154px");
    menu.destroy();
  });
  it("shows the current shortcut, and only the action when there is none", () => {
    const keys: Record<string, string> = { "edit.capture_excerpt": "⇧⌘E" };
    const run = vi.fn();
    const menu = createCaptureMenu(document, run, id => keys[id] ?? "");
    const labels = () => [...document.querySelectorAll(".capture-menu button")].map(b => [b.firstChild!.textContent, [...b.querySelectorAll("kbd")].filter(k => !k.hidden).map(k => k.textContent).join()]);
    menu.show(new DOMRect(100, 200, 50, 20));
    expect(labels()).toEqual([["Excerpt", "⇧⌘E"], ["Task", ""], ["Ask AI", ""], ["Copy link", ""]]);
    keys["edit.capture_excerpt"] = "⌃⌥E"; menu.show(new DOMRect(100, 200, 50, 20)); expect(labels()[0]).toEqual(["Excerpt", "⌃⌥E"]);
    delete keys["edit.capture_excerpt"]; menu.show(new DOMRect(100, 200, 50, 20)); expect(labels()[0]).toEqual(["Excerpt", ""]);
    document.querySelector<HTMLButtonElement>(".capture-menu button")!.click(); expect(run).toHaveBeenCalledWith("excerpt");
    menu.destroy();
  });
  it("shows below a selection near the top", () => {
    const menu = createCaptureMenu(document, vi.fn());
    menu.show(new DOMRect(10, 20, 50, 20));
    expect(document.querySelector<HTMLElement>(".capture-menu")!.style.top).toBe("48px");
    menu.destroy();
  });
  it("hides on Escape and on outside mousedown", () => {
    const menu = createCaptureMenu(document, vi.fn());
    const element = () => document.querySelector<HTMLElement>(".capture-menu")!;
    menu.show(new DOMRect(100, 200, 50, 20));
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(element().hidden).toBe(true);
    menu.show(new DOMRect(100, 200, 50, 20));
    document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    expect(element().hidden).toBe(true);
    menu.destroy();
    expect(document.querySelector(".capture-menu")).toBeNull();
  });
});
