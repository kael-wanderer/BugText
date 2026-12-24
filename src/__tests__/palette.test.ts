// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from "vitest";
import { createPalette, type PaletteItem } from "../palette";

function type(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event("input"));
}

function labels(): string[] {
  return Array.from(document.querySelectorAll<HTMLElement>(".palette-label")).map((el) => el.textContent ?? "");
}

describe("command palette", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("shows a command's badge and description as text beside its label", () => {
    createPalette(() => [
      { id: "a", label: "AI: Weekly review", kind: "command", run: vi.fn(), badge: "Asks first", detail: "Changed in <b>7</b> days" },
      { id: "b", label: "AI: Plain", kind: "command", run: vi.fn() },
    ]).open();
    type(document.querySelector<HTMLInputElement>(".palette-input")!, "AI:");
    const [weekly, plain] = document.querySelectorAll<HTMLElement>(".palette-row-command");
    expect(labels()).toEqual(expect.arrayContaining(["AI: Weekly review", "AI: Plain"]));
    const row = weekly.textContent!.includes("Weekly") ? [weekly, plain] : [plain, weekly];
    expect(row[0].querySelector(".palette-badge")!.textContent).toBe("Asks first");
    expect(row[0].querySelector(".palette-about")!.textContent).toBe("Changed in <b>7</b> days");
    expect(row[1].querySelector(".palette-badge, .palette-about")).toBeNull();
  });

  it("shows matching file, outline and command rows after typing", () => {
    const items: PaletteItem[] = [
      { id: "file", label: "alpha.md", kind: "file", run: vi.fn() },
      { id: "symbol", label: "Project Alpha", kind: "symbol", run: vi.fn() },
      { id: "cmd", label: "Open Recent File: alpha.md", kind: "command", run: vi.fn() },
      { id: "other", label: "Toggle Live Preview", kind: "command", run: vi.fn() },
    ];
    const palette = createPalette(() => items);
    palette.open();
    const input = document.querySelector<HTMLInputElement>(".palette-input")!;

    type(input, "alpha");

    expect(labels()).toEqual(["alpha.md", "Project Alpha", "Open Recent File: alpha.md"]);
  });

  it("matches lowercase queries against mixed-case labels", () => {
    const palette = createPalette(() => [{ id: "symbol", label: "Project Alpha", kind: "symbol", run: vi.fn() }]);
    palette.open();
    const input = document.querySelector<HTMLInputElement>(".palette-input")!;

    type(input, "ALPHA");

    expect(labels()).toEqual(["Project Alpha"]);
  });

  it("keeps the query input free of capitalization and autocorrect", () => {
    const palette = createPalette(() => []);
    palette.open();
    const input = document.querySelector<HTMLInputElement>(".palette-input")!;

    expect(input.getAttribute("autocapitalize")).toBe("off");
    expect(input.getAttribute("autocorrect")).toBe("off");
    expect(input.getAttribute("spellcheck")).toBe("false");
  });

  it("runs the first matching row on Enter", () => {
    const run = vi.fn();
    const palette = createPalette(() => [{ id: "cmd", label: "Toggle Live Preview", kind: "command", run }]);
    palette.open();
    const input = document.querySelector<HTMLInputElement>(".palette-input")!;

    type(input, "live");
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", cancelable: true }));

    expect(run).toHaveBeenCalledTimes(1);
  });

  it("shows no rows for a query with no match", () => {
    const palette = createPalette(() => [{ id: "cmd", label: "Open Folder", kind: "command", run: vi.fn() }]);
    palette.open();
    const input = document.querySelector<HTMLInputElement>(".palette-input")!;

    type(input, "zzqx");

    expect(document.querySelectorAll(".palette-row")).toHaveLength(0);
  });

  it("shows the file name in bold first and the folder after it", () => {
    const palette = createPalette(() => [
      { id: "f", label: "docs/prompts/2026-11-26-codex-skit.md", kind: "file", run: vi.fn() },
    ]);
    palette.open();
    type(document.querySelector<HTMLInputElement>(".palette-input")!, "skit");

    expect(labels()).toEqual(["2026-11-26-codex-skit.md"]);
    expect(document.querySelector(".palette-detail")?.textContent).toBe("docs/prompts");
    expect(document.querySelector(".palette-hit")).not.toBeNull();
  });

  it("marks a pasted exact path and opens it at a pasted line", () => {
    const run = vi.fn();
    const openAt = vi.fn();
    const palette = createPalette(() => [
      { id: "a", label: "docs/prompts/2026-11-26-codex-skit.md", kind: "file", run, openAt },
      { id: "b", label: "docs/prompts/2026-11-26-codex-skit.md.bak", kind: "file", run: vi.fn() },
    ], { folder: () => "/x/proj" });
    palette.open();
    const input = document.querySelector<HTMLInputElement>(".palette-input")!;
    type(input, "/x/proj/docs/prompts/2026-11-26-codex-skit.md:42");

    expect(document.querySelector(".palette-row.active .palette-badge")?.textContent).toBe("exact");
    expect(document.querySelector(".palette-heading")?.textContent).toBe("Files · opens at line 42");
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(openAt).toHaveBeenCalledWith(42);
    expect(run).not.toHaveBeenCalled();
  });
});

describe("palette behind a sheet", () => {
  it("does not open while something else is modal", () => {
    document.body.innerHTML = "";
    let blocked = true;
    const palette = createPalette(() => [], { blocked: () => blocked });
    palette.open();
    expect(palette.isOpen()).toBe(false);
    blocked = false;
    palette.open();
    expect(palette.isOpen()).toBe(true);
  });
});
