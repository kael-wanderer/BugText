import { loadProperties } from "../properties/loader";
await loadProperties();
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: mocks.invoke }));
vi.mock("../pdf-search", () => ({ searchPdf: vi.fn() }));
import { createSearchPanel } from "../search";
import { createRecentSearches, validSavedSearch, type SavedSearch } from "../search-saved";

const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const saved = (id: string, name: string, over: Partial<SavedSearch> = {}): SavedSearch => ({ id, name, folder: "/a", query: "tag launch", caseSensitive: false, wholeWord: true, regex: false, ...over });

let folder: string | null; let host: HTMLElement; let items: SavedSearch[]; let refuse: string | null;
let panel: ReturnType<typeof createSearchPanel>;
function setup() {
  const listeners = new Set<() => void>();
  host = document.createElement("div"); document.body.replaceChildren(host);
  const store = { get items() { return items; }, loaded: true, error: null, reload: async () => {}, subscribe: (fn: () => void) => { listeners.add(fn); return () => listeners.delete(fn); },
    update: async (change: (all: SavedSearch[]) => SavedSearch[]) => { if (refuse) throw new Error(refuse); items = change(structuredClone(items)); listeners.forEach(fn => fn()); } };
  panel = createSearchPanel(host, { getFolder: () => folder, getFiles: () => [], onOpenHit: vi.fn(), savedSearches: store });
}
const field = () => host.querySelector<HTMLInputElement>('[aria-label="Find in Folder"]')!;
async function search(query: string, enter = true) {
  field().value = query;
  // Clearing the field runs through its input event; opening the panel refreshes it.
  if (enter && query) field().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })); else panel.refresh();
  await flush();
}
const button = (label: string) => [...host.querySelectorAll<HTMLButtonElement>("button")].find(b => b.textContent === label || b.getAttribute("aria-label") === label);
const click = async (label: string) => { expect(button(label), label).toBeTruthy(); button(label)!.click(); await flush(); };
const entries = () => [...host.querySelectorAll(".search-recall-entry")].map(e => [...e.children].map(c => c.textContent));
const pressed = () => ["Match case", "Match whole word", "Use regular expression"].map(l => button(l)!.getAttribute("aria-pressed"));
const searches = () => mocks.invoke.mock.calls.filter(([command]) => command === "search_in_folder").map(([, args]) => [args.query, args.options?.caseSensitive ?? args.caseSensitive]);

beforeEach(() => {
  folder = "/a"; items = []; refuse = null; mocks.invoke.mockReset();
  mocks.invoke.mockImplementation(async (command: string, args: { query?: string }) => {
    if (command !== "search_in_folder") return undefined;
    if (args.query === "((") throw "unclosed group";
    return { hits: [{ path: "/a/x.md", relative: "x.md", line: 1, snippet: "menu", match_start: 0, match_end: 4 }], files_searched: 1, skipped: [], walk_limit: false, hit_limit: false, cancelled: false };
  });
  setup();
});

describe("recent searches", () => {
  it("lists what was run with Return, options apart, newest first, and nothing merely typed", async () => {
    await search("menu"); await click("Match case"); await search("menu"); await search("typed only", false); await search("((");
    await search("");
    expect(entries()).toEqual([["menu", "Match case"], ["menu", "Plain text"]]);
  });
  it("leaves out an invalid expression", async () => {
    await click("Use regular expression");
    await search("(("); expect(host.textContent).toContain("Invalid regular expression"); expect(field().value).toBe("((");
    await search(""); expect(entries()).toEqual([]);
  });
  it("counts opening a result, belongs to its folder and can be cleared", async () => {
    await search("menu", false); host.querySelector<HTMLButtonElement>(".search-hit")!.click();
    folder = "/b"; await search(""); expect(entries()).toEqual([]);
    folder = "/a"; await search(""); expect(entries()).toEqual([["menu", "Plain text"]]);
    await click("Clear recent"); expect(entries()).toEqual([]);
  });
  it("keeps ten", () => {
    const recent = createRecentSearches();
    for (let i = 0; i < 12; i++) recent.add("/a", { query: `q${i}`, caseSensitive: false, wholeWord: false, regex: false });
    expect(recent.list("/a").map(s => s.query)).toEqual(["q11", "q10", "q9", "q8", "q7", "q6", "q5", "q4", "q3", "q2"]);
  });
});

describe("saved searches", () => {
  it("saves words and options under a name, then recalls them and searches normally", async () => {
    await click("Match case"); await search("Menu");
    await click("Save search…");
    const name = host.querySelector<HTMLInputElement>('[aria-label="Search name"]')!;
    name.value = "<b>Terms</b>"; name.dispatchEvent(new Event("input")); await click("Save");
    expect(items).toEqual([{ id: expect.any(String), name: "<b>Terms</b>", folder: "/a", query: "Menu", caseSensitive: true, wholeWord: false, regex: false }]);
    setup(); await search("");
    expect(host.querySelector(".search-recall b")).toBeNull();
    expect(entries()).toEqual([["<b>Terms</b>", "Menu · Match case"]]);
    host.querySelector<HTMLButtonElement>(".search-recall-entry")!.click(); await flush();
    expect(field().value).toBe("Menu"); expect(pressed()).toEqual(["true", "false", "false"]);
    expect(searches().pop()?.[0]).toBe("Menu");
  });
  it("shows only this folder's, and none while replacing", async () => {
    items = [saved("1", "Here"), saved("2", "There", { folder: "/b" })];
    await search(""); expect(entries().map(e => e[0])).toEqual(["Here"]);
    await click("Toggle Replace"); expect(host.querySelector<HTMLElement>(".search-recall")!.hidden).toBe(true);
    folder = null; await click("Toggle Replace"); expect(host.querySelector<HTMLElement>(".search-recall")!.hidden).toBe(true);
    expect(host.textContent).toContain("Open a folder to search its files.");
  });
  it("renames, refuses a taken name, deletes and brings back", async () => {
    items = [saved("1", "One"), saved("2", "Two")]; await search("");
    await click("Rename One");
    const type = (text: string) => { const n = host.querySelector<HTMLInputElement>('[aria-label="Search name"]')!; n.value = text; n.dispatchEvent(new Event("input")); };
    type("two"); await click("Save"); expect(host.textContent).toContain("Another saved search has this name.");
    type("First"); await click("Save"); expect(items.map(i => i.name)).toEqual(["First", "Two"]);
    await click("Delete First"); expect(items.map(i => i.name)).toEqual(["Two"]);
    document.querySelector<HTMLButtonElement>(".app-toast button")!.click(); await flush(); expect(items.map(i => i.name)).toEqual(["Two", "First"]);
  });
  it("keeps the query and the typed name when saving is refused or the search runs again", async () => {
    await search("menu"); await click("Save search…");
    const name = () => host.querySelector<HTMLInputElement>('[aria-label="Search name"]')!;
    name().value = "Mine"; name().dispatchEvent(new Event("input"));
    panel.refresh(); await flush(); expect(name().value).toBe("Mine");
    refuse = "Definitions changed in another window. Reloaded; retry your change."; await click("Save");
    expect(host.textContent).toContain("Reloaded; retry your change."); expect(name().value).toBe("Mine"); expect(field().value).toBe("menu");
    refuse = null; await click("Save"); expect(items[0].name).toBe("Mine");
  });
  it("accepts only complete definitions", () => {
    expect(validSavedSearch(saved("1", "One"))).toBe(true);
    for (const bad of [null, {}, saved("", "One"), saved("1", " "), saved("1", "x".repeat(121)), saved("1", "One", { query: "" }), { ...saved("1", "One"), regex: "yes" }]) expect(validSavedSearch(bad)).toBe(false);
  });
});
