// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { barText, renderReviewBar, showStepPosition, stepLabel, type ReviewBarDeps } from "../review/bar";
import type { ReviewItem } from "../review/types";

const day = new Date(2026, 10, 9, 12).getTime();
const item = (over: Partial<ReviewItem> = {}): ReviewItem => ({
  path: "plan.md", state: "changed", digest: "d", changedAt: day, route: "outside", reviewedAt: day, baseline: false, hasText: true, added: 42, removed: 7, ...over,
});
const changes = { added: 42, removed: 7, lines: [3] };
const deps = (over: Partial<ReviewBarDeps> = {}): ReviewBarDeps => ({
  mark: vi.fn(async () => {}), next: vi.fn(), showDiff: vi.fn(), explain: vi.fn(), step: vi.fn(), canExplain: () => true, dirty: () => false, marks: () => 1, ...over,
});
const get = (host: HTMLElement, text: string) => [...host.querySelectorAll<HTMLButtonElement>("button:not([role=menuitem])")].find(b => b.textContent === text)!;

describe("review bar", () => {
  it("bar text for each kind of item", () => {
    expect(barText(item(), changes, 3)).toBe("Changed since you reviewed it on 9 Nov · 3 sections · +42 −7");
    expect(barText(item(), changes, 1)).toBe("Changed since you reviewed it on 9 Nov · 1 section · +42 −7");
    expect(barText(item(), null, 0)).toBe("Changed since you reviewed it on 9 Nov");
    expect(barText(item({ baseline: true, hasText: false }), null, 0)).toBe("Changed since tracking began on 9 Nov · No reviewed version yet");
    expect(barText(item({ state: "new", reviewedAt: null, hasText: false }), null, 0)).toBe("New file · not reviewed yet");
  });

  const rowLabels = (host: HTMLElement) => [...host.querySelectorAll(".review-bar-row > button, .review-stepper > button, .review-more > button")].map(b => b.textContent);
  const menuLabels = (host: HTMLElement) => [...host.querySelectorAll(".review-menu button")].map(b => b.textContent);

  it("shows one row: stepper, Show diff, More and Mark reviewed", () => {
    const host = document.createElement("div");
    renderReviewBar(host, item(), changes, 1, deps({ marks: () => 2 }));
    expect(host.querySelectorAll(".review-bar-row")).toHaveLength(1);
    expect(rowLabels(host)).toEqual(["‹", "Next change ›", "Show diff", "More ▾", "Mark reviewed", "Review & next"]);
    expect(menuLabels(host)).toEqual(["Show diff", "Explain changes", "Review & next", "Later"]);
    expect(host.querySelector(".review-step-pos")!.textContent).toBe("2 changes");
    expect(get(host, "‹").getAttribute("aria-label")).toBe("Previous change");
    expect(get(host, "Mark reviewed").classList.contains("review-mark")).toBe(true);
    expect(host.querySelector(".review-bar-text")!.getAttribute("title")).toBe(barText(item(), changes, 1));
  });

  it("new file: status, More with Later only, Mark reviewed", () => {
    const host = document.createElement("div");
    renderReviewBar(host, item({ state: "new", reviewedAt: null, hasText: false }), null, 0, deps({ marks: () => 0 }));
    expect(rowLabels(host)).toEqual(["More ▾", "Mark reviewed", "Review & next"]);
    expect(menuLabels(host)).toEqual(["Review & next", "Later"]);
  });

  it("hides Show diff without stored text and disables Mark reviewed on a dirty tab", () => {
    const host = document.createElement("div");
    renderReviewBar(host, item({ hasText: false }), null, 0, deps({ dirty: () => true }));
    expect(rowLabels(host)).not.toContain("Show diff");
    expect(menuLabels(host)).not.toContain("Show diff");
    expect(get(host, "Mark reviewed").disabled).toBe(true);
    expect(get(host, "Mark reviewed").title).toBe("Save your changes first");
  });

  it("leaves Explain changes out of More when no AI engine is configured", () => {
    const host = document.createElement("div");
    renderReviewBar(host, item(), changes, 1, deps({ canExplain: () => false }));
    expect(menuLabels(host)).toEqual(["Show diff", "Review & next", "Later"]);
  });

  it("omits the stepper when there are no marks", () => {
    const host = document.createElement("div");
    renderReviewBar(host, item(), changes, 1, deps({ marks: () => 0 }));
    expect(host.querySelector(".review-stepper")).toBeNull();
  });

  it("stepper shows n of m after a step", async () => {
    const host = document.createElement("div");
    renderReviewBar(host, item(), changes, 1, deps({ marks: () => 3, step: async direction => (direction === 1 ? 1 : 0) }));
    get(host, "Next change ›").click();
    await Promise.resolve(); await Promise.resolve();
    expect(host.querySelector(".review-step-pos")!.textContent).toBe("2 of 3");
    get(host, "‹").click();
    await Promise.resolve(); await Promise.resolve();
    expect(host.querySelector(".review-step-pos")!.textContent).toBe("1 of 3");
  });

  it("keeps the label when a step finds no change, and follows steps made elsewhere", async () => {
    const host = document.createElement("div");
    renderReviewBar(host, item(), changes, 1, deps({ marks: () => 2, step: async () => -1 }));
    get(host, "Next change ›").click();
    await Promise.resolve(); await Promise.resolve();
    expect(host.querySelector(".review-step-pos")!.textContent).toBe("2 changes");
    showStepPosition(host, 1, 2);
    expect(host.querySelector(".review-step-pos")!.textContent).toBe("2 of 2");
    expect(stepLabel(-1, 1)).toBe("1 change");
  });

  it("buttons and menu items call their deps", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const d = deps();
    renderReviewBar(host, item(), changes, 1, d);
    get(host, "Next change ›").click(); get(host, "‹").click();
    get(host, "Mark reviewed").click(); get(host, "Show diff").click();
    const menu = [...host.querySelectorAll<HTMLButtonElement>(".review-menu button")];
    menu.find(b => b.textContent === "Explain changes")!.click();
    menu.find(b => b.textContent === "Later")!.click();
    expect(d.step).toHaveBeenNthCalledWith(1, 1); expect(d.step).toHaveBeenNthCalledWith(2, -1);
    expect(d.mark).toHaveBeenCalledWith("reviewed"); expect(d.mark).toHaveBeenCalledWith("later");
    expect(d.showDiff).toHaveBeenCalled(); expect(d.explain).toHaveBeenCalled();
    host.remove();
  });

  it("More menu: opens on click, arrow keys move, Esc closes and returns focus", () => {
    const host = document.createElement("div");
    document.body.append(host);
    renderReviewBar(host, item(), changes, 1, deps());
    const more = get(host, "More ▾");
    const menu = host.querySelector<HTMLElement>(".review-menu")!;
    expect(menu.hidden).toBe(true);
    more.click();
    expect(menu.hidden).toBe(false);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    const items = [...menu.querySelectorAll<HTMLButtonElement>("button")];
    expect(document.activeElement).toBe(items[0]);
    menu.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    expect(document.activeElement).toBe(items[1]);
    menu.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
    menu.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
    expect(document.activeElement).toBe(items[items.length - 1]);
    const escape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    menu.dispatchEvent(escape);
    expect(escape.defaultPrevented).toBe(true);
    expect(menu.hidden).toBe(true);
    expect(more.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(more);
    host.remove();
  });

  it("More menu closes on a click outside", () => {
    const host = document.createElement("div");
    document.body.append(host);
    renderReviewBar(host, item(), changes, 1, deps());
    get(host, "More ▾").click();
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(host.querySelector<HTMLElement>(".review-menu")!.hidden).toBe(true);
    host.remove();
  });

  it("status text never goes through innerHTML", () => {
    const host = document.createElement("div");
    renderReviewBar(host, item({ path: "<img src=x onerror=alert(1)>.md" }), changes, 1, deps());
    expect(host.querySelector("img")).toBeNull();
  });

  it("empties the host when the item is null", () => {
    const host = document.createElement("div");
    renderReviewBar(host, item(), changes, 1, deps());
    renderReviewBar(host, null, null, 0, deps());
    expect(host.childElementCount).toBe(0);
    expect(host.hidden).toBe(true);
  });
});
