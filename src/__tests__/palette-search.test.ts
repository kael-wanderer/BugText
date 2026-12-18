// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPalette, PALETTE_TEXT_LIMIT, type PaletteItem, type PaletteTextHit, type PaletteTextResult } from "../palette";

function type(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event("input"));
}
function key(input: HTMLInputElement, name: string, extra: KeyboardEventInit = {}): void {
  input.dispatchEvent(new KeyboardEvent("keydown", { key: name, cancelable: true, ...extra }));
}
const input = (): HTMLInputElement => document.querySelector<HTMLInputElement>(".palette-input")!;
const rowKinds = (): string[] => [...document.querySelectorAll<HTMLElement>(".palette-row")].map((row) => row.className.match(/palette-row-(\w+)/)![1]);
const activeLabel = (): string => document.querySelector<HTMLElement>(".palette-row.active .palette-label")?.textContent ?? "";

function hit(relative: string, line: number, snippet: string, open = vi.fn()): PaletteTextHit {
  const start = snippet.toLowerCase().indexOf("menu");
  return { path: `/proj/${relative}`, relative, line, snippet, matchStart: Math.max(0, start), matchEnd: Math.max(0, start) + 4, open };
}

const items = (run = vi.fn()): PaletteItem[] => [
  { id: "f1", label: "wiki/Menu.md", kind: "file", run },
  { id: "s1", label: "Menu section", kind: "symbol", run },
  { id: "c1", label: "Open Menu Settings", kind: "command", run, hint: "⌘," },
];

describe("palette filters and content lookup", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it("narrows rows with the Files, Commands and Text filters and cycles them with Tab", async () => {
    const searchText = vi.fn(async (): Promise<PaletteTextResult> => ({ hits: [hit("wiki/Menu.md", 3, "The holiday menu")], more: false }));
    const palette = createPalette(() => items(), { folder: () => "/proj", searchText, findInFolder: vi.fn() });
    palette.open();
    type(input(), "menu");
    expect(rowKinds()).toEqual(["file", "symbol", "command", "find"]);
    key(input(), "Tab");
    expect(rowKinds()).toEqual(["file"]);
    key(input(), "Tab");
    expect(rowKinds()).toEqual(["command"]);
    expect(document.querySelector(".palette-shortcut")?.textContent).toBe("⌘,");
    key(input(), "Tab");
    await vi.advanceTimersByTimeAsync(300);
    expect(rowKinds()).toEqual(["text", "find"]);
    key(input(), "Tab", { shiftKey: true });
    expect(rowKinds()).toEqual(["command"]);
    expect(document.querySelector(".palette-filter.active")?.getAttribute("aria-checked")).toBe("true");
  });

  it("does not search contents for empty input or without a folder", async () => {
    const searchText = vi.fn(async () => ({ hits: [], more: false }));
    let folder: string | null = "/proj";
    const palette = createPalette(() => items(), { folder: () => folder, searchText });
    palette.open();
    await vi.advanceTimersByTimeAsync(500);
    expect(searchText).not.toHaveBeenCalled();
    folder = null;
    type(input(), "menu");
    await vi.advanceTimersByTimeAsync(500);
    expect(searchText).not.toHaveBeenCalled();
  });

  it("debounces the lookup and drops a late answer for an older query", async () => {
    const answers: ((value: PaletteTextResult) => void)[] = [];
    const searchText = vi.fn((_query: string) => new Promise<PaletteTextResult>((resolve) => answers.push(resolve)));
    const cancelText = vi.fn();
    const palette = createPalette(() => [], { folder: () => "/proj", searchText, cancelText });
    palette.open();
    type(input(), "me");
    type(input(), "men");
    await vi.advanceTimersByTimeAsync(300);
    expect(searchText).toHaveBeenCalledTimes(1);
    expect(searchText).toHaveBeenLastCalledWith("men");
    type(input(), "menu");
    expect(cancelText).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(300);
    answers[0]({ hits: [hit("old.md", 1, "old menu")], more: false });
    await vi.advanceTimersByTimeAsync(0);
    expect(document.body.textContent).not.toContain("old.md");
    answers[1]({ hits: [hit("new.md", 2, "new menu")], more: false });
    await vi.advanceTimersByTimeAsync(0);
    expect(document.body.textContent).toContain("new.md:2");
  });

  it("ignores an answer that arrives after the palette closed", async () => {
    let answer!: (value: PaletteTextResult) => void;
    const palette = createPalette(() => [], { folder: () => "/proj", searchText: () => new Promise((resolve) => { answer = resolve; }) });
    palette.open();
    type(input(), "menu");
    await vi.advanceTimersByTimeAsync(300);
    key(input(), "Escape");
    answer({ hits: [hit("late.md", 1, "late menu")], more: false });
    await vi.advanceTimersByTimeAsync(0);
    expect(document.querySelectorAll(".palette-row-text")).toHaveLength(0);
  });

  it("renders file names and snippets with markup as literal text", async () => {
    const searchText = async (): Promise<PaletteTextResult> => ({ hits: [hit("docs/<b>x</b>.md", 1, "<img src=x onerror=alert(1)> menu")], more: false });
    const palette = createPalette(() => [{ id: "f", label: "docs/<b>x</b>.md", kind: "file", run: vi.fn() }], { folder: () => "/proj", searchText });
    palette.open();
    type(input(), "menu");
    await vi.advanceTimersByTimeAsync(300);
    expect(document.querySelector(".palette-list img")).toBeNull();
    expect(document.querySelector(".palette-list b")).toBeNull();
    expect(document.querySelector(".palette-row-text")?.textContent).toContain("<img src=x onerror=alert(1)>");
  });

  it("caps content matches and says so", async () => {
    const many = Array.from({ length: PALETTE_TEXT_LIMIT + 5 }, (_, i) => hit(`n${i}.md`, 1, "menu"));
    const palette = createPalette(() => [], { folder: () => "/proj", searchText: async () => ({ hits: many, more: false }) });
    palette.open();
    type(input(), "menu");
    await vi.advanceTimersByTimeAsync(300);
    expect(document.querySelectorAll(".palette-row-text")).toHaveLength(PALETTE_TEXT_LIMIT);
    expect(document.querySelector(".palette-note")?.textContent).toContain(`first ${PALETTE_TEXT_LIMIT}`);
  });

  it("keeps the highlighted row when content results arrive", async () => {
    let answer!: (value: PaletteTextResult) => void;
    const palette = createPalette(() => items(), { folder: () => "/proj", searchText: () => new Promise((resolve) => { answer = resolve; }) });
    palette.open();
    type(input(), "menu");
    key(input(), "ArrowDown");
    key(input(), "ArrowDown");
    expect(activeLabel()).toBe("Open Menu Settings");
    await vi.advanceTimersByTimeAsync(300);
    answer({ hits: [hit("a.md", 1, "menu")], more: false });
    await vi.advanceTimersByTimeAsync(0);
    expect(activeLabel()).toBe("Open Menu Settings");
    expect(input().getAttribute("aria-activedescendant")).toBe(document.querySelector(".palette-row.active")!.id);
  });

  it("opens a content hit and Find in Folder with the query, closing first", async () => {
    const open = vi.fn(() => expect(document.querySelector(".palette")!.classList.contains("hidden")).toBe(true));
    const findInFolder = vi.fn();
    const palette = createPalette(() => [], { folder: () => "/proj", searchText: async () => ({ hits: [hit("a.md", 4, "menu", open)], more: false }), findInFolder });
    palette.open();
    type(input(), "menu");
    await vi.advanceTimersByTimeAsync(300);
    key(input(), "Enter");
    expect(open).toHaveBeenCalledTimes(1);
    palette.open("menu");
    await vi.advanceTimersByTimeAsync(300);
    document.querySelector<HTMLElement>(".palette-row-find")!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    expect(findInFolder).toHaveBeenCalledWith("menu");
  });

  it("shows an error note when the lookup fails, and local rows stay", async () => {
    const palette = createPalette(() => items(), { folder: () => "/proj", searchText: async () => { throw new Error("boom"); } });
    palette.open();
    type(input(), "menu");
    await vi.advanceTimersByTimeAsync(300);
    expect(document.querySelector(".palette-note")?.textContent).toContain("Couldn't search");
    expect(rowKinds()).toContain("file");
  });

  it("gives focus back on Escape and on a backdrop click, and leaves IME keys alone", () => {
    const before = document.createElement("button");
    document.body.append(before);
    before.focus();
    const run = vi.fn();
    const palette = createPalette(() => items(run));
    palette.open("menu");
    key(input(), "Enter", { isComposing: true });
    expect(run).not.toHaveBeenCalled();
    expect(palette.isOpen()).toBe(true);
    key(input(), "Escape");
    expect(palette.isOpen()).toBe(false);
    expect(document.activeElement).toBe(before);
    palette.open();
    document.querySelector(".palette")!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    expect(palette.isOpen()).toBe(false);
    expect(document.activeElement).toBe(before);
  });

  it("labels the dialog, the combobox and the listbox", () => {
    const palette = createPalette(() => items());
    palette.open("menu");
    expect(document.querySelector(".palette-box")!.getAttribute("role")).toBe("dialog");
    expect(input().getAttribute("role")).toBe("combobox");
    const list = document.querySelector(".palette-list")!;
    expect(list.getAttribute("role")).toBe("listbox");
    expect(input().getAttribute("aria-controls")).toBe(list.id);
    expect(document.querySelectorAll(".palette-filter[role=radio]")).toHaveLength(4);
  });
});

describe("palette as a picker", () => {
  beforeEach(() => { document.body.innerHTML = ""; });

  it("hides the filters, keeps Tab in the field and cancels without running anything", () => {
    const run = vi.fn();
    const picker = createPalette(() => [{ id: "a", label: "wiki/Menu.md", kind: "file", run }], { filters: false, label: "Choose a second file" });
    picker.open();
    const field = document.querySelector<HTMLInputElement>(".palette-input")!;
    expect(document.querySelector<HTMLElement>(".palette-filters")!.hidden).toBe(true);
    expect(document.querySelector(".palette-box")!.getAttribute("aria-label")).toBe("Choose a second file");
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", cancelable: true }));
    expect(document.querySelectorAll(".palette-row")).toHaveLength(1);
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
    expect(run).not.toHaveBeenCalled();
    expect(picker.isOpen()).toBe(false);
  });
});
