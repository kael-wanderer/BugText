import { describe, expect, it, vi } from "vitest";
import { openThenMove } from "../open-at";

describe("openThenMove", () => {
  it("moves only after the saved reading position has been restored", async () => {
    const order: string[] = [];
    const view = { restoreReadingPosition: vi.fn(async () => { order.push("restore"); }) };
    await openThenMove(async () => { order.push("open"); }, () => ({ tabId: "t1", view }), () => order.push("move"));
    expect(order).toEqual(["open", "restore", "move"]);
  });

  it("does not move when the user switched tabs during the restore", async () => {
    let tabId = "t1";
    const view = { restoreReadingPosition: vi.fn(async () => { tabId = "t2"; }) };
    const move = vi.fn();
    await openThenMove(async () => {}, () => ({ tabId, view }), move);
    expect(move).not.toHaveBeenCalled();
  });

  it("does not move when no tab is active after opening", async () => {
    const view = { restoreReadingPosition: vi.fn(async () => {}) };
    const move = vi.fn();
    await openThenMove(async () => {}, () => ({ tabId: undefined, view }), move);
    expect(move).not.toHaveBeenCalled();
  });

  it("does not move when opening fails", async () => {
    const view = { restoreReadingPosition: vi.fn(async () => {}) };
    const move = vi.fn();
    await expect(openThenMove(async () => { throw new Error("unreadable"); }, () => ({ tabId: "t1", view }), move)).rejects.toThrow();
    expect(view.restoreReadingPosition).not.toHaveBeenCalled();
    expect(move).not.toHaveBeenCalled();
  });
});
