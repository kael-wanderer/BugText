import { describe, expect, it, vi } from "vitest";
import { nextQueued, queueOrder } from "../review/order";
import { createReviewSession, placeIn, type ReviewOrigin } from "../review/session";
import type { ReviewItem } from "../review/types";

const item = (path: string, state: ReviewItem["state"] = "changed"): ReviewItem => ({ path, state, digest: path, changedAt: 0, route: "outside", reviewedAt: 0, baseline: false, hasText: true, added: 1, removed: 0 });

function setup() {
  let folder: string | null = "/r"; let front = "plan";
  const open = new Set(["plan"]);
  const restore = vi.fn(async (_: ReviewOrigin) => {});
  const session = createReviewSession({
    folder: () => folder, isOpen: id => open.has(id), changed: vi.fn(), restore,
    capture: () => ({ tabId: front, mode: "split", panel: "search", sidebar: true, place: null }),
  });
  const show = (id: string, path: string) => { open.add(id); front = id; session.activated(id, path); };
  const jump = (id: string) => session.jump(`/r/${id}.md`, async () => show(id, `/r/${id}.md`));
  return { session, restore, open, show, jump, setFolder: (next: string | null) => { folder = next; } };
}

describe("review detour", () => {
  it("keeps the first starting place over several jumps, and ends once back", async () => {
    const a = setup();
    expect(a.session.status()).toBe("none");
    await a.jump("one"); await a.jump("two"); await a.jump("three");
    a.show("one", "/r/one.md");
    expect(a.session.status()).toBe("ready");
    expect(await a.session.back()).toBe(true);
    expect(a.restore).toHaveBeenCalledWith(expect.objectContaining({ tabId: "plan", mode: "split", panel: "search" }));
    expect(a.session.status()).toBe("none");
  });

  it("ends when the owner opens something else or changes folder", async () => {
    const a = setup();
    await a.jump("one"); a.show("other", "/r/other.md"); expect(a.session.status()).toBe("none");
    await a.jump("two"); a.setFolder("/s"); expect(a.session.status()).toBe("none");
    a.setFolder("/r"); expect(a.session.status()).toBe("none");
  });

  it("survives closing a reviewed note, and says when the starting tab is gone", async () => {
    const a = setup();
    await a.jump("one");
    a.session.neighbour("other"); a.show("other", "/r/other.md"); expect(a.session.status()).toBe("ready");
    a.open.delete("plan");
    expect(a.session.status()).toBe("closed");
    expect(await a.session.back()).toBe(false); expect(a.restore).not.toHaveBeenCalled();
  });
});

it("finds the place again: exactly in unchanged text, by its words after an edit", () => {
  const place = { text: "one\ntwo\nthree\nfour", from: 4, to: 7, topLine: 3 };
  expect(placeIn(place, place.text, 0)).toEqual({ from: 4, to: 7, topLine: 3 });
  expect(placeIn(place, "zero\nhalf\none\ntwo\nthree\nfour", 17)).toEqual({ from: 17, to: 17, topLine: 5 });
  expect(placeIn(place, "short", 99)).toEqual({ from: 5, to: 5, topLine: 1 });
});

describe("queue order", () => {
  const before = [item("n1", "new"), item("c1"), item("l1", "later"), item("c2")];
  it("is Changed then New, without Later", () => { expect(queueOrder(before).map(i => i.path)).toEqual(["c1", "c2", "n1"]); });
  it("moves on from the current note, wraps once, skips what left and never offers the same note", () => {
    const without = (...gone: string[]) => before.filter(i => !gone.includes(i.path));
    expect(nextQueued(before, "c1", without("c1"))).toBe("c2");
    expect(nextQueued(before, "c1", without("c1", "c2"))).toBe("n1");
    expect(nextQueued(before, "n1", without("n1"))).toBe("c1");
    expect(nextQueued(before, "c2", [item("c2"), item("l1", "later")])).toBeNull();
    expect(nextQueued(before, "l1", without("l1"))).toBe("c1");
    expect(nextQueued(before, "c1", [item("arrived")])).toBe("arrived");
  });
});
