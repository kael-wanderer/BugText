// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
type Handler = (command: string, args: Record<string, unknown>) => unknown;
const native = vi.hoisted(() => ({ handle: (() => undefined) as (command: string, args: Record<string, unknown>) => unknown, calls: [] as string[] }));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (command: string, args: Record<string, unknown> = {}) => { native.calls.push(command); return native.handle(command, args); },
}));
vi.mock("@tauri-apps/plugin-dialog", () => ({ confirm: vi.fn() }));
import { cleanText } from "../clean-text";
import { getState, getWindow, setState } from "../store";
import { createTabMove } from "../tab-move";
import { createWindowActivity } from "../window-activity";
import { createPositionTracker } from "../workspaces/positions";

const tab = (id: string, extra = {}) => ({ id, path: null, name: `${id}.md`, dirty: true, pinned: false, ...extra }) as never;

function setup(kind: "simple" | "workspace" = "simple") {
  const texts = new Map([["t1", "unsaved"], ["t2", "other"]]);
  let revision = 1;
  const view = {
    editor: { revision: () => revision, getText: (id: string) => texts.get(id) ?? "", openState: (id: string, text: string) => { texts.set(id, text); }, closeState: (id: string) => { texts.delete(id); } },
    hasPdfOrganizer: () => false, captureReadingPosition() {}, renderPreview() {}, focus() {}, restoreReadingPosition: async () => {}, destroy() {},
  };
  const busy = vi.fn();
  const activity = createWindowActivity(busy);
  const closeEmptyWindow = vi.fn(async () => {});
  const pauseWorkspace = vi.fn();
  const move = createTabMove({
    activity, views: new Map([["main", view as never]]), windowKind: () => kind, windowLabel: "main",
    simpleModes: new Map(), recoveredDraftIds: new Map(), readingPositions: createPositionTracker(),
    pauseWorkspace, activateTab: vi.fn(), ensureSubWindow() {}, removeSplitter() {}, renderAll() {}, reportWindow() {}, persist() {}, closeEmptyWindow,
  });
  return { ...move, activity, busy, texts, closeEmptyWindow, pauseWorkspace, edit: () => { revision++; } };
}

/** Plays the native side and a destination that accepts; `on` can interfere at a command. */
function destination(on: Record<string, () => unknown> = {}) {
  let phase: string | null = "prepared";
  const handle: Handler = command => {
    if (command in on) { const result = on[command](); if (result !== undefined) return result; }
    if (command === "transfer_windows") return [{ label: "w2", title: "Project" }];
    if (command === "transfer_offer") return 7;
    if (command === "transfer_state") return phase;
    if (command === "transfer_commit") { phase = "installed"; return true; }
    return undefined;
  };
  native.handle = handle;
  return { vanish: () => { phase = null; } };
}

async function choose(): Promise<void> {
  await vi.waitFor(() => expect(document.querySelector("dialog button")).not.toBeNull());
  document.querySelector<HTMLButtonElement>("dialog button")!.click();
}

describe("moving a tab", () => {
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal ??= function () {};
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.dispatchEvent(new Event("close")); };
    native.calls = [];
    setState({ activeWindowId: "main", windows: [{ id: "main", tabs: [tab("t1"), tab("t2")], activeTabId: "t1", mode: "editor" }] });
  });
  afterEach(() => { document.body.replaceChildren(); });

  it("protects unsaved text before the destination gets it, then drops the source tab", async () => {
    const source = setup();
    destination();
    const moved = source.transferTab("main", "t1", "workspace");
    await choose(); await moved;
    expect(native.calls.indexOf("recovery_write_draft")).toBeGreaterThan(-1);
    expect(native.calls.indexOf("recovery_write_draft")).toBeLessThan(native.calls.indexOf("transfer_commit"));
    expect(native.calls).not.toContain("recovery_clear_draft");
    expect(getWindow("main")!.tabs.map(item => item.id)).toEqual(["t2"]);
    expect(source.activity.idle()).toBe(true);
    expect(source.busy.mock.calls).toEqual([[true], [false]]);
  });

  it("keeps the tab when its text changes while the draft is written", async () => {
    const source = setup();
    destination({ recovery_write_draft: () => { source.edit(); } });
    const moved = source.transferTab("main", "t1", "workspace");
    await choose(); await moved;
    expect(native.calls).not.toContain("transfer_commit");
    expect(getWindow("main")!.tabs.map(item => item.id)).toEqual(["t1", "t2"]);
    expect(source.texts.get("t1")).toBe("unsaved");
    expect(source.activity.idle()).toBe(true);
  });

  it("keeps the tab when the destination disappears before installing it", async () => {
    const source = setup();
    const target = destination({ transfer_commit: () => { target.vanish(); return true; } });
    const moved = source.transferTab("main", "t1", "workspace");
    await choose(); await moved;
    expect(getWindow("main")!.tabs).toHaveLength(2);
    expect(source.texts.get("t1")).toBe("unsaved");
  });

  it("closes a Simple window whose last tab moved away, but not a Workspace", async () => {
    for (const kind of ["simple", "workspace"] as const) {
      setState({ windows: [{ id: "main", tabs: [tab("t1")], activeTabId: "t1", mode: "editor" }] });
      const source = setup(kind);
      destination();
      const moved = source.transferTab("main", "t1", kind === "simple" ? "workspace" : "simple");
      await choose(); await moved;
      expect(source.closeEmptyWindow).toHaveBeenCalledTimes(kind === "simple" ? 1 : 0);
    }
  });

  const press = (label: string) => [...document.querySelectorAll("dialog button")].find(b => b.textContent === label)!.dispatchEvent(new MouseEvent("click"));
  const says = (text: string) => vi.waitFor(() => expect(document.querySelector("dialog")?.textContent).toContain(text));
  /** No Workspace is open until the chosen folder's window is ready. */
  function noWorkspace(on: Record<string, () => unknown> = {}) {
    let opened = false;
    return destination({
      transfer_windows: () => opened ? [{ label: "w9", title: "Cafe Website" }] : [], pick_folder: () => "/notes/Cafe Website",
      route_open_paths: () => { opened = true; }, workspace_folder_owner: () => opened ? "w9" : null, ...on,
    });
  }

  it("opens a chosen folder when no Workspace is open, then asks before moving", async () => {
    for (const [compare, pane] of [[false, "Main"], [true, "Sub"]] as const) {
      native.calls = [];
      setState({ windows: [{ id: "main", tabs: [tab("t1"), tab("t2")], activeTabId: "t1", mode: "editor" }] });
      const source = setup(); noWorkspace();
      const moved = source.transferTab("main", "t1", "workspace", compare);
      await says("No Workspace is open. Choose the project folder to open it."); await says("t1.md · Unsaved");
      press("Choose Folder…"); await says(`To Cafe Website / ${pane}`);
      expect(native.calls).not.toContain("transfer_offer");
      expect(native.calls).toContain("workspace_focus");
      press("Move tab"); await moved;
      expect(getWindow("main")!.tabs.map(item => item.id)).toEqual(["t2"]);
      expect(native.calls.filter(command => command === "transfer_commit")).toHaveLength(1);
    }
  });

  it("keeps the tab when the folder picker or the confirmation is cancelled", async () => {
    const source = setup();
    noWorkspace({ pick_folder: () => null });
    let moved = source.transferTab("main", "t1", "workspace");
    await says("No Workspace is open"); press("Choose Folder…"); await moved;
    noWorkspace();
    moved = source.transferTab("main", "t1", "workspace");
    await says("No Workspace is open"); press("Choose Folder…"); await says("To Cafe Website"); press("Cancel"); await moved;
    expect(native.calls).not.toContain("transfer_offer");
    expect(getWindow("main")!.tabs).toHaveLength(2); expect(source.texts.get("t1")).toBe("unsaved");
    expect(document.querySelector("dialog")).toBeNull();
  });

  it("offers Retry with a fresh look at the open windows", async () => {
    const source = setup();
    noWorkspace({ route_open_paths: () => { throw new Error("The folder is gone"); } });
    const moved = source.transferTab("main", "t1", "workspace");
    await says("No Workspace is open"); press("Choose Folder…"); await moved;
    expect(document.querySelector(".app-toast")!.textContent).toContain("The folder is gone");
    destination(); document.querySelector<HTMLButtonElement>(".app-toast button")!.click();
    await says("Project"); press("Project");
    await vi.waitFor(() => expect(getWindow("main")!.tabs).toHaveLength(1));
  });

  it("does nothing while the window is closing", async () => {
    const source = setup();
    source.activity.begin({ kind: "closing", attempt: "manual" });
    await source.transferTab("main", "t1", "workspace");
    expect(native.calls).toEqual([]);
  });

  it("puts a tab opened beside nothing into Main", () => {
    const target = setup("workspace");
    setState({ windows: [{ id: "main", tabs: [], activeTabId: null, mode: "editor" }] });
    expect(target.receivingPane(true)).toBe("main");
    target.stageTransferredTab(true, { tab: tab("t9"), text: "arrived", disk: null, mode: "editor" })(true);
    expect(getState().windows.map(pane => pane.id)).toEqual(["main"]); expect(getWindow("main")!.activeTabId).toBe("t9");
    expect(target.receivingPane(true)).toBe("sub"); expect(target.receivingPane(false)).toBe("main");
  });

  it("removes a received tab again when ownership is refused", () => {
    const target = setup("workspace");
    const before = getState().windows;
    const finish = target.stageTransferredTab(false, { tab: tab("t9"), text: "arrived", clean: "disk", disk: null, mode: "editor" });
    expect(getWindow("main")!.activeTabId).toBe("t9");
    expect(target.activity.current().kind).toBe("receiving");
    finish(false);
    expect(getState().windows).toEqual(before);
    expect(target.texts.has("t9")).toBe(false);
    expect(cleanText.get("t9")).toBeUndefined();
    expect(target.activity.idle()).toBe(true);
    expect(target.pauseWorkspace.mock.calls).toEqual([[true], [false]]);
  });
});
