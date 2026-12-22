import { afterEach, describe, expect, it, vi } from "vitest";
const invoke = vi.hoisted(() => vi.fn(async (_command: string, _args?: { id?: string }) => undefined));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ confirm: vi.fn() }));
import { adoptDraft, clearDraft, releaseDraft, scheduleDraft, writeDraftNow } from "../recovery";
import { draftIdFor } from "../recovery-policy";

describe("scheduleDraft", () => {
  afterEach(() => { vi.useRealTimers(); invoke.mockClear(); });

  it("clears the restored draft once the tab's own draft is written", async () => {
    vi.useFakeTimers();
    scheduleDraft({ windowId: "main", tabId: "t1", path: null, name: "Untitled", contents: "newer", replacedDraftId: "uold" });
    await vi.runAllTimersAsync();
    const commands = invoke.mock.calls.map(([command, args]) => [command, args?.id ?? null]);
    expect(commands.map(([command]) => command)).toEqual(["recovery_set_aside_draft", "recovery_write_draft", "recovery_clear_draft"]);
    expect(commands).toContainEqual(["recovery_clear_draft", "uold"]);
  });

  it("keeps the previous draft when a quit or transfer flush fails", async () => {
    const draft = { windowId: "main", tabId: "t1", path: null, name: "Untitled", contents: "newer", replacedDraftId: "uold" };
    adoptDraft(draftIdFor(null, "t1"));
    invoke.mockRejectedValueOnce(new Error("write failed"));
    await expect(writeDraftNow(draft)).rejects.toThrow("write failed");
    expect(invoke.mock.calls.map(([command]) => command)).toEqual(["recovery_write_draft"]);
    await writeDraftNow(draft);
    expect(invoke.mock.calls[2]).toEqual(["recovery_clear_draft", { id: "uold" }]);
  });

  const note = { windowId: "main", tabId: "t9", path: "/note.md", name: "note.md", contents: "typed" };
  const commands = () => invoke.mock.calls.map(([command]) => command);

  it("sets a waiting draft aside once, before the first draft written here", async () => {
    await writeDraftNow(note);
    await writeDraftNow(note);
    expect(commands()).toEqual(["recovery_set_aside_draft", "recovery_write_draft", "recovery_write_draft"]);
    releaseDraft(draftIdFor(note.path, note.tabId));
  });

  it("saving a note leaves a waiting draft of it alone, and clears one written here", async () => {
    clearDraft(note.path, note.tabId);
    await new Promise(resolve => setTimeout(resolve));
    expect(commands()).toEqual([]);
    await writeDraftNow(note);
    clearDraft(note.path, note.tabId);
    await new Promise(resolve => setTimeout(resolve));
    expect(commands()).toEqual(["recovery_set_aside_draft", "recovery_write_draft", "recovery_clear_draft"]);
  });

  it("writes nothing when the waiting draft cannot be set aside", async () => {
    invoke.mockRejectedValueOnce(new Error("disk full"));
    await expect(writeDraftNow(note)).rejects.toThrow("disk full");
    expect(commands()).toEqual(["recovery_set_aside_draft"]);
  });
});
