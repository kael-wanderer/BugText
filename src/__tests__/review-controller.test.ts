import { describe, expect, it, vi } from "vitest";
import { createReviewController, type ReviewDeps } from "../review/controller";
import type { ReviewItem, ReviewSnapshot } from "../review/types";

const item = (path: string, digest = `d-${path}`): ReviewItem => ({
  path, state: "changed", digest, changedAt: 1, route: "outside", reviewedAt: 0, baseline: false, hasText: true, added: 1, removed: 0,
});
let seq = 0;
const snap = (folder: string, items: ReviewItem[] = []): ReviewSnapshot => ({ folder, seq: ++seq, tracked: items.length, startedAt: 0, items });

function setup(over: Partial<ReviewDeps> = {}) {
  let folder: string | null = "/r";
  let listed: string | null = "/r";
  const onChange = vi.fn();
  const invoke = vi.fn(async (command: string, args: Record<string, unknown>): Promise<unknown> => {
    if (command === "review_scan") return snap(args.folder as string, [item("a.md")]);
    if (command === "review_mark") return { snapshot: snap(args.folder as string), stale: [] };
    return null;
  });
  const deps: ReviewDeps = {
    invoke: invoke as ReviewDeps["invoke"],
    folder: () => folder, listing: () => ({ folder: listed, files: ["a.md", "b.pdf", "private/p.md"], complete: true }),
    exclude: () => ["private/**"], enabled: () => true,
    onChange, ...over,
  };
  return { controller: createReviewController(deps), invoke, onChange, setFolder: (f: string | null) => { folder = f; }, setListed: (f: string | null) => { listed = f; } };
}

describe("review controller", () => {
  it("does not call Rust without a folder or with tracking off", async () => {
    const a = setup(); a.setFolder(null);
    await a.controller.scan();
    expect(a.invoke).not.toHaveBeenCalled();
    expect(a.onChange).toHaveBeenLastCalledWith(null, null);
    const b = setup({ enabled: () => false });
    await b.controller.scan();
    expect(b.invoke).not.toHaveBeenCalled();
    expect(b.onChange).toHaveBeenLastCalledWith(null, null);
  });

  it("folds calls made during a scan into one follow-up scan", async () => {
    const a = setup();
    const first = a.controller.scan();
    void a.controller.scan(); void a.controller.scan(); void a.controller.scan();
    await first;
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(a.invoke.mock.calls.filter(c => c[0] === "review_scan")).toHaveLength(2);
    expect(a.invoke.mock.calls[0][1]).toEqual({ folder: "/r", files: ["a.md"], excluded: ["private/p.md"] });
  });

  it("drops a result that arrives after the folder changed", async () => {
    let release!: (s: ReviewSnapshot) => void;
    const a = setup({ invoke: (() => new Promise(resolve => { release = resolve as (s: ReviewSnapshot) => void; })) as ReviewDeps["invoke"] });
    const pending = a.controller.scan();
    a.setFolder("/other");
    release(snap("/r", [item("a.md")]));
    await pending;
    expect(a.onChange).not.toHaveBeenCalledWith(expect.objectContaining({ folder: "/r" }), null);
    expect(a.controller.snapshot()).toBeNull();
  });

  it("sends the cached digest when marking reviewed and returns stale paths", async () => {
    const a = setup();
    await a.controller.scan();
    a.invoke.mockImplementationOnce(async () => ({ snapshot: snap("/r", [item("a.md")]), stale: ["a.md"] }));
    const outcome = await a.controller.mark("reviewed", ["a.md"]);
    expect(outcome).toMatchObject({ done: true, stale: ["a.md"], items: [{ path: "a.md" }] });
    expect(a.invoke).toHaveBeenLastCalledWith("review_mark", { folder: "/r", action: "reviewed", items: [{ path: "a.md", digest: "d-a.md" }] });
  });

  it("tells a mark that did nothing from one that worked", async () => {
    const a = setup();
    await a.controller.scan();
    a.invoke.mockImplementationOnce(async () => ({ snapshot: snap("/r", []), stale: [] }));
    expect(await a.controller.mark("reviewed", ["a.md"], { "a.md": "older" })).toEqual({ done: true, stale: [], items: [] });
    expect(a.invoke).toHaveBeenLastCalledWith("review_mark", { folder: "/r", action: "reviewed", items: [{ path: "a.md", digest: "older" }] });
    a.invoke.mockImplementationOnce(async () => { a.setFolder("/other"); return { snapshot: snap("/r", []), stale: [] }; });
    expect(await a.controller.mark("reviewed", ["a.md"])).toEqual({ done: false });
    a.setFolder("/r");
    a.invoke.mockImplementationOnce(async () => { throw new Error("no"); });
    expect(await a.controller.mark("reviewed", ["a.md"])).toEqual({ done: false });
  });

  it("reports a generic error and an empty cache when a command fails", async () => {
    const a = setup();
    await a.controller.scan();
    a.invoke.mockImplementationOnce(async () => { throw new Error("/secret/path: EACCES"); });
    await a.controller.scan();
    expect(a.onChange).toHaveBeenLastCalledWith(null, "Review data could not be read");
    expect(a.controller.snapshot()).toBeNull();
  });

  it("accept ignores a snapshot for another folder", () => {
    const a = setup();
    a.controller.accept(snap("/other", [item("x.md")]));
    expect(a.controller.snapshot()).toBeNull();
    expect(a.onChange).not.toHaveBeenCalled();
    a.controller.accept(snap("/r", [item("x.md")]));
    expect(a.controller.snapshot()?.items[0].path).toBe("x.md");
  });

  it("item() finds a queued note by absolute path", async () => {
    const a = setup();
    await a.controller.scan();
    expect(a.controller.item("/r/a.md")?.path).toBe("a.md");
    expect(a.controller.item("/r/b.md")).toBeNull();
    expect(a.controller.item("/elsewhere/a.md")).toBeNull();
  });

  it("expect sends folder-relative paths and never throws", async () => {
    const a = setup();
    await a.controller.expect(["/r/x/n.md", "y.md", "/elsewhere/z.md"], "mcp");
    expect(a.invoke).toHaveBeenLastCalledWith("review_expect", { folder: "/r", paths: ["x/n.md", "y.md"], route: "mcp" });
    a.invoke.mockImplementationOnce(async () => { throw new Error("x"); });
    await expect(a.controller.expect(["y.md"], "cli")).resolves.toBeUndefined();
  });

  it("skips the scan while the file list belongs to another folder", async () => {
    const a = setup();
    a.setListed("/old");
    await a.controller.scan();
    expect(a.invoke).not.toHaveBeenCalled();
    expect(a.onChange).not.toHaveBeenCalled();
  });

  it("open loads the folder's index without scanning, and never throws", async () => {
    const a = setup();
    await a.controller.open();
    expect(a.invoke).toHaveBeenCalledWith("review_open", { folder: "/r" });
    a.invoke.mockImplementationOnce(async () => { throw new Error("x"); });
    await expect(a.controller.open()).resolves.toBeUndefined();
    const off = setup({ enabled: () => false });
    await off.controller.open();
    expect(off.invoke).not.toHaveBeenCalled();
  });
});

describe("review controller ordering and hints", () => {
  it("ignores a snapshot older than the one it shows", () => {
    const { controller, onChange } = setup();
    const older = snap("/r", [item("old.md")]);
    const newer = snap("/r", [item("new.md")]);
    controller.accept(newer);
    controller.accept(older);
    expect(controller.snapshot()).toBe(newer);
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("takes back the hint when the write did not happen", async () => {
    const { controller, invoke } = setup();
    const commands = () => invoke.mock.calls.map(c => c[0]);
    expect(await controller.routed("/r/a.md", "mcp", async () => true)).toBe(true);
    expect(commands()).toEqual(["review_expect"]);
    expect(await controller.routed("/r/a.md", "mcp", async () => false)).toBe(false);
    expect(commands()).toEqual(["review_expect", "review_expect", "review_unexpect"]);
    await expect(controller.routed("/r/a.md", "mcp", async () => { throw new Error("disk"); })).rejects.toThrow("disk");
    expect(invoke.mock.calls[invoke.mock.calls.length - 1]).toEqual(["review_unexpect", { folder: "/r", paths: ["a.md"] }]);
  });
});
