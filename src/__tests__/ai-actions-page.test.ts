// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { renderActions } from "../settings-screen/page-ai-actions";
import type { ScreenDeps } from "../settings-screen/screen";
import type { ActionsFile } from "../ai/actions-store";
import { DEFAULT_AI_SETTINGS } from "../ai/aisettings";
function setup(initial: ActionsFile = { version: 2, actions: [] }, recipes?: unknown) {
  let file = initial;
  const host = document.createElement("div");
  const save = vi.fn(async (next: ActionsFile) => { file = next; });
  const deps = { getAISettings: () => DEFAULT_AI_SETTINGS, getClis: () => [], getModelsCache: () => ({}), onAISettingsChange: vi.fn(), actions: { getFile: () => file, hasError: () => false, save, run: vi.fn(), openFile: vi.fn(), recipes } } as unknown as ScreenDeps;
  renderActions(host, deps);
  const click = (label: string) => { const b = [...host.querySelectorAll("button")].find(b => b.textContent === label); expect(b).toBeTruthy(); b!.click(); };
  return { host, click, save, file: () => file };
}
const action = (id: string, name: string) => ({ id, name, instruction: "Translate", result: "edit" as const, input: "note" as const, engine: null, panel: true });
const rowsOf = (host: HTMLElement) => [...host.querySelectorAll<HTMLElement>(".st-action-row")];
/** Real webview drags are pointer events: Tauri takes the HTML5 drop (BUG-083). */
function drag(rows: HTMLElement[], from: number, to: number, end = "pointerup", start: Element = rows[from]): void {
  document.elementFromPoint = () => rows[to];
  const fire = (target: EventTarget, type: string, clientY: number) => target.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, clientX: 5, clientY }));
  document.body.append(rows[0].closest("div:not(.st-row)")!.parentElement!);
  fire(start, "pointerdown", 0); fire(document, "pointermove", 50); fire(document, end, 50);
}
describe("Actions settings", () => {
  it("does not reorder on a click, a cancelled drag or a press on a button", async () => {
    const ui = setup({ version: 2, actions: [action("one", "One"), action("two", "Two")] });
    const rows = rowsOf(ui.host);
    drag(rows, 1, 0, "pointercancel");
    drag(rows, 1, 1);
    drag(rows, 1, 0, "pointerup", rows[1].querySelector("button")!);
    const press = (type: string, target: EventTarget) => target.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, clientX: 5, clientY: 0 }));
    press("pointerdown", rows[1]); press("pointerup", document);
    await Promise.resolve();
    expect(ui.save).not.toHaveBeenCalled();
    expect(ui.host.querySelector(".st-drop-before, .st-drop-after")).toBeNull();
    expect(rows.some(r => r.draggable)).toBe(false);
  });
  it("saves the form and renders HTML-like names as text", async () => {
    const ui = setup(); ui.click("＋ New action");
    for (const [label, value] of [["Name", "<img src=x onerror=alert(1)>"], ["Instruction", "Translate this"]]) { const input = ui.host.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!; input.value = value; input.dispatchEvent(new Event("input")); }
    ui.click("Save"); await vi.waitFor(() => expect(ui.save).toHaveBeenCalledOnce());
    expect(ui.file().actions[0].name).toContain("<img"); expect(ui.host.querySelector("img")).toBeNull();
  });
  it("deletes and restores with Undo", async () => {
    const ui = setup({ version: 2, actions: [action("one", "One")] }); ui.click("Delete");
    await vi.waitFor(() => expect(ui.host.textContent).toContain("Deleted \"One\" · ")); ui.click("Undo");
    await vi.waitFor(() => expect(ui.file().actions).toHaveLength(1));
  });
  it("reorders on drag and drop", async () => {
    const ui = setup({ version: 2, actions: [action("one", "One"), action("two", "Two")] });
    drag(rowsOf(ui.host), 1, 0);
    await vi.waitFor(() => expect(ui.file().actions.map(a => a.id)).toEqual(["two", "one"]));
  });
  it("moves a row down onto the next row", async () => {
    const ui = setup({ version: 2, actions: [action("one", "One"), action("two", "Two"), action("three", "Three")] });
    drag(rowsOf(ui.host), 0, 1);
    await vi.waitFor(() => expect(ui.file().actions.map(a => a.id)).toEqual(["two", "one", "three"]));
  });
});

const recipeAction = (id: string, name: string) => ({ id, name, instruction: "Review", result: "answer" as const, input: "note" as const, engine: null, panel: false,
  recipe: { inputs: [{ kind: "changed" as const, days: 7 }], output: { kind: "note" as const, path: "Reviews/{{date}}.md" } } });
const mixed = (): ActionsFile => ({ version: 2, actions: [action("p1", "P1"), recipeAction("r1", "R1"), action("p2", "P2")] });
const editorDeps = (over = {}) => ({ folder: () => "/r", notes: () => ["a.md", "b.md"], pickNote: vi.fn(async () => "b.md"), views: () => [{ id: "v1", name: "Research" }], takeEdit: () => null, ...over });
const rowOf = (host: HTMLElement, name: string) => [...host.querySelectorAll<HTMLElement>(".st-row")].find(r => r.querySelector(".st-row-label")?.textContent?.includes(name))!;
const field = (host: HTMLElement, label: string) => host.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!;
const setField = (host: HTMLElement, label: string, value: string) => { const el: HTMLElement & { value: string } = field(host, label); el.value = value; el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input")); };
const set = setField;
const clickIn = (el: HTMLElement, label: string) => { const b = [...el.querySelectorAll("button")].find(b => b.textContent === label); expect(b, label).toBeTruthy(); b!.click(); };

describe("Actions that ask first", () => {
  it("keeps every other action when one is deleted, moved or restored", async () => {
    const ui = setup(mixed(), editorDeps());
    clickIn(rowOf(ui.host, "P1"), "Delete");
    await vi.waitFor(() => expect(ui.file().actions.map(a => a.id)).toEqual(["r1", "p2"]));
    ui.click("Undo");
    await vi.waitFor(() => expect(ui.file().actions.map(a => a.id)).toEqual(["p1", "r1", "p2"]));
    expect(rowsOf(ui.host)).toHaveLength(3);
    drag(rowsOf(ui.host), 1, 0);
    await vi.waitFor(() => expect(ui.file().actions).toEqual([mixed().actions[1], mixed().actions[0], mixed().actions[2]]));
  });

  it("shows one list in file order and marks the actions that ask first", () => {
    const ui = setup(mixed(), editorDeps());
    expect([...ui.host.querySelectorAll(".st-caption")].map(c => c.textContent)).toEqual(["Built-in", "My actions"]);
    const rows = rowsOf(ui.host);
    expect(rows.map(r => r.querySelector(".st-ask") !== null)).toEqual([false, true, false]);
    expect(rows[1].textContent).toContain("Changed in 7 days → Reviews/{{date}}.md");
    for (const r of rows) expect([...r.querySelectorAll("button")].map(b => b.textContent)).toEqual(["Edit", "Duplicate", "Delete"]);
    expect(ui.host.textContent).not.toMatch(/recipe/i);
  });

  it("starts from any starter, also once actions exist", async () => {
    const ui = setup(mixed(), editorDeps());
    const menu = ui.host.querySelector<HTMLSelectElement>('[aria-label="Start from"]')!;
    menu.value = "Weekly review"; menu.dispatchEvent(new Event("change"));
    expect(field(ui.host, "Name").value).toBe("Weekly review");
    expect(field(ui.host, "Reads").value).toBe("chosen");
    ui.click("Save");
    await vi.waitFor(() => expect(ui.file().actions.map(a => a.name)).toEqual(["P1", "R1", "P2", "Weekly review"]));
  });

  it("turns a plain action into one that asks, and back, in the same place", async () => {
    const ui = setup(mixed(), editorDeps());
    clickIn(rowOf(ui.host, "P1"), "Edit");
    const rule = () => ui.host.querySelector(".st-action-rule")!.textContent;
    expect(rule()).toMatch(/^Runs at once/);
    expect(field(ui.host, "Show in AI panel")).not.toBeNull();
    set(ui.host, "Reads", "chosen");
    expect(rule()).toMatch(/^Asks first/);
    expect(field(ui.host, "Result").value).toBe("chat");
    expect(field(ui.host, "Show in AI panel")).toBeNull();
    expect([...ui.host.querySelectorAll("button")].some(b => b.textContent === "Try on selection")).toBe(false);
    ui.click("Save");
    await vi.waitFor(() => expect(ui.file().actions[0]).toMatchObject({ id: "p1", recipe: { inputs: [{ kind: "changed", days: 7 }], output: { kind: "chat" } } }));
    clickIn(rowOf(ui.host, "P1"), "Edit"); set(ui.host, "Reads", "selection"); ui.click("Save");
    await vi.waitFor(() => expect(ui.file().actions[0].recipe).toBeUndefined());
    expect(ui.file().actions.slice(1)).toEqual(mixed().actions.slice(1));
  });

  it("keeps typed text and focus when Reads or Result changes", () => {
    const ui = setup(mixed(), editorDeps()); document.body.append(ui.host);
    ui.click("＋ New action"); expect(document.activeElement).toBe(field(ui.host, "Name"));
    set(ui.host, "Name", "Mine"); field(ui.host, "Reads").focus(); set(ui.host, "Reads", "chosen");
    expect(field(ui.host, "Name").value).toBe("Mine");
    expect(document.activeElement).toBe(field(ui.host, "Reads"));
    ui.host.remove();
  });

  it("keeps focus, text and caret when the page redraws while you type", async () => {
    let redraw: (() => void) | null = null;
    vi.doMock("../recipes/host", () => ({ actionEditorDeps: (_: unknown, again: () => void) => { redraw = again; return editorDeps(); } }));
    const host = document.createElement("div"); document.body.append(host);
    renderActions(host, { getAISettings: () => DEFAULT_AI_SETTINGS, getClis: () => [], getModelsCache: () => ({}), onAISettingsChange: vi.fn(),
      actions: { getFile: mixed, hasError: () => false, save: vi.fn(), run: vi.fn(), openFile: vi.fn(), recipeHost: () => ({}) } } as unknown as ScreenDeps);
    await vi.waitFor(() => expect(redraw).not.toBeNull());
    clickIn(rowOf(host, "P1"), "Edit"); setField(host, "Name", "Longer name"); field(host, "Name").setSelectionRange(3, 5);
    const before = field(host, "Name"); redraw!();
    expect(field(host, "Name")).not.toBe(before);
    expect(document.activeElement).toBe(field(host, "Name"));
    expect([field(host, "Name").value, field(host, "Name").selectionStart, field(host, "Name").selectionEnd]).toEqual(["Longer name", 3, 5]);
    host.remove(); vi.doUnmock("../recipes/host");
  });

  it("closes the form when its action is deleted, so Save cannot bring it back", async () => {
    const ui = setup(mixed(), editorDeps());
    clickIn(rowOf(ui.host, "P1"), "Edit"); clickIn(rowsOf(ui.host)[0], "Delete");
    await vi.waitFor(() => expect(rowsOf(ui.host)).toHaveLength(2));
    expect(ui.host.querySelector(".st-action-form")).toBeNull();
    ui.click("Undo");
    await vi.waitFor(() => expect(ui.file().actions).toEqual(mixed().actions));
  });

  it("keeps the form when saving fails", async () => {
    const ui = setup(mixed(), editorDeps());
    ui.save.mockRejectedValueOnce(new Error("Disk full"));
    clickIn(rowOf(ui.host, "R1"), "Edit"); set(ui.host, "Name", "Renamed"); ui.click("Save");
    await vi.waitFor(() => expect(ui.host.textContent).toContain("Disk full"));
    expect(field(ui.host, "Name").value).toBe("Renamed");
    ui.click("Save");
    await vi.waitFor(() => expect(ui.file().actions[1].name).toBe("Renamed"));
  });

  it("saves an edited action without touching the others", async () => {
    const ui = setup(mixed(), editorDeps());
    clickIn(rowOf(ui.host, "R1"), "Edit");
    const days = ui.host.querySelector<HTMLInputElement>('[aria-label="Days"]')!;
    days.value = "14"; days.dispatchEvent(new Event("input"));
    ui.click("Save");
    await vi.waitFor(() => expect(ui.save).toHaveBeenCalled());
    const saved = ui.file().actions;
    expect(saved.map(a => a.id)).toEqual(["p1", "r1", "p2"]);
    expect(saved[1].recipe!.inputs[0]).toEqual({ kind: "changed", days: 14 });
  });

  it("builds an action that reads chosen notes", async () => {
    const ui = setup({ version: 2, actions: [] }, editorDeps());
    ui.click("＋ New action");
    const set = (label: string, value: string) => setField(ui.host, label, value);
    set("Name", "Compare"); set("Instruction", "Compare these"); set("Reads", "chosen"); set("Result", "note");
    const save = () => [...ui.host.querySelectorAll("button")].find(b => b.textContent === "Save")!;
    expect(save().disabled).toBe(true); // a note path is required
    set("Output path", "research/out.md");
    expect(save().disabled).toBe(false);
    set("Input kind", "files");
    ui.click("Add note…");
    await vi.waitFor(() => expect(ui.host.textContent).toContain("b.md"));
    ui.click("＋ Add input");
    const kinds = ui.host.querySelectorAll<HTMLSelectElement>('[aria-label="Input kind"]');
    expect(kinds).toHaveLength(2);
    kinds[1].value = "view"; kinds[1].dispatchEvent(new Event("change"));
    expect(ui.host.querySelector('[aria-label="Saved view"]')).not.toBeNull();
    set("Result", "chat");
    set("Template", "## Table");
    ui.click("Save");
    await vi.waitFor(() => expect(ui.save).toHaveBeenCalled());
    const saved = ui.file().actions[0];
    expect(saved).toMatchObject({ name: "Compare", result: "answer", input: "note" });
    expect(saved.recipe).toEqual({ inputs: [{ kind: "files", paths: ["b.md"] }, { kind: "view", viewId: "v1" }], output: { kind: "chat" }, template: "## Table" });
  });

  it("disables the file and view pickers without a folder", () => {
    const ui = setup({ version: 2, actions: [recipeAction("r1", "R1")] }, editorDeps({ folder: () => null }));
    clickIn(rowOf(ui.host, "R1"), "Edit");
    const kind = ui.host.querySelector<HTMLSelectElement>('[aria-label="Input kind"]')!;
    kind.value = "files"; kind.dispatchEvent(new Event("change"));
    expect([...ui.host.querySelectorAll("button")].find(b => b.textContent === "Add note…")!.disabled).toBe(true);
    expect(ui.host.textContent).toContain("Open a folder to choose notes.");
  });

  it("opens the editor that was asked for", () => {
    const ui = setup(mixed(), editorDeps({ takeEdit: () => ({ ...recipeAction("r1", "R1") }) }));
    expect(ui.host.querySelector<HTMLInputElement>('[aria-label="Name"]')!.value).toBe("R1");
  });

  it("brings the editor that was asked for into view once the folder's details load", async () => {
    vi.doMock("../recipes/host", () => ({ actionEditorDeps: () => editorDeps({ takeEdit: () => recipeAction("r1", "R1") }) }));
    const host = document.createElement("div"); document.body.append(host);
    renderActions(host, { getAISettings: () => DEFAULT_AI_SETTINGS, getClis: () => [], getModelsCache: () => ({}), onAISettingsChange: vi.fn(),
      actions: { getFile: mixed, hasError: () => false, save: vi.fn(), run: vi.fn(), openFile: vi.fn(), recipeHost: () => ({}) } } as unknown as ScreenDeps);
    await vi.waitFor(() => expect(document.activeElement).toBe(field(host, "Name")));
    host.remove(); vi.doUnmock("../recipes/host");
  });
});

describe("output path", () => {
  it("says why Save is off and refuses a path a run would refuse", () => {
    const ui = setup({ version: 2, actions: [] }, editorDeps());
    ui.click("＋ New action"); set(ui.host, "Result", "note");
    expect(field(ui.host, "Reads").value).toBe("note");
    const save = [...ui.host.querySelectorAll("button")].find(b => b.textContent === "Save")!;
    const reason = () => ui.host.querySelector(".st-action-problem")!.textContent;
    const path = (value: string) => { const input = ui.host.querySelector<HTMLInputElement>('[aria-label="Output path"]')!; input.value = value; input.dispatchEvent(new Event("input")); };
    expect(save.disabled).toBe(true);
    expect(reason()).toBe("Enter an output path.");
    for (const bad of ["a.txt", "a//b", "./x"]) { path(bad); expect(save.disabled, bad).toBe(true); expect(reason()).toBe("The output path must be a Markdown note inside this folder."); }
    path("out/{{title}}");
    expect(save.disabled).toBe(false);
    expect(reason()).toBe("");
  });
});
