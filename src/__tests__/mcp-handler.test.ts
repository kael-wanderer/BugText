import { describe, expect, it, vi } from "vitest";
import { createMcpHandler, type HandlerDeps } from "../mcp/handler";
import { hashText } from "../hash";
import { paneForTab } from "../mcp/pane-for-tab";

const path = "/notes/a.md";

function fixture(options: {
  open?: boolean;
  dirty?: boolean;
  text?: string;
  disk?: string;
  diskChanged?: boolean;
} = {}) {
  let currentText = options.text ?? "before";
  const tab = options.open === false ? null : { id: "tab-1", dirty: options.dirty ?? true, kind: "text" as const };
  const calls: string[] = [];
  const notice = vi.fn((_client, _path, _undo, _stillAgentResult) => {});
  const deps: HandlerDeps = {
    findOpenTab: vi.fn(() => tab),
    getText: vi.fn(() => currentText),
    applyChanges: vi.fn((_id, changes) => {
      calls.push("apply");
      for (const change of [...changes].sort((a, b) => b.from - a.from))
        currentText = currentText.slice(0, change.from) + change.insert + currentText.slice(change.to);
    }),
    saveTab: vi.fn(async () => { calls.push("save"); }),
    readDisk: vi.fn(async () => options.disk ?? "disk text"),
    writeDiskAtomic: vi.fn(async (_path, text) => { calls.push("write"); currentText = text; return true; }),
    createDiskNew: vi.fn(async () => true),
    snapshot: vi.fn(async (_path, _text, label) => { calls.push(`snapshot:${label}`); }),
    diskChanged: vi.fn(async () => options.diskChanged ?? false),
    refreshExplorer: vi.fn(),
    searchIndex: vi.fn(async () => [
      { path, snippet: "hit", score: 4 },
      { path: "/notes/b.md", snippet: "other", score: 2 },
    ]),
    activeSelection: vi.fn(() => null),
    notice,
  };
  return { handler: createMcpHandler(deps), deps, calls, notice, getText: () => currentText };
}

const request = (tool: string, args: any = {}, client = "Claude Code") => ({
  requestId: "r1", client, tool, args,
});

describe("MCP webview handler", () => {
  it("reads live text from an open tab and disk text otherwise", async () => {
    const open = fixture({ text: "unsaved", dirty: true });
    await expect(open.handler.handle(request("read_note", { path }))).resolves.toEqual({
      ok: true,
      result: { text: "unsaved", revision: hashText("unsaved"), open: true, dirty: true, total_lines: 1 },
    });
    const closed = fixture({ open: false, disk: "on disk" });
    await expect(closed.handler.handle(request("read_note", { path }))).resolves.toEqual({
      ok: true,
      result: { text: "on disk", revision: hashText("on disk"), open: false, dirty: false, total_lines: 1 },
    });
  });

  it("uses the owner-reported tab path to find and snapshot an open symlinked tab", async () => {
    const f = fixture({ text: "before" });
    const reportedPath = "/Users/me/Notes/a.md";
    await f.handler.handle(request("update_note", {
      path: "/private/var/mobile/Notes/a.md",
      tabPath: reportedPath,
      edits: [{ old: "before", new: "after" }],
    }));
    expect(f.deps.findOpenTab).toHaveBeenCalledWith(reportedPath);
    expect(f.deps.diskChanged).toHaveBeenCalledWith(reportedPath);
    expect(f.deps.snapshot).toHaveBeenCalledWith(reportedPath, "before", "Before Claude Code edit");
  });

  it("never writes under a tab that has just moved to another window", async () => {
    const f = fixture({ open: false, disk: "before" });
    const edit = { path, edits: [{ old: "before", new: "after" }] };
    await expect(f.handler.handle(request("update_note", { ...edit, tabPath: path }))).resolves.toMatchObject({ ok: false, code: "conflict" });
    expect(f.deps.writeDiskAtomic).not.toHaveBeenCalled();
    await expect(f.handler.handle(request("update_note", edit))).resolves.toMatchObject({ ok: true });
  });

  it("snapshots and applies one open-tab edit, saves, then shows Undo", async () => {
    const f = fixture({ text: "before" });
    const result = await f.handler.handle(request("update_note", { path, edits: [{ old: "before", new: "after" }] }));
    expect(f.deps.snapshot).toHaveBeenCalledWith(path, "before", "Before Claude Code edit");
    expect(f.deps.applyChanges).toHaveBeenCalledTimes(1);
    expect(f.deps.saveTab).toHaveBeenCalledTimes(1);
    expect(f.notice).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ ok: true, result: { revision: hashText("after"), saved: true, snapshot: true } });
  });

  it("refuses a whole-note replacement with a stale revision before snapshotting", async () => {
    const f = fixture({ text: "changed" });
    expect(await f.handler.handle(request("update_note", { path, text: "replace", revision: hashText("old") }))).toEqual({
      ok: false, error: "The note changed since you read it. Read it again.", code: "stale_revision",
    });
    expect(f.deps.snapshot).not.toHaveBeenCalled();
    expect(f.deps.applyChanges).not.toHaveBeenCalled();
  });

  it("requires exactly one of edits or text", async () => {
    const f = fixture();
    for (const args of [{ path }, { path, text: "x", edits: [] }])
      expect(await f.handler.handle(request("update_note", args))).toEqual({ ok: false, error: "Pass either edits or text.", code: "invalid_args" });
  });

  it("throttles snapshots for a clean tab", async () => {
    const f = fixture({ text: "one", dirty: false });
    await f.handler.handle(request("update_note", { path, edits: [{ old: "one", new: "two" }] }));
    await f.handler.handle(request("update_note", { path, edits: [{ old: "two", new: "three" }] }));
    expect(f.deps.snapshot).toHaveBeenCalledTimes(1);
    expect(await f.handler.handle(request("update_note", { path, edits: [{ old: "three", new: "four" }] }))).toMatchObject({
      ok: true, result: { snapshot: false },
    });
  });

  it("snapshots disk changes before the open-tab snapshot and save", async () => {
    const f = fixture({ text: "tab text", dirty: true, disk: "disk version", diskChanged: true });
    await f.handler.handle(request("update_note", { path, edits: [{ old: "tab", new: "live" }] }));
    expect(f.calls).toEqual([
      "snapshot:Before Claude Code edit (disk version)",
      "snapshot:Before Claude Code edit",
      "apply",
      "save",
    ]);
  });

  it("queues updates to the same path in order", async () => {
    const f = fixture({ text: "first" });
    const first = f.handler.handle(request("update_note", { path, edits: [{ old: "first", new: "second" }] }));
    const second = f.handler.handle(request("update_note", { path, edits: [{ old: "second", new: "third" }] }));
    await expect(first).resolves.toMatchObject({ ok: true });
    await expect(second).resolves.toMatchObject({ ok: true });
    expect(f.getText()).toBe("third");
    expect(f.deps.saveTab).toHaveBeenCalledTimes(2);
  });

  it("undoes merged edits back to the first text across the latest document length", async () => {
    const f = fixture({ text: "before" });
    await f.handler.handle(request("update_note", { path, edits: [{ old: "before", new: "one" }] }));
    await f.handler.handle(request("update_note", { path, edits: [{ old: "one", new: "a much longer latest result" }] }));
    const undo = vi.mocked(f.notice).mock.calls[0][2];
    await undo();
    expect(f.getText()).toBe("before");
  });

  it("snapshots and atomically writes a closed note without showing a notice", async () => {
    const f = fixture({ open: false, disk: "old" });
    await f.handler.handle(request("update_note", { path, edits: [{ old: "old", new: "new" }] }));
    expect(f.deps.snapshot).toHaveBeenCalledWith(path, "old", "Before Claude Code edit");
    expect(f.deps.writeDiskAtomic).toHaveBeenCalledWith(path, "new", "old");
    expect(f.notice).not.toHaveBeenCalled();
  });

  it("refuses existing creates and refreshes after creating a nested note", async () => {
    const f = fixture({ open: false });
    vi.mocked(f.deps.createDiskNew).mockResolvedValueOnce(false);
    expect(await f.handler.handle(request("create_note", { path, text: "x" }))).toEqual({ ok: false, error: "Already exists — use update_note.", code: "exists" });
    expect(await f.handler.handle(request("create_note", { path, text: "new" }))).toMatchObject({ ok: true });
    expect(f.deps.createDiskNew).toHaveBeenCalledWith(path, "new");
    expect(f.deps.refreshExplorer).toHaveBeenCalledTimes(1);
  });

  it("rejects text over 1 MB", async () => {
    const f = fixture({ text: "x".repeat(1_000_001) });
    expect(await f.handler.handle(request("read_note", { path }))).toEqual({ ok: false, error: "The note is larger than 1 MB.", code: "too_large" });
  });

  it("returns an empty selection for no tab, supports untitled text, and rejects other documents", async () => {
    const empty = fixture();
    expect(await empty.handler.handle(request("get_selection"))).toEqual({ ok: true, result: { path: null, selections: [], revision: null } });
    const untitled = fixture();
    vi.mocked(untitled.deps.activeSelection).mockReturnValue({ path: null, kind: "text", text: "draft", selections: [{ text: "draft", fromLine: 1, toLine: 1 }] });
    expect(await untitled.handler.handle(request("get_selection"))).toEqual({ ok: true, result: { path: null, selections: [{ text: "draft", fromLine: 1, toLine: 1 }], revision: hashText("draft") } });
    const other = fixture();
    vi.mocked(other.deps.activeSelection).mockReturnValue({ path, kind: "other", text: "", selections: [] });
    expect(await other.handler.handle(request("get_selection"))).toEqual({ ok: false, error: "Only .md, .markdown and .txt notes are supported.", code: "extension" });
  });

  it("searches with default and clamped limits", async () => {
    const f = fixture();
    expect(await f.handler.handle(request("search", { query: "q" }))).toMatchObject({ ok: true, result: [{ path }, { path: "/notes/b.md" }] });
    expect(f.deps.searchIndex).toHaveBeenLastCalledWith("q", 8, undefined);
    await f.handler.handle(request("search", { query: "q", limit: 99 }));
    expect(f.deps.searchIndex).toHaveBeenLastCalledWith("q", 20, undefined);
  });

  it("passes the requested folder to the search so results stay inside it", async () => {
    const f = fixture();
    await f.handler.handle(request("search", { query: "q", folder: "/notes/sub" }));
    expect(f.deps.searchIndex).toHaveBeenLastCalledWith("q", 8, "/notes/sub");
  });

  it("refuses a closed-note update when the recovery copy cannot be saved", async () => {
    const f = fixture({ open: false, disk: "old" });
    vi.mocked(f.deps.snapshot).mockRejectedValueOnce(new Error("disk full"));
    expect(await f.handler.handle(request("update_note", { path, edits: [{ old: "old", new: "new" }] }))).toEqual({
      ok: false,
      error: "Could not save a recovery copy, so the note was not changed. Try again.",
      code: "snapshot_failed",
    });
    expect(f.deps.writeDiskAtomic).not.toHaveBeenCalled();
  });

  it("refuses an open-tab update when the recovery copy cannot be saved", async () => {
    const f = fixture({ text: "before" });
    vi.mocked(f.deps.snapshot).mockRejectedValueOnce(new Error("disk full"));
    expect(await f.handler.handle(request("update_note", { path, edits: [{ old: "before", new: "after" }] }))).toMatchObject({ ok: false });
    expect(f.deps.applyChanges).not.toHaveBeenCalled();
    expect(f.deps.saveTab).not.toHaveBeenCalled();
    expect(f.notice).not.toHaveBeenCalled();
  });

  it("snapshots again on retry after a failed recovery copy", async () => {
    const f = fixture({ open: false, disk: "old" });
    vi.mocked(f.deps.snapshot).mockRejectedValueOnce(new Error("disk full"));
    await f.handler.handle(request("update_note", { path, edits: [{ old: "old", new: "new" }] }));
    expect(await f.handler.handle(request("update_note", { path, edits: [{ old: "old", new: "new" }] }))).toMatchObject({
      ok: true, result: { snapshot: true },
    });
    expect(f.deps.snapshot).toHaveBeenCalledTimes(2);
  });

  it("passes the full note path to the notice so same-named notes stay apart", async () => {
    const f = fixture({ text: "before" });
    await f.handler.handle(request("update_note", { path, edits: [{ old: "before", new: "after" }] }));
    expect(vi.mocked(f.notice).mock.calls[0][1]).toBe(path);
  });

  it("refuses to report a saved update when the owning pane is missing", async () => {
    const f = fixture();
    const pane = paneForTab([], "tab-1");
    vi.mocked(f.deps.getText).mockImplementation(() => {
      if (pane === null) throw new Error("The note is no longer open.");
      return f.getText();
    });
    expect(await f.handler.handle(request("update_note", { path, edits: [{ old: "before", new: "after" }] }))).toEqual({
      ok: false,
      error: "The note is no longer open.",
      code: "failed",
    });
    expect(f.deps.saveTab).not.toHaveBeenCalled();
    expect(f.deps.writeDiskAtomic).not.toHaveBeenCalled();
  });
});
