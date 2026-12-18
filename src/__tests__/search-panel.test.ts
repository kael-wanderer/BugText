import { loadProperties } from "../properties/loader";
await loadProperties();
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ invoke: vi.fn(), pdf: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: mocks.invoke }));
vi.mock("../pdf-search", () => ({ searchPdf: mocks.pdf }));
import { createSearchPanel } from "../search";

const result = (relative: string) => ({ hits: [{ path: "/a/" + relative, relative, line: 1, snippet: "hello", match_start: 0, match_end: 5 }], files_searched: 1, skipped: [], walk_limit: false, hit_limit: false, cancelled: false });
const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
describe("search panel", () => {
  beforeEach(() => { mocks.invoke.mockReset(); mocks.pdf.mockReset(); });
  it("renders text safely before a PDF finishes and retains it on Stop", async () => {
    mocks.invoke.mockImplementation((command: string) => command === "search_in_folder" ? Promise.resolve(result("<img src=x onerror=alert(1)>.md")) : Promise.resolve());
    mocks.pdf.mockImplementation(() => new Promise(() => {}));
    const host = document.createElement("div");
    createSearchPanel(host, { getFolder: () => "/a", getFiles: () => ["a.pdf", "b.pdf"], onOpenHit: () => {} });
    const input = host.querySelector("input")!; input.value = "hello"; input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    await flush();
    expect(host.textContent).toContain("<img src=x onerror=alert(1)>.md");
    expect(host.querySelector("img")).toBeNull();
    expect(host.textContent).toContain("Searching PDFs · 1 of 2");
    [...host.querySelectorAll("button")].find((b) => b.textContent === "Stop")!.click();
    expect(host.textContent).toContain("Stopped · 1 result in 1 file · 2 PDFs not searched");
  });
  it("discards an older pending result", async () => {
    let resolve!: (value: ReturnType<typeof result>) => void;
    mocks.invoke.mockImplementation((command: string, args: { query?: string }) => command !== "search_in_folder" ? Promise.resolve() : args.query === "old" ? new Promise((r) => { resolve = r; }) : Promise.resolve(result("new.md")));
    const host = document.createElement("div"); createSearchPanel(host, { getFolder: () => "/a", getFiles: () => [], onOpenHit: () => {} });
    const input = host.querySelector("input")!; input.value = "old"; input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })); await flush();
    input.value = "new"; input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })); await flush(); resolve(result("old.md")); await flush();
    expect(host.textContent).toContain("new.md"); expect(host.textContent).not.toContain("old.md");
  });
  it("shows invalid patterns and skipped-file overflow", async () => {
    mocks.invoke.mockImplementation((command: string) => command !== "search_in_folder" ? Promise.resolve() : Promise.resolve({ ...result("a.md"), skipped: [...Array.from({ length: 52 }, (_, i) => ({ relative: `file${i}`, reason: "too_large" })), { relative: "x.pyc", reason: "not_text" }] }));
    const host = document.createElement("div"); createSearchPanel(host, { getFolder: () => "/a", getFiles: () => [], onOpenHit: () => {} });
    const input = host.querySelector("input")!; input.value = "hello"; input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })); await flush();
    expect(host.textContent).toContain("52 files not searched"); expect(host.textContent).toContain("and 2 more"); expect(host.textContent).not.toContain("x.pyc");
    mocks.invoke.mockImplementation((command: string) => command === "search_in_folder" ? Promise.reject("unclosed group") : Promise.resolve());
    host.querySelector<HTMLButtonElement>('[data-option="regex"]')!.click(); await flush();
    expect(host.textContent).toContain("Invalid regular expression"); expect(input.getAttribute("aria-invalid")).toBe("true");
  });
});
describe("search accessibility", () => {
  beforeEach(() => { mocks.invoke.mockReset(); mocks.pdf.mockReset(); });
  it("names the field and announces only the final result politely", async () => {
    mocks.invoke.mockImplementation((command: string) => command === "search_in_folder" ? Promise.resolve(result("a.md")) : Promise.resolve());
    mocks.pdf.mockImplementation(() => new Promise(() => {}));
    const host = document.createElement("div"); createSearchPanel(host, { getFolder: () => "/a", getFiles: () => ["a.pdf"], onOpenHit: () => {} });
    const input = host.querySelector<HTMLInputElement>(".search-input")!; expect(input.getAttribute("aria-label")).toBe("Find in Folder");
    const live = host.querySelector<HTMLElement>('[role=status][aria-live=polite]')!;
    input.value = "hello"; input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })); await flush();
    expect(live.textContent).toBe("");
    [...host.querySelectorAll("button")].find((b) => b.textContent === "Stop")!.click();
    expect(live.textContent).toContain("1 match in 1 file");
  });
  it("says an incomplete search is not zero matches", async () => {
    mocks.invoke.mockImplementation((command: string) => command === "search_in_folder" ? Promise.resolve({ ...result("a.md"), hits: [] }) : Promise.resolve());
    mocks.pdf.mockRejectedValue(new Error("bad"));
    const host = document.createElement("div"); createSearchPanel(host, { getFolder: () => "/a", getFiles: () => ["a.pdf"], onOpenHit: () => {} });
    const input = host.querySelector<HTMLInputElement>(".search-input")!; input.value = "hello"; input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })); await flush(); await flush();
    expect(host.querySelector('[role=status]')!.textContent).toBe("No matches. Incomplete: PDF search failed for 1 file");
  });
});
describe("replace in search", () => {
  beforeEach(() => { mocks.invoke.mockReset(); mocks.pdf.mockReset(); });
  it("opens replace, shows literal previews and filters results without PDF search", async () => {
    mocks.invoke.mockImplementation((command: string) => command === "search_in_folder" ? Promise.resolve(result("docs/a.md")) : Promise.resolve());
    const host = document.createElement("div"); createSearchPanel(host, { getFolder: () => "/a", getFiles: () => ["a.pdf", "docs/a.md"], onOpenHit: () => {} });
    const query = host.querySelector<HTMLInputElement>(".search-input")!, replacement = host.querySelector<HTMLInputElement>(".search-replacement")!;
    expect(host.querySelector<HTMLButtonElement>(".search-preview-replace")!.disabled).toBe(true);
    query.value = "hello"; replacement.value = "world"; host.querySelector<HTMLButtonElement>(".search-replace-toggle")!.click(); await flush();
    expect(host.querySelector<HTMLElement>(".search-replace-fields")!.hidden).toBe(false); expect(host.querySelector("del")?.textContent).toBe("hello"); expect(host.querySelector("ins")?.textContent).toBe("world"); expect(mocks.pdf).not.toHaveBeenCalled(); expect(host.textContent).toContain("Replace searches text files only.");
    const exclude = host.querySelector<HTMLInputElement>(".search-exclude")!; exclude.value = "*.md"; query.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })); await flush(); expect(host.querySelector(".search-hit")).toBeNull();
  });
  it("expands regex groups and disables preview for invalid groups", async () => {
    mocks.invoke.mockImplementation((command: string, args: { replacement?: string }) => command === "replace_check_groups" && args.replacement === "$4" ? Promise.reject("Group 4 is not in the pattern.") : command === "search_in_folder" ? Promise.resolve(result("a.md")) : Promise.resolve());
    const host = document.createElement("div"); createSearchPanel(host, { getFolder: () => "/a", getFiles: () => [], onOpenHit: () => {} });
    const query = host.querySelector<HTMLInputElement>(".search-input")!, replacement = host.querySelector<HTMLInputElement>(".search-replacement")!;
    query.value = "(hello)"; replacement.value = "$1!"; host.querySelector<HTMLButtonElement>(".search-replace-toggle")!.click(); await flush(); host.querySelector<HTMLButtonElement>('[data-option="regex"]')!.click(); await flush(); await flush(); expect(host.querySelector("ins")?.textContent).toBe("hello!");
    query.value = "(?P<word>hello)"; replacement.value = "${word}!"; query.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })); await flush(); await flush(); expect(host.querySelector("ins")?.textContent).toBe("hello!");
    replacement.value = "$4"; query.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })); await flush(); expect(host.textContent).toContain("Group 4 is not in the pattern."); expect(host.querySelector<HTMLButtonElement>(".search-preview-replace")!.disabled).toBe(true);
  });
});

it("preselects files for operator-only and combined searches", async () => {
  const { createLinkIndex, parseNote } = await import("../links/index");
  const notes = [parseNote("/a/a.md", "#work\naction here"), parseNote("/a/b.md", "#other\naction there")];
  const index = createLinkIndex(async () => ({ notes, skipped: [] }));
  mocks.invoke.mockResolvedValue(undefined);
  const host = document.createElement("div"); createSearchPanel(host, { getFolder: () => "/a", getFiles: () => ["a.md", "b.md"], index, onOpenHit: () => {} });
  const input = host.querySelector<HTMLInputElement>(".search-input")!;
  input.value = "tag:work action"; input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })); await flush(); await flush();
  expect(host.textContent).toContain("a.md"); expect(host.textContent).not.toContain("b.md");
  input.value = "tag:work"; input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })); await flush(); await flush();
  expect(host.textContent).toContain("a.md"); expect(host.textContent).not.toContain("b.md");
});

it("shows finished empty results and clears active file filters", async () => {
  mocks.invoke.mockReset();
  mocks.invoke.mockImplementation((command: string) => command === "search_in_folder" ? Promise.resolve({ ...result("a.md"), hits: [] }) : Promise.resolve());
  const host = document.createElement("div"); createSearchPanel(host, { getFolder: () => "/a", getFiles: () => [], onOpenHit: () => {} });
  const input = host.querySelector<HTMLInputElement>(".search-input")!; input.value = '<img src=x onerror=alert(1)>'; input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })); await flush(); await flush();
  expect(host.textContent).toContain(`No matches for "${input.value}".`); expect(host.querySelector("img")).toBeNull();
  host.querySelector<HTMLButtonElement>(".search-replace-toggle")!.click(); await flush(); await flush();
  const include = host.querySelector<HTMLInputElement>(".search-include")!, exclude = host.querySelector<HTMLInputElement>(".search-exclude")!;
  include.value = "*.md"; exclude.value = "private/**"; input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })); await flush(); await flush();
  expect(host.textContent).toContain("narrowing this search"); const before = mocks.invoke.mock.calls.filter(([name]) => name === "search_in_folder").length;
  [...host.querySelectorAll("button")].find(button => button.textContent === "Clear file filters")!.click(); await flush(); await flush();
  expect(include.value).toBe(""); expect(exclude.value).toBe(""); expect(mocks.invoke.mock.calls.filter(([name]) => name === "search_in_folder").length).toBeGreaterThan(before);
});
it("does not show empty results while a search is running", async () => {
  mocks.invoke.mockImplementation(command => command === "search_in_folder" ? new Promise(() => {}) : Promise.resolve());
  const host = document.createElement("div"); createSearchPanel(host, { getFolder: () => "/a", getFiles: () => [], onOpenHit: () => {} });
  const input = host.querySelector("input")!; input.value = "missing"; input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })); await flush();
  expect(host.textContent).not.toContain("No matches for");
});
it("counts only the results the file filters keep", async () => {
  mocks.invoke.mockReset();
  mocks.invoke.mockImplementation((command: string) => command === "search_in_folder" ? Promise.resolve(result("a.md")) : Promise.resolve());
  const host = document.createElement("div"); createSearchPanel(host, { getFolder: () => "/a", getFiles: () => [], onOpenHit: () => {} });
  host.querySelector<HTMLButtonElement>(".search-replace-toggle")!.click(); await flush(); await flush();
  const input = host.querySelector<HTMLInputElement>(".search-input")!; input.value = "hello";
  host.querySelector<HTMLInputElement>(".search-include")!.value = "*.txt";
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })); await flush(); await flush();
  expect(host.textContent).toContain("narrowing this search");
  expect(host.textContent).not.toContain("1 result in 1 file");
  expect(host.textContent).not.toContain("No results"); // the empty state says it once
});

describe("search panel as a list to act on", () => {
  beforeEach(() => { mocks.invoke.mockReset(); mocks.pdf.mockReset(); });
  const files = ["docs/superpowers/prompts/2026-11-26-codex-skit.md", "docs/plans/codex-skit-notes.md", "README.md"];

  it("opens a pasted exact path on Enter while content search is still running", async () => {
    mocks.invoke.mockImplementation((command: string) => command === "search_in_folder" ? new Promise(() => {}) : Promise.resolve());
    const onOpenFile = vi.fn();
    const host = document.createElement("div"); createSearchPanel(host, { getFolder: () => "/a", getFiles: () => files, onOpenHit: () => {}, onOpenFile });
    const input = host.querySelector("input")!;
    input.value = "docs/superpowers/prompts/2026-11-26-codex-skit.md"; input.dispatchEvent(new Event("input"));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(onOpenFile).toHaveBeenCalledWith("docs/superpowers/prompts/2026-11-26-codex-skit.md");
    expect(host.querySelector(".search-file-match .search-exact")?.textContent).toBe("exact");
    expect(host.querySelector(".search-file-match.last-opened")).not.toBeNull();
  });

  it("opens an absolute path inside the folder that the scan left out", async () => {
    mocks.invoke.mockImplementation((command: string) => command === "search_in_folder" ? new Promise(() => {}) : Promise.resolve());
    const onOpenFile = vi.fn();
    const host = document.createElement("div"); createSearchPanel(host, { getFolder: () => "/a", getFiles: () => files, onOpenHit: () => {}, onOpenFile });
    const input = host.querySelector("input")!;
    input.value = "/a/build/report.md"; input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(onOpenFile).toHaveBeenCalledWith("build/report.md");
  });

  it("matches file names for plain words and keeps the selection when content hits arrive", async () => {
    let answer!: (value: ReturnType<typeof result>) => void;
    mocks.invoke.mockImplementation((command: string) => command === "search_in_folder" ? new Promise(r => { answer = r; }) : Promise.resolve());
    const onOpenFile = vi.fn();
    const host = document.createElement("div"); createSearchPanel(host, { getFolder: () => "/a", getFiles: () => files, onOpenHit: () => {}, onOpenFile });
    const input = host.querySelector("input")!;
    input.value = "codex skit"; input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect([...host.querySelectorAll(".search-file-match .search-file-name")].map(n => n.textContent)).toEqual(["codex-skit-notes.md", "2026-11-26-codex-skit.md"]);
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown" })); await flush();
    answer(result("notes/today.md")); await flush();
    expect(host.querySelector(".selected")?.textContent).toContain("2026-11-26-codex-skit.md");
    expect(host.querySelector(".search-hit")).not.toBeNull();
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(onOpenFile).toHaveBeenCalledWith("docs/superpowers/prompts/2026-11-26-codex-skit.md");
  });

  it("opens a content hit on one click at its current line with the match", async () => {
    mocks.invoke.mockImplementation((command: string) => command === "search_in_folder" ? Promise.resolve(result("a.md")) : Promise.resolve());
    const onOpenHit = vi.fn();
    const host = document.createElement("div");
    createSearchPanel(host, { getFolder: () => "/a", getFiles: () => [], onOpenHit, readPreview: async () => "new first line\nhello" });
    const input = host.querySelector("input")!; input.value = "hello"; input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })); await flush();
    host.querySelector<HTMLButtonElement>(".search-hit")!.click(); await flush();
    expect(onOpenHit).toHaveBeenCalledWith("/a/a.md", 2, undefined, "hello");
    expect(host.querySelector(".search-preview:not([hidden])")).toBeNull();
  });

  it("says so instead of opening a hit that is gone", async () => {
    mocks.invoke.mockImplementation((command: string) => command === "search_in_folder" ? Promise.resolve(result("a.md")) : Promise.resolve());
    const onOpenHit = vi.fn();
    const host = document.createElement("div");
    createSearchPanel(host, { getFolder: () => "/a", getFiles: () => [], onOpenHit, readPreview: async () => "nothing here" });
    const input = host.querySelector("input")!; input.value = "hello"; input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })); await flush();
    host.querySelector<HTMLButtonElement>(".search-hit")!.click(); await flush();
    expect(onOpenHit).not.toHaveBeenCalled();
    expect(host.textContent).toContain("This result changed since the search");
  });

  it("collapses a file's hits from its arrow without opening it", async () => {
    mocks.invoke.mockImplementation((command: string) => command === "search_in_folder" ? Promise.resolve(result("a.md")) : Promise.resolve());
    const onOpenHit = vi.fn();
    const host = document.createElement("div"); createSearchPanel(host, { getFolder: () => "/a", getFiles: () => [], onOpenHit });
    const input = host.querySelector("input")!; input.value = "hello"; input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })); await flush();
    host.querySelector<HTMLElement>(".search-twisty")!.click();
    expect(host.querySelector(".search-hit")).toBeNull();
    expect(host.querySelector(".search-twisty")?.getAttribute("aria-expanded")).toBe("false");
    host.querySelector<HTMLElement>(".search-twisty")!.click();
    expect(host.querySelector(".search-hit")).not.toBeNull();
    expect(onOpenHit).not.toHaveBeenCalled();
  });

  it("offers a menu on right-click with the hit's path, relative path and line", async () => {
    mocks.invoke.mockImplementation((command: string) => command === "search_in_folder" ? Promise.resolve(result("docs/a.md")) : Promise.resolve());
    const onResultMenu = vi.fn();
    const host = document.createElement("div"); createSearchPanel(host, { getFolder: () => "/a", getFiles: () => ["docs/a.md"], onOpenHit: () => {}, onResultMenu });
    const input = host.querySelector("input")!; input.value = "a.md"; input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })); await flush();
    host.querySelector(".search-file-match")!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    expect(onResultMenu).toHaveBeenLastCalledWith(0, 0, expect.objectContaining({ path: "/a/docs/a.md", relative: "docs/a.md", line: undefined }));
    host.querySelector(".search-hit")!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    expect(onResultMenu).toHaveBeenLastCalledWith(0, 0, expect.objectContaining({ path: "/a/docs/a.md", relative: "docs/a.md", line: 1 }));
  });
});
