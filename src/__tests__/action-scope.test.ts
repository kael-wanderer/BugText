// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderActionBar } from "../ai/action-bar";
import { actionLine, scopeChanged, scopeLine, shownScope } from "../ai/action-scope";
import { runnableActions, type RunnableAction } from "../ai/actions";
import { DEFAULT_AI_SETTINGS } from "../ai/aisettings";
import { streamChat } from "../ai/client";
import { runQuickAction, type QuickActionDeps } from "../ai/quick-actions";

vi.mock("../ai/client", () => ({ streamChat: vi.fn(async (_row, _settings, _messages, onChunk) => { onChunk("REVISED"); }) }));
const clis = [{ tool: "claude" as const, found: true, path: "/claude", version: "1", accounts: [], models: [] }];
const doc = (over = {}) => ({ path: "/n/Project plan.md", text: "x".repeat(2140), selection: "y".repeat(82), windowId: "main", tabId: "t1", from: 0, to: 82, ...over });
const actions = runnableActions(DEFAULT_AI_SETTINGS, []);
const rewrite = actions.find(a => a.name === "Rewrite")!, summarize = actions.find(a => a.name === "Summarize")!;

describe("what an action would send", () => {
  it("names the input with its length, the engine and the destination", () => {
    expect(scopeLine(doc())).toBe("Selected text · 82 characters");
    expect(scopeLine(doc({ selection: "  " }))).toBe("Project plan.md · 2,140 characters");
    expect(scopeLine(doc({ selection: "", text: " " }))).toBe("");
    expect(actionLine(rewrite, doc(), DEFAULT_AI_SETTINGS, clis)).toMatch(/^Selected text · 82 characters · .+ · Review edit in Project plan\.md$/);
    expect(actionLine(summarize, doc({ selection: "" }), DEFAULT_AI_SETTINGS, clis)).toMatch(/^Project plan\.md · 2,140 characters · .+ · Chat$/);
    expect(actionLine({ ...rewrite, input: "note" }, doc(), DEFAULT_AI_SETTINGS, clis)).toContain("2,140 characters");
    expect(actionLine(rewrite, doc({ text: "", selection: "" }), DEFAULT_AI_SETTINGS, [])).toBe("Nothing to send · No engine chosen · Review edit in Project plan.md");
  });
  it("tells the bar's owner which action is pointed at", () => {
    const host = document.createElement("div"); const point = vi.fn();
    renderActionBar(host, actions, vi.fn(), point);
    const button = host.querySelector("button")!;
    button.dispatchEvent(new Event("focus")); expect(point).toHaveBeenLastCalledWith(actions[0]);
    button.dispatchEvent(new Event("blur")); expect(point).toHaveBeenLastCalledWith(null);
  });
});

describe("a scope that changed before sending", () => {
  beforeEach(() => { vi.mocked(streamChat).mockClear(); });
  async function run(action: RunnableAction, shown: ReturnType<typeof doc>, now: ReturnType<typeof doc>) {
    const said: string[] = [];
    const deps: QuickActionDeps = { shown: shownScope(shown), getSettings: () => DEFAULT_AI_SETTINGS, getClis: () => clis, getDoc: () => now, reviewEdit: vi.fn(),
      appendBubble: (role, text) => { if (role === "system") said.push(text); return { textContent: "" }; }, getWorkingDir: () => null, makeAbort: () => new AbortController() };
    await runQuickAction(action, deps);
    return said;
  }
  it("never sends the whole note in place of a lost selection", async () => {
    expect(await run(rewrite, doc(), doc({ selection: "" }))).toEqual(["The selection is gone, so nothing was sent. Run Rewrite again to send the whole note (2,140 characters)."]);
    expect(await run(rewrite, doc(), doc({ tabId: "t2", path: "/n/b.md" }))).toEqual(["Another note is open now, so nothing was sent. Run Rewrite again to use b.md."]);
    expect(streamChat).not.toHaveBeenCalled();
  });
  it("runs in one step when the scope is the one shown", async () => {
    await run(rewrite, doc(), doc()); await run(rewrite, doc({ selection: "" }), doc({ selection: "" }));
    expect(streamChat).toHaveBeenCalledTimes(2);
    expect(scopeChanged({ ...rewrite, input: "note" }, shownScope(doc()), doc({ selection: "" }))).toBeNull();
  });
});
