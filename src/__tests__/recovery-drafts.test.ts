import { afterEach, describe, expect, it, vi } from "vitest";
const invoke = vi.hoisted(() => vi.fn(async (_command: string, _args?: { id?: string }) => undefined));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ confirm: vi.fn() }));
import { scheduleDraft, writeDraftNow } from "../recovery";

describe("scheduleDraft", () => {
  afterEach(() => { vi.useRealTimers(); invoke.mockClear(); });

  it("clears the restored draft once the tab's own draft is written", async () => {
    vi.useFakeTimers();
    scheduleDraft({ windowId: "main", tabId: "t1", path: null, name: "Untitled", contents: "newer", replacedDraftId: "uold" });
    await vi.runAllTimersAsync();
    const commands = invoke.mock.calls.map(([command, args]) => [command, args?.id ?? null]);
    expect(commands[0][0]).toBe("recovery_write_draft");
    expect(commands).toContainEqual(["recovery_clear_draft", "uold"]);
  });

  it("keeps the previous draft when a quit or transfer flush fails", async () => {
    const draft = { windowId: "main", tabId: "t1", path: null, name: "Untitled", contents: "newer", replacedDraftId: "uold" };
    invoke.mockRejectedValueOnce(new Error("write failed"));
    await expect(writeDraftNow(draft)).rejects.toThrow("write failed");
    expect(invoke.mock.calls.map(([command]) => command)).toEqual(["recovery_write_draft"]);
    await writeDraftNow(draft);
    expect(invoke.mock.calls[2]).toEqual(["recovery_clear_draft", { id: "uold" }]);
  });
});
