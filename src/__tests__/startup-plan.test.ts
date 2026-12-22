import { describe, expect, it, vi } from "vitest";
import { freshState } from "../state";
import { planStartup } from "../startup-plan";
import type { Launch } from "../window-opening";
import type { WindowSession } from "../window-sessions";
import type { Workspace } from "../workspaces/store";

const all = { restoreSession: true, reopenWorkspaceWindows: true, restoreSimpleWindows: true };
const session = (id: string, kind: "simple" | "workspace", focusedAt: number, extra = {}): WindowSession => {
  const ui = { ...freshState(), ...(kind === "workspace" ? { folder: `/${id}` } : {}), ...extra };
  ui.windows[0].files = [{ path: `/${id}/a.md` }];
  return { id, kind, focusedAt, ui };
};
const named = (id: string, folder: string, openedAt: number) => ({ id, name: id, folder, openedAt }) as unknown as Workspace;
const file = (path: string) => ({ path, folder: false });
const dir = (path: string) => ({ path, folder: true });

function plan(options: {
  items?: Launch["items"]; late?: Launch["items"]; sessions?: WindowSession[]; workspaces?: Workspace[]; reopen?: string[];
  primary?: boolean; settings?: typeof all; folder?: string; workspace?: string; handoff?: string; reload?: "first" | "repeated"; errors?: string[];
  readSessions?: () => Promise<WindowSession[]>; warn?: (message: string) => void;
} = {}) {
  const items = options.items ?? [];
  return planStartup({
    primary: options.primary ?? true,
    settings: () => options.settings ?? all,
    launch: async seal => ({ items: seal ? [...items, ...(options.late ?? [])] : items, errors: options.errors ?? [] }),
    takeFolder: async () => options.folder ?? null,
    takeWorkspace: async () => options.workspace ?? null,
    takeSession: async () => options.handoff
      ? { id: options.handoff, reloaded: !!options.reload, repeated: options.reload === "repeated" } : null,
    migrateLegacy: async () => {},
    readSessions: options.readSessions ?? (async () => options.sessions ?? []),
    readWorkspaces: async () => ({ version: 1, workspaces: options.workspaces ?? [], reopen: options.reopen ?? [] }) as never,
    warn: options.warn ?? (() => {}),
  });
}

describe("startup plan", () => {
  it("shows an empty Simple window when there is nothing to open or restore", async () => {
    expect(await plan()).toMatchObject({ kind: "simple", start: { kind: "empty" }, sessionId: null, otherSessions: [] });
  });

  it("opens only what was asked for, never last time's windows", async () => {
    const result = await plan({ items: [file("/x.pdf"), dir("/p")], sessions: [session("old", "workspace", 9)], reopen: ["n"] });
    expect(result).toMatchObject({ kind: "simple", start: { kind: "empty" }, files: ["/x.pdf"], otherFolders: ["/p"], otherSessions: [], otherWorkspaces: [] });
  });

  it("treats a file that arrives while sessions are read as an explicit launch", async () => {
    const result = await plan({ late: [file("/x.md")], sessions: [session("old", "workspace", 9)] });
    expect(result).toMatchObject({ kind: "simple", start: { kind: "empty" }, files: ["/x.md"], otherSessions: [] });
  });

  it("restores the first eligible session and leaves the rest to other windows", async () => {
    const result = await plan({ sessions: [session("s", "simple", 9), session("w", "workspace", 5)] });
    expect(result).toMatchObject({ kind: "workspace", sessionId: "w", start: { kind: "layout" }, focusAfterRestore: false });
    expect(result.otherSessions.map(item => item.id)).toEqual(["s"]);
    expect((await plan({ sessions: [session("w", "workspace", 9), session("s", "simple", 5)] })).focusAfterRestore).toBe(true);
  });

  it("restores a lone Simple session as a Simple window", async () => {
    expect(await plan({ sessions: [session("s", "simple", 1)] })).toMatchObject({ kind: "simple", sessionId: "s", start: { kind: "layout" } });
  });

  it("opens a folder in its most recent named workspace and continues that session", async () => {
    const result = await plan({
      items: [dir("/p"), dir("/q")], workspaces: [named("older", "/p", 1), named("newer", "/p", 2)],
      sessions: [session("s", "workspace", 1, { folder: "/p", activeWorkspaceId: "newer" })],
    });
    expect(result).toMatchObject({ kind: "workspace", sessionId: "s", start: { kind: "folder", path: "/p", workspace: { id: "newer" } }, otherFolders: ["/q"] });
  });

  it("opens an unnamed folder with its saved layout", async () => {
    const saved = session("p", "workspace", 1);
    expect(await plan({ folder: "/p", primary: false, sessions: [saved] })).toMatchObject({ sessionId: "p", start: { kind: "folder", path: "/p", ui: saved.ui } });
  });

  it("does not reopen a named workspace that a session already restores", async () => {
    const result = await plan({ sessions: [session("w", "workspace", 1, { activeWorkspaceId: "a" })], reopen: ["a", "b"] });
    expect(result.otherWorkspaces).toEqual(["b"]);
    expect(await plan({ reopen: ["b"] })).toMatchObject({ kind: "workspace", start: { kind: "workspace", id: "b" } });
  });

  it("gives a secondary window only its handed-over session", async () => {
    const result = await plan({ primary: false, handoff: "s", sessions: [session("w", "workspace", 9), session("s", "simple", 1)] });
    expect(result).toMatchObject({ kind: "simple", sessionId: "s", otherSessions: [], otherWorkspaces: [] });
  });

  it("starts empty and says so when the layouts cannot be read", async () => {
    const warn = vi.fn();
    const result = await plan({ readSessions: async () => { throw new Error("disk"); }, warn });
    expect(result.start.kind).toBe("empty");
    expect(warn).toHaveBeenCalledWith("Window layouts could not be read.");
  });

  it("gives a reloaded first window its own session back and opens no other window", async () => {
    const sessions = [session("w", "workspace", 9), session("s", "simple", 5)];
    const result = await plan({ handoff: "s", reload: "first", sessions, reopen: ["n"], workspaces: [named("n", "/n", 1)] });
    expect(result).toMatchObject({ kind: "simple", sessionId: "s", start: { kind: "layout" }, reload: "restored" });
    expect(result.otherSessions).toEqual([]);
    expect(result.otherWorkspaces).toEqual([]);
  });

  it("starts empty when the window stops again right after a reload, and leaves the saved session alone", async () => {
    const result = await plan({ handoff: "s", reload: "repeated", sessions: [session("s", "simple", 5)], reopen: ["n"], workspaces: [named("n", "/n", 1)] });
    expect(result).toMatchObject({ kind: "simple", sessionId: null, start: { kind: "empty" }, reload: "repeated", otherSessions: [], otherWorkspaces: [] });
  });

  it("does not call a session handed to a new window a reload", async () => {
    expect((await plan({ primary: false, handoff: "s", sessions: [session("s", "simple", 5)] })).reload).toBeNull();
  });
});
