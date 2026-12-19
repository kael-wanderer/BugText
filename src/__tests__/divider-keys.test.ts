// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { clampRatio, DIVIDER_MAX, DIVIDER_MIN, makeDividerAccessible, ratioForKey } from "../divider-keys";

describe("divider keys", () => {
  it("moves by small steps and stays inside the minimum widths", () => {
    expect(ratioForKey("ArrowLeft", 0.5)).toBeCloseTo(0.47);
    expect(ratioForKey("ArrowRight", 0.5)).toBeCloseTo(0.53);
    expect(ratioForKey("ArrowLeft", 0.21)).toBe(DIVIDER_MIN);
    expect(ratioForKey("End", 0.5)).toBe(DIVIDER_MAX);
    expect(ratioForKey("a", 0.5)).toBeNull();
    expect(clampRatio(2)).toBe(DIVIDER_MAX);
  });

  it("is a focusable separator that resizes with arrows and resets on double-click", () => {
    const divider = document.createElement("div");
    let ratio = 0.5;
    const set = vi.fn((next: number) => { ratio = next; });
    makeDividerAccessible(divider, { label: "Resize panes", get: () => ratio, set });
    expect(divider.getAttribute("role")).toBe("separator");
    expect(divider.tabIndex).toBe(0);
    divider.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", cancelable: true }));
    expect(ratio).toBeCloseTo(0.53);
    expect(divider.getAttribute("aria-valuenow")).toBe("53");
    divider.dispatchEvent(new MouseEvent("dblclick"));
    expect(ratio).toBe(0.5);
  });

  it("takes focus on a click even when the drag handler cancels mousedown, so arrows work next", () => {
    const divider = document.createElement("div");
    document.body.append(divider);
    let ratio = 0.5;
    makeDividerAccessible(divider, { label: "Resize panes", get: () => ratio, set: (next) => { ratio = next; } });
    // Like the seam and splitter owners: cancel mousedown so dragging selects no text.
    divider.addEventListener("mousedown", (event) => event.preventDefault());
    divider.dispatchEvent(new MouseEvent("mousedown", { button: 0, bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(divider);
    divider.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    expect(ratio).toBeCloseTo(0.53);
    divider.remove();
  });

  it("does not take focus on a right or middle click", () => {
    const divider = document.createElement("div");
    const other = document.createElement("button");
    document.body.append(divider, other);
    makeDividerAccessible(divider, { label: "Resize panes", get: () => 0.5, set: () => {} });
    other.focus();
    divider.dispatchEvent(new MouseEvent("mousedown", { button: 2, bubbles: true, cancelable: true }));
    divider.dispatchEvent(new MouseEvent("mousedown", { button: 1, bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(other);
    divider.remove(); other.remove();
  });
});
