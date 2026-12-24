import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMcpHandler, type HandlerDeps } from "../mcp/handler";
import { hashText } from "../hash";

const path = "/notes/a.md";
const NOTE = "---\nstatus: draft # keep me\ntags: [one, two]\n---\n# Title\n";

function fixture({ open = false, dirty = false, text = NOTE }: { open?: boolean; dirty?: boolean; text?: string } = {}) {
  let current = text;
  const deps: HandlerDeps = {
    findOpenTab: vi.fn(() => open ? { id: "tab-1", dirty, kind: "text" as const } : null),
    getText: vi.fn(() => current),
    applyChanges: vi.fn((_id, changes) => {
      for (const c of [...changes].sort((a, b) => b.from - a.from)) current = current.slice(0, c.from) + c.insert + current.slice(c.to);
    }),
    saveTab: vi.fn(async () => {}),
    readDisk: vi.fn(async () => current),
    writeDiskAtomic: vi.fn(async (_path, next) => { current = next; return true; }),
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
  const call = (tool: string, args: object) => createMcpHandler(deps).handle({ requestId: "r", client: "Codex", tool, args: { path, ...args } });
  return { deps, call, text: () => current };
}

describe("read_properties", () => {
  it("returns the properties with the revision of the whole note", async () => {
    expect(await fixture().call("read_properties", {})).toEqual({ ok: true, result: {
      properties: { status: "draft", tags: ["one", "two"] }, revision: hashText(NOTE), open: false, dirty: false,
    } });
  });

  it("reads unsaved text from an open tab", async () => {
    const f = fixture({ open: true, dirty: true });
    expect(await f.call("read_properties", {})).toMatchObject({ ok: true, result: { open: true, dirty: true } });
    expect(f.deps.readDisk).not.toHaveBeenCalled();
  });

  it("returns an empty object for a note without properties", async () => {
    expect(await fixture({ text: "# Title" }).call("read_properties", {})).toMatchObject({ result: { properties: {} } });
  });

  it("names the line when the properties are not valid YAML", async () => {
    expect(await fixture({ text: "---\nok: 1\nbad: [\n---\n" }).call("read_properties", {})).toMatchObject({
      ok: true, result: { properties: null, problem: expect.stringMatching(/line \d/) },
    });
  });

  it("refuses text files, which have no properties", async () => {
    expect(await fixture().call("read_properties", { path: "/notes/a.txt" })).toMatchObject({ ok: false, code: "extension" });
  });
});

describe("update_properties", () => {
  it("changes only the named properties and keeps comments and body", async () => {
    const f = fixture();
    const reply = await f.call("update_properties", { set: { status: "current", due: "2026-12-31" }, remove: ["tags"] });
    expect(f.text()).toBe("---\nstatus: current # keep me\ndue: 2026-12-31\n---\n# Title\n");
    expect(reply).toEqual({ ok: true, result: { revision: hashText(f.text()), saved: true, snapshot: true } });
    expect(f.deps.snapshot).toHaveBeenCalledWith(path, NOTE, "Before Codex edit");
  });

  it("starts a properties block in a note without one", async () => {
    const f = fixture({ text: "# Title\n" });
    await f.call("update_properties", { set: { status: "draft" } });
    expect(f.text()).toBe("---\nstatus: draft\n---\n# Title\n");
  });

  it("edits an open note through its tab, with a notice", async () => {
    const f = fixture({ open: true });
    expect(await f.call("update_properties", { set: { status: "current" } })).toMatchObject({ ok: true });
    expect(f.deps.applyChanges).toHaveBeenCalledOnce();
    expect(f.deps.saveTab).toHaveBeenCalledOnce();
    expect(f.deps.notice).toHaveBeenCalledOnce();
    expect(f.deps.writeDiskAtomic).not.toHaveBeenCalled();
  });

  it("refuses when the note changed since the given revision", async () => {
    const f = fixture();
    expect(await f.call("update_properties", { set: { status: "x" }, revision: "old" })).toMatchObject({ ok: false, code: "stale_revision" });
    expect(f.text()).toBe(NOTE);
  });

  it("ignores a property to remove that is not there, and writes nothing when nothing changes", async () => {
    const f = fixture();
    expect(await f.call("update_properties", { set: { status: "draft" }, remove: ["gone"] })).toEqual({
      ok: true, result: { revision: hashText(NOTE), saved: true, snapshot: false },
    });
    expect(f.deps.writeDiskAtomic).not.toHaveBeenCalled();
    expect(f.deps.snapshot).not.toHaveBeenCalled();
  });

  it.each([
    ["nothing to do", {}],
    ["empty set and remove", { set: {}, remove: [] }],
    ["set that is not an object", { set: ["a"] }],
    ["remove that is not a list of names", { remove: [1] }],
    ["a nested value", { set: { a: { b: 1 } } }],
    ["a name with a line break", { set: { "a\nb": 1 } }],
    ["the same name in both", { set: { status: "x" }, remove: ["status"] }],
    ["more than 100 names", { remove: Array.from({ length: 101 }, (_, i) => `k${i}`) }],
  ])("refuses %s", async (_name, args) => {
    const f = fixture();
    expect(await f.call("update_properties", args)).toMatchObject({ ok: false, code: "invalid_args" });
    expect(f.text()).toBe(NOTE);
  });

  it.each([
    ["properties that are not valid YAML", "---\nbad: [\n---\n"],
    ["an unfinished properties block", "---\nstatus: draft\n"],
  ])("changes nothing over %s", async (_name, text) => {
    const f = fixture({ text });
    expect(await f.call("update_properties", { set: { status: "x" } })).toMatchObject({ ok: false, code: "edit_failed" });
    expect(f.text()).toBe(text);
  });

  it("changes nothing when one of several changes cannot be made", async () => {
    const text = "---\nstatus: draft\nold: 1 # why\n---\n";
    const f = fixture({ text });
    expect(await f.call("update_properties", { set: { status: "x" }, remove: ["old"] })).toMatchObject({ ok: false, code: "edit_failed", error: expect.stringContaining("old") });
    expect(f.text()).toBe(text);
  });
});

describe("get_backlinks", () => {
  const link = (n: number) => ({ path: `/notes/${n}.md`, line: 1, text: "a", context: "[a](a.md)" });
  let f: ReturnType<typeof fixture>;
  beforeEach(() => { f = fixture(); });

  it("lists up to the limit and says how many there are", async () => {
    vi.mocked(f.deps.backlinks).mockResolvedValue({ links: [link(1), link(2), link(3)], incomplete: false });
    expect(await f.call("get_backlinks", { relative: "a.md", limit: 2 })).toEqual({ ok: true, result: {
      path, backlinks: [link(1), link(2)], total: 3, truncated: true, incomplete: false,
    } });
    expect(f.deps.backlinks).toHaveBeenCalledWith("a.md");
  });

  it("refuses text files, which links cannot point to", async () => {
    expect(await f.call("get_backlinks", { path: "/notes/a.txt", relative: "a.txt" })).toMatchObject({ ok: false, code: "extension" });
  });

  it.each([0, 201, 1.5, "5"])("refuses the limit %s", async limit => {
    expect(await f.call("get_backlinks", { relative: "a.md", limit })).toMatchObject({ ok: false, code: "invalid_args" });
  });
});
