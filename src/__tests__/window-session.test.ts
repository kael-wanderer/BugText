import { beforeEach, describe, expect, it, vi } from "vitest";
const invoke = vi.hoisted(() => vi.fn(async (_command: string, _args?: unknown) => undefined));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
import { freshState } from "../state";
import { createWindowActivity } from "../window-activity";
import { createWindowSession } from "../window-session";

function setup(files: string[] = ["/a.md"]) {
  const activity = createWindowActivity(() => {});
  const ui = freshState();
  ui.windows[0].files = files.map(path => ({ path }));
  const session = createWindowSession({ activity, kind: () => "simple", capture: () => ui, changed: () => {} });
  return { activity, session };
}
const commands = () => invoke.mock.calls.map(([command]) => command);

describe("window session", () => {
  beforeEach(() => { invoke.mockReset(); invoke.mockResolvedValue(undefined); });

  it("writes nothing while starting or while a tab is arriving", async () => {
    const { activity, session } = setup();
    await session.flush();
    session.ready();
    const release = activity.begin({ kind: "receiving" })!;
    await session.flush();
    expect(commands()).toEqual([]);
    release();
    await session.flush();
    expect(commands()).toEqual(["window_session_save"]);
  });

  it("forgets a Simple window without documents", async () => {
    const { session } = setup([]);
    session.ready();
    await session.flush();
    expect(commands()).toEqual(["window_session_remove"]);
  });

  it("stops saving once ended, and resumes when the window could not close", async () => {
    const { session } = setup();
    session.ready();
    await session.end(async () => {});
    await session.flush();
    expect(commands()).toEqual(["window_session_remove"]);
    await expect(session.end(async () => { throw new Error("refused"); })).rejects.toThrow("refused");
    await session.flush();
    expect(commands().slice(-1)).toEqual(["window_session_save"]);
  });
});

describe("window activity", () => {
  it("allows one activity at a time, and only its own release ends it", () => {
    const { activity } = setup();
    const first = activity.begin({ kind: "moving", tabId: "t1" })!;
    expect(activity.begin({ kind: "closing", attempt: 1 })).toBeNull();
    expect([activity.moving("t1"), activity.moving("t2")]).toEqual([true, false]);
    first();
    activity.begin({ kind: "closing", attempt: 2 });
    first();
    expect(activity.current()).toEqual({ kind: "closing", attempt: 2 });
  });
});
