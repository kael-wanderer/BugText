// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const disk = vi.hoisted(() => ({ contents: "{}", fail: false, writes: [] as string[] }));
vi.mock("../filesys", async original => ({
  ...await original<typeof import("../filesys")>(),
  getSettingsFile: vi.fn(async () => {
    if (disk.fail) throw new Error("unreadable");
    return { path: "/config/settings.json", contents: disk.contents };
  }),
}));
vi.mock("../files", async original => ({
  ...await original<typeof import("../files")>(),
  writeSettingsFile: vi.fn(async (_kind: string, contents: string) => { disk.contents = contents; disk.writes.push(contents); }),
}));
const invoke = vi.hoisted(() => vi.fn(async (_command: string, _args?: unknown): Promise<unknown> => undefined));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
import { createSettingsStore } from "../settings-store";

const flush = () => new Promise(resolve => setTimeout(resolve));

function create({ simpleBefore = false } = {}) {
  const calls: string[] = [];
  const log = (name: string) => () => { calls.push(name); };
  const store = createSettingsStore({
    simpleBefore,
    view: log("view"), keymap: log("keymap"), native: log("native"), measure: log("measure"),
    redraw: log("redraw"), hoverPreview: on => { calls.push(`hover ${on}`); }, previewLinks: log("links"),
    citations: log("citations"), sourceControl: log("source control"),
    dockIcon: id => { calls.push(`dock ${id}`); },
    refreshScreen: log("screen"), saved: log("saved"),
  });
  return { store, calls };
}
async function loaded(options?: { simpleBefore?: boolean }) {
  const made = create(options);
  await made.store.load();
  made.calls.length = 0; invoke.mockClear();
  return made;
}

beforeEach(() => { disk.contents = "{}"; disk.fail = false; disk.writes = []; invoke.mockClear(); });

describe("load", () => {
  it("reads the file and applies it", async () => {
    disk.contents = JSON.stringify({ theme: "github-light", links: { hoverPreview: false } });
    const { store, calls } = create();
    await store.load();
    expect(store.current.links.hoverPreview).toBe(false);
    expect(store.path).toBe("/config/settings.json");
    expect(calls).toEqual(["hover false", "native", "keymap", "view"]);
    expect(invoke).toHaveBeenCalledWith("window_open_preference", { active: store.current.fileOpenTarget === "active" });
  });

  it("starts on defaults when the file cannot be read, and refuses to write over it", async () => {
    disk.fail = true;
    const { store, calls } = create();
    await store.load();
    expect(calls).toContain("view");
    await expect(store.write(store.current)).rejects.toThrow("Settings unavailable");
    expect(disk.writes).toEqual([]);
  });

  it("lets a former Simple session keep its restore choice until the file has its own", async () => {
    disk.contents = JSON.stringify({ restoreSession: false });
    expect((await loaded({ simpleBefore: true })).store.current.restoreSimpleWindows).toBe(false);
    disk.contents = JSON.stringify({ restoreSession: false, restoreSimpleWindows: true });
    expect((await loaded({ simpleBefore: true })).store.current.restoreSimpleWindows).toBe(true);
  });
});

describe("save", () => {
  it("applies the settings at once, writes them, then tells the other windows", async () => {
    const { store, calls } = await loaded();
    store.save({ ...store.current, wrapColumn: 90 });
    expect(store.current.wrapColumn).toBe(90);
    expect(calls).toEqual(["native", "keymap", "view", "measure"]);
    await flush();
    expect(JSON.parse(disk.contents).wrapColumn).toBe(90);
    expect(calls.slice(4)).toEqual(["native", "saved"]);
  });

  it("does not redraw the settings screen the change came from", async () => {
    const { store, calls } = await loaded();
    store.save({ ...store.current, wrapColumn: 90 });
    await flush();
    expect(calls).not.toContain("screen");
  });

  it("keeps keys in the file that this version does not know", async () => {
    const { store } = await loaded();
    disk.contents = JSON.stringify({ future: { on: true } });
    store.save({ ...store.current, wrapColumn: 90 });
    await flush();
    expect(JSON.parse(disk.contents)).toMatchObject({ future: { on: true }, wrapColumn: 90 });
  });

  it("does not write over a file that is no longer an object", async () => {
    const { store, calls } = await loaded();
    disk.contents = "[]";
    store.save({ ...store.current, wrapColumn: 90 });
    await flush();
    expect(disk.contents).toBe("[]");
    expect(calls).not.toContain("saved");
  });

  it("refreshes only what the change affects", async () => {
    const { store, calls } = await loaded();
    const s = store.current;
    store.save({ ...s, links: { ...s.links, hoverPreview: !s.links.hoverPreview } });
    expect(calls).toEqual([`hover ${!s.links.hoverPreview}`, "links", "redraw", "native", "keymap", "view", "measure"]);
    calls.length = 0;
    store.save({ ...store.current, git: { ...s.git, showSourceControl: !s.git.showSourceControl } });
    expect(calls).toContain("source control");
    expect(calls).not.toContain("redraw");
    calls.length = 0;
    store.save({ ...store.current, export: { ...s.export, citationStyle: "apa" } });
    expect(calls).toContain("citations");
    calls.length = 0;
    store.save({ ...store.current, lightTheme: s.lightTheme === "github-light" ? "solarized-light" : "github-light" });
    expect(calls).toContain("redraw");
  });
});

describe("change", () => {
  it("merges a menu choice, writes it and refreshes the settings screen", async () => {
    const { store, calls } = await loaded();
    store.change({ syncScroll: !store.current.syncScroll });
    expect(calls).toEqual(["view", "measure", "screen"]);
    const on = store.current.syncScroll;
    await flush();
    expect(JSON.parse(disk.contents).syncScroll).toBe(on);
  });

  it("redraws when the theme changes", async () => {
    const { store, calls } = await loaded();
    store.change({ darkTheme: "workbench", theme: "workbench" });
    expect(calls).toContain("redraw");
  });
});

describe("reread", () => {
  it("applies another window's change without writing or telling anyone", async () => {
    const { store, calls } = await loaded();
    disk.contents = JSON.stringify({ wrapColumn: 90 });
    await store.reread();
    await flush();
    expect(store.current.wrapColumn).toBe(90);
    expect(calls).toEqual(["native", "keymap", "view", "measure", "screen"]);
    expect(disk.writes).toEqual([]);
  });

  it.each([["broken JSON", () => { disk.contents = "{"; }], ["an unreadable file", () => { disk.fail = true; }]])("keeps the settings in use on %s", async (_name, spoil) => {
    const { store, calls } = await loaded();
    const before = store.current;
    spoil();
    await store.reread();
    expect(store.current).toBe(before);
    expect(calls).toEqual([]);
  });
});

describe("useText", () => {
  it("applies settings.json saved in a tab and tells the other windows", async () => {
    const { store, calls } = await loaded();
    store.useText(JSON.stringify({ wrapColumn: 90 }));
    expect(store.current.wrapColumn).toBe(90);
    expect(calls).toEqual(["native", "keymap", "view", "measure", "saved"]);
    await flush();
    expect(disk.writes).toEqual([]);
  });

  it("keeps the settings in use when the saved text is not valid", async () => {
    const { store } = await loaded();
    const before = store.current;
    store.useText("{");
    expect(store.current).toBe(before);
  });

  it("changes the Dock icon only when the file names another one", async () => {
    const { store, calls } = await loaded();
    store.useText("{}");
    expect(calls.filter(c => c.startsWith("dock"))).toEqual([]);
    disk.contents = "{}";
    const other = store.current.appIcon;
    store.set({ ...store.current, appIcon: "something-else" as typeof other });
    store.useText("{}");
    expect(calls).toContain(`dock ${other}`);
  });
});

it("set replaces the settings without applying or writing them", async () => {
  const { store, calls } = await loaded();
  store.set({ ...store.current, wrapColumn: 77 });
  await flush();
  expect(store.current.wrapColumn).toBe(77);
  expect(calls).toEqual([]);
  expect(disk.writes).toEqual([]);
});
