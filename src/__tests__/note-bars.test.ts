// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const toast = vi.hoisted(() => vi.fn());
vi.mock("../toast", () => ({ showToast: toast }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => { throw new Error("missing"); }) }));
import { parseAISettings } from "../ai/aisettings";
import { createLifecycleBars } from "../lifecycle/bars";
import { createReviewBars } from "../review/bars";
import type { ReviewController } from "../review/controller";
import type { MarkOutcome, ReviewItem } from "../review/types";
import { getState, setState } from "../store";
import type { WindowView } from "../windowview";

const PATH = "/notes/a.md";
const item: ReviewItem = { path: "a.md", state: "changed", digest: "d1", changedAt: 1, route: "outside", reviewedAt: 1, baseline: true, hasText: true, added: 1, removed: 0 };

function open(text: string, { mode = "preview" as const, dirty = false }: { mode?: "preview" | "editor"; dirty?: boolean } = {}) {
  const wid = getState().windows[0].id;
  setState({
    folder: "/notes", activeWindowId: wid,
    windows: [{ ...getState().windows[0], mode, activeTabId: "t1", tabs: [{ id: "t1", path: PATH, name: "a.md", dirty }] }],
  });
  const host = () => document.createElement("div");
  const view = { lifecycleHost: host(), reviewHost: host(), previewElement: host(), editor: { getText: () => text } } as unknown as WindowView;
  return { wid, view, views: new Map([[wid, view]]) };
}

describe("lifecycle bar", () => {
  beforeEach(() => toast.mockReset());
  const bars = (views: Map<string, WindowView>, activePath: string | null = PATH) => createLifecycleBars({
    views, activePath: () => activePath, includeSuperseded: () => false, files: () => [], editorForTab: () => { throw new Error("unused"); },
    noteWriter: () => { throw new Error("unused"); }, written: () => {}, openPath: async () => {},
  });

  it("shows over a superseded note in Reading view and goes away in the editor", async () => {
    const { wid, view, views } = open("---\nstatus: superseded\n---\nBody");
    const lifecycle = bars(views);
    await lifecycle.update(wid);
    expect(view.lifecycleHost.hidden).toBe(false);
    expect(view.lifecycleHost.textContent).toMatch(/superseded/i);
    setState({ windows: [{ ...getState().windows[0], mode: "editor" }] });
    await lifecycle.update(wid);
    expect(view.lifecycleHost.hidden).toBe(true);
  });

  it("drops a slower update once the view changed", async () => {
    const { wid, view, views } = open("---\nstatus: superseded\n---\nBody");
    const lifecycle = bars(views);
    const slow = lifecycle.update(wid);
    setState({ windows: [{ ...getState().windows[0], mode: "editor" }] });
    await lifecycle.update(wid);
    await slow;
    expect(view.lifecycleHost.hidden).toBe(true);
    expect(view.lifecycleHost.childElementCount).toBe(0);
  });

  it("asks for a Markdown note before marking one superseded", async () => {
    await bars(new Map(), "/notes/a.pdf").markActive();
    expect(toast).toHaveBeenCalledWith("Open a Markdown note first.");
  });
});

describe("review bar", () => {
  beforeEach(() => toast.mockReset());
  function setup(views: Map<string, WindowView>, stale: string[] = []) {
    let items: ReviewItem[] = [item];
    const review = {
      item: () => items[0] ?? null, base: vi.fn(async () => "one\n"), mark: vi.fn(async (): Promise<MarkOutcome> => ({ done: true, stale, items })), scan: vi.fn(async () => {}),
      snapshot: () => ({ folder: "/notes", tracked: 1, startedAt: 0, seq: 1, items }),
    };
    const markOutline = vi.fn();
    const bars = createReviewBars({
      views, review: review as unknown as ReviewController, markOutline, aiSettings: () => parseAISettings("{}"), clis: () => [],
      summarizeAction: () => undefined, runAction: vi.fn(), open: vi.fn(async () => true), origin: () => "none", returnToWork: vi.fn(), showFiles: vi.fn(),
    });
    return { bars, review, markOutline, empty: () => { items = []; } };
  }

  it("shows for a queued note, redraws only when something changed, and clears when the queue empties", async () => {
    const { wid, view, views } = open("one\ntwo\n");
    const { bars, review, empty } = setup(views);
    bars.refresh();
    await vi.waitFor(() => expect(view.reviewHost.childElementCount).toBeGreaterThan(0));
    bars.refresh();
    expect(review.base).toHaveBeenCalledTimes(1);
    bars.previewRendered(wid);
    await vi.waitFor(() => expect(review.base).toHaveBeenCalledTimes(2));
    empty();
    bars.refreshIfNeeded();
    expect(view.reviewHost.hidden).toBe(true);
    expect(view.reviewHost.childElementCount).toBe(0);
  });

  it("does not mark a note reviewed while it has unsaved changes", async () => {
    const { wid, views } = open("one\ntwo\n", { dirty: true });
    const { bars, review } = setup(views);
    await bars.mark(wid, "reviewed");
    expect(toast).toHaveBeenCalledWith("Save your changes first");
    expect(review.mark).not.toHaveBeenCalled();
  });

  it("scans again when the note changed since it was shown", async () => {
    const { wid, views } = open("one\ntwo\n");
    const { bars, review } = setup(views, ["a.md"]);
    await bars.mark(wid, "reviewed");
    expect(review.mark).toHaveBeenCalledWith("reviewed", ["a.md"], {});
    expect(review.scan).toHaveBeenCalledOnce();
  });

  it("has no change to step to outside Reading view", async () => {
    const { wid, views } = open("one\n");
    expect(await setup(views).bars.step(wid, 1)).toBe(-1);
    expect(await setup(new Map()).bars.step("gone", 1)).toBe(-1);
  });
});
