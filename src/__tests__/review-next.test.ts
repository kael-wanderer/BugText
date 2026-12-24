// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";

const toast = vi.hoisted(() => vi.fn());
vi.mock("../toast", () => ({ showToast: toast }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => { throw new Error("missing"); }) }));
import { parseAISettings } from "../ai/aisettings";
import { createReviewBars } from "../review/bars";
import type { ReviewController } from "../review/controller";
import type { OriginStatus } from "../review/session";
import type { MarkOutcome, ReviewItem } from "../review/types";
import { getState, setState } from "../store";
import type { WindowView } from "../windowview";

const item = (name: string, state: ReviewItem["state"] = "changed"): ReviewItem => ({ path: `${name}.md`, state, digest: `${name}-1`, changedAt: 1, route: "outside", reviewedAt: 1, baseline: true, hasText: false, added: 1, removed: 0 });
const wid = "main";
function show(name: string, dirty = false): void {
  setState({ folder: "/r", activeWindowId: wid, windows: [{ ...getState().windows[0], id: wid, mode: "preview", activeTabId: name, tabs: [{ id: name, path: `/r/${name}.md`, name: `${name}.md`, dirty }] }] });
}
const settled = () => new Promise(resolve => setTimeout(resolve, 0));

let items: ReviewItem[]; let origin: OriginStatus;
let marked: string[]; let opened: string[];
let view: WindowView;
function setup(over: { mark?: () => Promise<MarkOutcome>; open?: (path: string) => Promise<boolean> } = {}) {
  marked = []; opened = [];
  view = { reviewHost: document.createElement("div"), previewElement: document.createElement("div"), editor: { getText: () => "text" } } as unknown as WindowView;
  const review = {
    item: (path: string) => items.find(i => `/r/${i.path}` === path) ?? null, base: async () => null, scan: vi.fn(async () => {}),
    snapshot: () => ({ folder: "/r", tracked: 1, startedAt: 0, seq: 1, items }),
    mark: over.mark ?? (async (_: string, [path]: string[]): Promise<MarkOutcome> => { marked.push(path); await settled(); items = items.filter(i => i.path !== path); return { done: true, stale: [], items }; }),
  };
  const deps = {
    views: new Map([[wid, view]]), review: review as unknown as ReviewController, markOutline: vi.fn(), aiSettings: () => parseAISettings("{}"), clis: () => [], summarizeAction: () => undefined, runAction: vi.fn(),
    open: over.open ?? (async (path: string) => { opened.push(path); show(path.replace(".md", "")); return true; }),
    origin: () => origin, returnToWork: vi.fn(), showFiles: vi.fn(),
  };
  return { bars: createReviewBars(deps), deps, review };
}
const button = (label: string) => [...view.reviewHost.querySelectorAll("button")].find(b => b.textContent === label);

beforeEach(() => { toast.mockReset(); origin = "ready"; items = [item("new", "new"), item("a"), item("later", "later"), item("b")]; show("a"); });

it("visits Changed then New, marks each once, leaves Later alone and offers the way back", async () => {
  const { bars, deps } = setup();
  await bars.next(wid); await bars.next(wid); await bars.next(wid);
  expect(marked).toEqual(["a.md", "b.md", "new.md"]); expect(opened).toEqual(["b.md", "new.md"]);
  expect(toast).toHaveBeenCalledWith("new.md · last note to review");
  await vi.waitFor(() => expect(view.reviewHost.textContent).toContain("Review complete · 1 note stays in Later"));
  button("Return to work")!.click(); expect(deps.returnToWork).toHaveBeenCalledOnce();
  expect(items.map(i => i.path)).toEqual(["later.md"]);
});

it("marks one note when activated twice at once", async () => {
  const { bars } = setup();
  await Promise.all([bars.next(wid), bars.next(wid), bars.mark(wid, "reviewed")]);
  expect(marked).toEqual(["a.md"]); expect(opened).toEqual(["b.md"]);
});

it("opens nothing after a failed or stale mark, or for a note with unsaved changes", async () => {
  const open = vi.fn(async () => true);
  await setup({ open, mark: async () => ({ done: false }) }).bars.next(wid);
  const stale = setup({ open, mark: async () => ({ done: true, stale: ["a.md"], items }) });
  await stale.bars.next(wid);
  expect(toast).toHaveBeenCalledWith("This note changed again. Review the new changes."); expect(stale.review.scan).toHaveBeenCalled();
  show("a", true);
  await setup({ open }).bars.next(wid); expect(marked).toEqual([]);
  expect(open).not.toHaveBeenCalled();
});

it("does not pull the owner away from a tab they chose while the mark was saved", async () => {
  const { bars } = setup();
  const step = bars.next(wid); show("elsewhere"); await step;
  expect(marked).toEqual(["a.md"]); expect(opened).toEqual([]);
});

it("offers to open the next note again without marking twice", async () => {
  let works = false;
  const open = vi.fn(async (path: string) => { if (works) show(path.replace(".md", "")); return works; });
  const { bars } = setup({ open });
  await bars.next(wid);
  await vi.waitFor(() => expect(view.reviewHost.textContent).toContain("Marked as reviewed. Could not open b.md."));
  works = true; button("Retry open")!.click();
  await vi.waitFor(() => expect(getState().windows[0].activeTabId).toBe("b"));
  expect(marked).toEqual(["a.md"]); expect(open).toHaveBeenCalledTimes(2);
});

it("sends the version that was on screen, not one that arrived since", async () => {
  const mark = vi.fn(async (): Promise<MarkOutcome> => ({ done: false }));
  const { bars } = setup({ mark });
  bars.refresh(); await vi.waitFor(() => expect(button("Review & next")).toBeTruthy());
  items = items.map(i => i.path === "a.md" ? { ...i, digest: "a-2" } : i);
  await bars.next(wid);
  expect(mark).toHaveBeenCalledWith("reviewed", ["a.md"], { "a.md": "a-1" });
});

it("says so when the starting tab is gone, and Stay here closes the message", async () => {
  origin = "closed"; items = [item("a")];
  const { bars, deps } = setup();
  await bars.mark(wid, "reviewed");
  await vi.waitFor(() => expect(view.reviewHost.textContent).toContain("Review complete · The original tab is closed"));
  expect(button("Return to work")).toBeUndefined();
  button("Show Files")!.click(); expect(deps.showFiles).toHaveBeenCalledOnce();
  await vi.waitFor(() => expect(view.reviewHost.hidden).toBe(true));
});
