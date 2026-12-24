// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderActions } from "../settings-screen/page-ai-actions";
import { createSettingsScreen, type ScreenDeps, type SettingsPage } from "../settings-screen/screen";
import { ActionsChanged, type ActionsFile, type SavedAction } from "../ai/actions-store";
import { DEFAULT_AI_SETTINGS } from "../ai/aisettings";

vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
const action = (id: string, name: string, over: Partial<SavedAction> = {}): SavedAction => ({ id, name, instruction: "Summarize the blockers.", result: "edit", input: "note", engine: null, panel: true, ...over });

let file: ActionsFile;
let save: ReturnType<typeof vi.fn>;
let screen: ReturnType<typeof createSettingsScreen>;
beforeEach(() => {
  document.body.innerHTML = '<div id="settings-rail"></div><div id="settings-pane"></div>';
  file = { version: 2, actions: [action("one", "Weekly summary"), action("two", "Other")] };
  save = vi.fn(async (next: ActionsFile) => { file = next; });
  const deps = { getActiveTabName: () => null, getAISettings: () => DEFAULT_AI_SETTINGS, getClis: () => [], getModelsCache: () => ({}), onAISettingsChange: vi.fn(),
    actions: { getFile: () => file, hasError: () => false, save, run: vi.fn(), openFile: vi.fn() } } as unknown as ScreenDeps;
  const page = (id: "ai" | "general"): SettingsPage => ({ id, render: (host, d) => { if (id === "ai") renderActions(host, d); } });
  screen = createSettingsScreen(deps, [page("ai"), page("general")]);
  screen.open("ai", "actions");
});
afterEach(() => { screen.close(); });

const field = (label: string) => document.querySelector<HTMLTextAreaElement>(`.st-action-form [aria-label="${label}"]`)!;
const type = (label: string, value: string) => { field(label).value = value; field(label).dispatchEvent(new Event("input", { bubbles: true })); };
const click = (label: string, nth = 0) => { const found = [...document.querySelectorAll("button")].filter(b => b.textContent === label); expect(found[nth], label).toBeTruthy(); found[nth].click(); };
const form = () => document.querySelector(".st-action-form");
const text = () => document.getElementById("settings-pane")!.textContent!;
const elsewhere = (change: (actions: SavedAction[]) => SavedAction[]) => { file = { ...file, actions: change(structuredClone(file.actions)) }; };

describe("an action being edited", () => {
  it("keeps its text, caret and choices when Settings refreshes", () => {
    click("Edit"); type("Instruction", "Tóm tắt\nviệc còn vướng");
    const reads = field("Reads") as unknown as HTMLSelectElement;
    reads.value = "chosen"; reads.dispatchEvent(new Event("change"));
    field("Instruction").focus(); field("Instruction").setSelectionRange(3, 9, "backward");
    const before = field("Instruction");
    screen.refresh();
    expect(field("Instruction")).not.toBe(before);
    expect(document.activeElement).toBe(field("Instruction"));
    expect(field("Instruction").value).toBe("Tóm tắt\nviệc còn vướng");
    expect([field("Instruction").selectionStart, field("Instruction").selectionEnd, field("Instruction").selectionDirection]).toEqual([3, 9, "backward"]);
    expect(field("Reads").value).toBe("chosen");
    expect(field("Days").value).toBe("7");
  });

  it("keeps an unfinished new action, invalid fields included, across pages and closing", () => {
    click("＋ New action"); type("Instruction", "Half a pro");
    screen.open("general"); expect(form()).toBeNull();
    screen.close(); screen.open("ai", "actions");
    expect(field("Name").value).toBe(""); expect(field("Instruction").value).toBe("Half a pro");
    expect(save).not.toHaveBeenCalled();
  });

  it("waits for a composed word before drawing the page again", async () => {
    click("Edit"); field("Instruction").focus();
    const before = field("Instruction");
    before.dispatchEvent(new Event("compositionstart", { bubbles: true }));
    screen.refresh(); screen.refresh();
    expect(field("Instruction")).toBe(before);
    type("Instruction", "tiếng"); before.dispatchEvent(new Event("compositionend", { bubbles: true }));
    await vi.waitFor(() => expect(field("Instruction")).not.toBe(before));
    expect(field("Instruction").value).toBe("tiếng");
  });

  it("asks before unfinished work is dropped", () => {
    click("Edit"); type("Name", "Renamed");
    click("Edit", 1);
    expect(text()).toContain('"Renamed" has unsaved changes.');
    click("Keep editing"); expect(field("Name").value).toBe("Renamed");
    click("Cancel"); click("Keep editing"); expect(field("Name").value).toBe("Renamed");
    click("Edit", 1); click("Discard"); expect(field("Name").value).toBe("Other");
    click("Cancel"); expect(form()).toBeNull();
  });
});

describe("the same action changed in another window", () => {
  it("is never overwritten; the draft can be compared and saved as a copy", async () => {
    click("Edit"); type("Instruction", "Keep the owners.");
    elsewhere(([one, two]) => [{ ...one, instruction: "List only open blockers." }, two]);
    screen.refresh();
    expect(text()).toContain("Another window saved this action. Your draft is still here.");
    expect([...document.querySelectorAll("button")].some(b => b.textContent === "Save")).toBe(false);
    click("Compare");
    expect([...document.querySelectorAll(".st-action-compare pre")].map(p => p.textContent)).toEqual(["Keep the owners.", "List only open blockers."]);
    click("Save as copy");
    await vi.waitFor(() => expect(form()).toBeNull());
    expect(file.actions.map(a => [a.name, a.instruction])).toEqual([["Weekly summary", "List only open blockers."], ["Other", "Summarize the blockers."], ["Weekly summary 2", "Keep the owners."]]);
    expect(new Set(file.actions.map(a => a.id)).size).toBe(3);
  });

  it("is caught at save time, before this window heard of the change", async () => {
    click("Edit"); type("Instruction", "Mine");
    save.mockImplementationOnce(async () => { elsewhere(([one, two]) => [{ ...one, name: "Theirs" }, two]); throw new ActionsChanged(); });
    click("Save");
    await vi.waitFor(() => expect(text()).toContain("Another window saved this action."));
    expect(save).toHaveBeenCalledTimes(1);
    expect(file.actions[0].name).toBe("Theirs"); expect(field("Instruction").value).toBe("Mine");
  });

  it("does not stop a save when only another action changed", async () => {
    click("Edit"); type("Instruction", "Mine");
    save.mockImplementationOnce(async () => { elsewhere(([one, two]) => [one, { ...two, name: "Theirs" }]); throw new ActionsChanged(); });
    click("Save");
    await vi.waitFor(() => expect(form()).toBeNull());
    expect(file.actions.map(a => [a.name, a.instruction])).toEqual([["Weekly summary", "Mine"], ["Theirs", "Summarize the blockers."]]);
  });

  it("keeps the draft when the action was deleted", () => {
    click("Edit"); type("Instruction", "Mine");
    elsewhere(([, two]) => [two]); screen.refresh();
    expect(text()).toContain("This action was deleted. Your draft is still here.");
    expect(field("Instruction").value).toBe("Mine");
  });
});

it("keeps the whole draft when saving fails, and saves on a second try", async () => {
  click("Edit"); type("Instruction", "Mine");
  save.mockImplementationOnce(async () => { throw new Error("Cannot save actions"); });
  click("Save");
  await vi.waitFor(() => expect(text()).toContain("Cannot save actions"));
  expect(field("Instruction").value).toBe("Mine");
  click("Save"); await vi.waitFor(() => expect(form()).toBeNull());
  expect(file.actions[0].instruction).toBe("Mine");
});

it("reports a save that ends on a page drawn since, and saves once", async () => {
  click("Edit"); type("Instruction", "Mine");
  let fail!: (error: Error) => void;
  save.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }));
  click("Save"); screen.refresh(); click("Save");
  expect(save).toHaveBeenCalledTimes(1);
  fail(new Error("Cannot save actions"));
  await vi.waitFor(() => expect(document.querySelector(".st-action-notice")!.textContent).toBe("Cannot save actions"));
});
