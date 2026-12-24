import { describe, expect, it, vi } from "vitest";
import { createMcpHandler, type HandlerDeps } from "../mcp/handler";
import { hashText } from "../hash";
import { sliceLines } from "../mcp/line-range";

const path = "/notes/a.md";

function fixture(options: { open?: boolean; text?: string; disk?: string } = {}) {
  let currentText = options.text ?? "before";
  let tab: { id: string; dirty: boolean; kind: "text" } | null =
    options.open === false ? null : { id: "tab-1", dirty: true, kind: "text" };
  const deps: HandlerDeps = {
    findOpenTab: vi.fn(() => tab),
    getText: vi.fn(() => currentText),
    applyChanges: vi.fn((_id, changes) => {
      for (const change of [...changes].sort((a, b) => b.from - a.from))
        currentText = currentText.slice(0, change.from) + change.insert + currentText.slice(change.to);
    }),
    saveTab: vi.fn(async () => {}),
    readDisk: vi.fn(async () => options.disk ?? "disk text"),
    writeDiskAtomic: vi.fn(async () => true),
    createDiskNew: vi.fn(async () => true),
    snapshot: vi.fn(async () => {}),
    diskChanged: vi.fn(async () => false),
    reloadTab: vi.fn(async () => {}),
    refreshExplorer: vi.fn(),
    searchIndex: vi.fn(async () => []),
    backlinks: vi.fn(async () => ({ links: [], incomplete: false })),
    activeSelection: vi.fn(() => null),
    notice: vi.fn(),
  };
  return {
    handler: createMcpHandler(deps),
    deps,
    setText: (text: string) => { currentText = text; },
    openTab: () => { tab = { id: "tab-2", dirty: false, kind: "text" }; },
    getText: () => currentText,
  };
}

const request = (tool: string, args: any = {}) => ({ requestId: "r1", client: "Codex", tool, args });

describe("MCP write conflicts", () => {
  it("refuses an open-tab edit when the owner types during the snapshot", async () => {
    const f = fixture({ text: "before" });
    vi.mocked(f.deps.snapshot).mockImplementationOnce(async () => { f.setText("before, typed"); });
    const result = await f.handler.handle(request("update_note", { path, edits: [{ old: "before", new: "after" }] }));
    expect(result).toMatchObject({ ok: false, code: "conflict" });
    expect(f.deps.applyChanges).not.toHaveBeenCalled();
    expect(f.deps.saveTab).not.toHaveBeenCalled();
    expect(f.getText()).toBe("before, typed");
  });

  it("refuses an edit when the disk and the tab both changed, writing nothing", async () => {
    const f = fixture({ text: "unsaved", disk: "from another app" });
    vi.mocked(f.deps.diskChanged).mockResolvedValue(true);
    const result = await f.handler.handle(request("update_note", { path, edits: [{ old: "unsaved", new: "agent" }] }));
    expect(result).toMatchObject({ ok: false, code: "conflict", error: expect.stringContaining("unsaved") });
    expect(f.deps.reloadTab).not.toHaveBeenCalled();
    expect(f.deps.applyChanges).not.toHaveBeenCalled();
    expect(f.deps.saveTab).not.toHaveBeenCalled();
  });

  function staleCleanTab() {
    const f = fixture({ text: "old line" });
    vi.mocked(f.deps.findOpenTab).mockReturnValue({ id: "tab-1", dirty: false, kind: "text" });
    vi.mocked(f.deps.diskChanged).mockResolvedValueOnce(true);
    vi.mocked(f.deps.reloadTab).mockImplementation(async () => { f.setText("old line\nfrom another app"); });
    return f;
  }

  it("reloads a clean tab first, so an edit keeps what another app wrote", async () => {
    const f = staleCleanTab();
    const result = await f.handler.handle(request("update_note", { path, edits: [{ old: "old line", new: "agent line" }] }));
    expect(result).toMatchObject({ ok: true });
    expect(f.getText()).toBe("agent line\nfrom another app");
    expect(f.deps.snapshot).toHaveBeenCalledWith(path, "old line\nfrom another app", expect.any(String));
  });

  it("refuses a whole-note edit made from the text before the reload", async () => {
    const f = staleCleanTab();
    const result = await f.handler.handle(request("update_note", { path, text: "agent", revision: hashText("old line") }));
    expect(result).toMatchObject({ ok: false, code: "stale_revision" });
    expect(f.deps.saveTab).not.toHaveBeenCalled();
  });

  it("refuses an edit when the reload did not take", async () => {
    const f = staleCleanTab();
    vi.mocked(f.deps.diskChanged).mockResolvedValue(true);
    const result = await f.handler.handle(request("update_note", { path, edits: [{ old: "old line", new: "agent" }] }));
    expect(result).toMatchObject({ ok: false, code: "conflict" });
    expect(f.deps.applyChanges).not.toHaveBeenCalled();
  });

  it("refuses an edit when another app writes the file during the snapshot", async () => {
    const f = fixture({ text: "before" });
    vi.mocked(f.deps.snapshot).mockImplementationOnce(async () => { vi.mocked(f.deps.diskChanged).mockResolvedValue(true); });
    const result = await f.handler.handle(request("update_note", { path, edits: [{ old: "before", new: "after" }] }));
    expect(result).toMatchObject({ ok: false, code: "conflict" });
    expect(f.deps.saveTab).not.toHaveBeenCalled();
  });

  it("refuses a closed-note edit when the note is opened during the snapshot", async () => {
    const f = fixture({ open: false, disk: "old" });
    vi.mocked(f.deps.snapshot).mockImplementationOnce(async () => { f.openTab(); });
    const result = await f.handler.handle(request("update_note", { path, edits: [{ old: "old", new: "new" }] }));
    expect(result).toMatchObject({ ok: false, code: "conflict" });
    expect(f.deps.writeDiskAtomic).not.toHaveBeenCalled();
  });

  it("writes a closed note only if the disk still holds the text the edit was made from", async () => {
    const f = fixture({ open: false, disk: "old" });
    vi.mocked(f.deps.writeDiskAtomic).mockResolvedValueOnce(false);
    const result = await f.handler.handle(request("update_note", { path, edits: [{ old: "old", new: "new" }] }));
    expect(f.deps.writeDiskAtomic).toHaveBeenCalledWith(path, "new", "old");
    expect(result).toMatchObject({ ok: false, code: "conflict" });
  });

  it("checks a revision passed with edits", async () => {
    const f = fixture({ text: "changed" });
    const stale = await f.handler.handle(request("update_note", {
      path, revision: hashText("old"), edits: [{ old: "changed", new: "x" }],
    }));
    expect(stale).toMatchObject({ ok: false, code: "stale_revision" });
    expect(f.deps.applyChanges).not.toHaveBeenCalled();
    const fresh = await f.handler.handle(request("update_note", {
      path, revision: hashText("changed"), edits: [{ old: "changed", new: "x" }],
    }));
    expect(fresh).toMatchObject({ ok: true, result: { revision: hashText("x") } });
  });

  it("creates through create-if-absent and returns the new revision", async () => {
    const f = fixture({ open: false });
    expect(await f.handler.handle(request("create_note", { path, text: "hello" }))).toEqual({
      ok: true, result: { path, created: true, revision: hashText("hello") },
    });
    expect(f.deps.createDiskNew).toHaveBeenCalledWith(path, "hello");
    vi.mocked(f.deps.createDiskNew).mockResolvedValueOnce(false);
    expect(await f.handler.handle(request("create_note", { path, text: "again" }))).toMatchObject({ ok: false, code: "exists" });
    expect(f.deps.refreshExplorer).toHaveBeenCalledTimes(1);
  });
});

describe("MCP error codes", () => {
  it("labels each refusal with a stable code", async () => {
    const f = fixture({ text: "x".repeat(1_000_001) });
    expect(await f.handler.handle(request("read_note", { path }))).toMatchObject({ ok: false, code: "too_large" });
    expect(await f.handler.handle(request("read_note", { path: "/notes/a.pdf" }))).toMatchObject({ ok: false, code: "extension" });
    expect(await f.handler.handle(request("update_note", { path }))).toMatchObject({ ok: false, code: "invalid_args" });
    const g = fixture({ text: "one" });
    expect(await g.handler.handle(request("update_note", { path, edits: [{ old: "absent", new: "x" }] })))
      .toMatchObject({ ok: false, code: "edit_failed" });
    vi.mocked(g.deps.snapshot).mockRejectedValueOnce(new Error("disk full"));
    expect(await g.handler.handle(request("update_note", { path, edits: [{ old: "one", new: "two" }] })))
      .toMatchObject({ ok: false, code: "snapshot_failed" });
  });

  it("refuses whole-text replacement without a revision as stale", async () => {
    const f = fixture({ text: "now" });
    expect(await f.handler.handle(request("update_note", { path, text: "new" }))).toMatchObject({ ok: false, code: "stale_revision" });
  });
});

describe("read_note line ranges", () => {
  it("returns the whole note with total_lines by default", async () => {
    const f = fixture({ text: "a\nb\nc" });
    expect(await f.handler.handle(request("read_note", { path }))).toEqual({
      ok: true,
      result: { text: "a\nb\nc", revision: hashText("a\nb\nc"), open: true, dirty: true, total_lines: 3 },
    });
  });

  it("returns a slice with the full-note revision and where to continue", async () => {
    const f = fixture({ text: "a\nb\nc\nd" });
    expect(await f.handler.handle(request("read_note", { path, from_line: 2, line_count: 2 }))).toEqual({
      ok: true,
      result: {
        text: "b\nc", revision: hashText("a\nb\nc\nd"), open: true, dirty: true,
        total_lines: 4, from_line: 2, line_count: 2, next_from_line: 4,
      },
    });
    expect(await f.handler.handle(request("read_note", { path, from_line: 4, line_count: 10 }))).toMatchObject({
      ok: true, result: { text: "d", line_count: 1, next_from_line: null },
    });
  });

  it("refuses bad ranges", async () => {
    const f = fixture({ text: "a\nb" });
    expect(await f.handler.handle(request("read_note", { path, from_line: 0 }))).toMatchObject({ ok: false, code: "invalid_args" });
    expect(await f.handler.handle(request("read_note", { path, from_line: 1, line_count: 0 }))).toMatchObject({ ok: false, code: "invalid_args" });
    expect(await f.handler.handle(request("read_note", { path, from_line: 3 }))).toMatchObject({ ok: false, code: "out_of_range" });
  });
});

describe("sliceLines", () => {
  it("keeps CRLF line ends inside the slice and counts an empty note as one line", () => {
    expect(sliceLines("a\r\nb\r\nc", 2, 1)).toEqual({ ok: true, text: "b\r", totalLines: 3, lineCount: 1, next: 3 });
    expect(sliceLines("", 1, undefined)).toEqual({ ok: true, text: "", totalLines: 1, lineCount: 1, next: null });
  });
});
