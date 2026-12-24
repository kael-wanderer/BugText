import { invoke } from "@tauri-apps/api/core";
import { migrateSessionWindows, type UIState } from "./state";
import type { WindowKind } from "./window-opening";

export type WindowSession = { id: string; kind: WindowKind; focusedAt: number; ui: UIState };

export function sessionKind(ui: UIState): WindowKind {
  return ui.activeWorkspaceId || ui.folder ? "workspace" : "simple";
}

/** A Simple window has no lasting AI panel: it starts closed and an AI command opens it. */
export function startingUi(kind: WindowKind, ui: UIState): UIState {
  return { ...ui, aiVisible: kind !== "simple" && ui.aiVisible };
}

export function hasDocuments(ui: UIState): boolean {
  return ui.windows.some(pane => pane.files.length > 0);
}

export async function readWindowSessions(): Promise<WindowSession[]> {
  const sessions = await invoke<WindowSession[]>("window_sessions_read");
  return sessions
    .filter(value => value.ui && Array.isArray(value.ui.windows) && Number.isFinite(value.focusedAt))
    .map(value => ({ ...value, ui: { ...value.ui, windows: migrateSessionWindows(value.ui.windows) } }))
    .sort((a, b) => b.focusedAt - a.focusedAt);
}

export function saveWindowSession(session: WindowSession): Promise<void> {
  return invoke("window_session_save", { session });
}

export function removeWindowSession(id: string): Promise<void> {
  return invoke("window_session_remove", { id });
}

export function migrateWindowSession(legacy: UIState): Promise<void> {
  const kind = sessionKind(legacy);
  const session = kind === "workspace" || hasDocuments(legacy) ? { id: "legacy", kind, focusedAt: 0, ui: legacy } : null;
  return invoke("window_session_migrate", { session });
}

export function eligibleSessions(sessions: WindowSession[], preferences: {
  restoreSession: boolean; reopenWorkspaceWindows: boolean; restoreSimpleWindows: boolean;
}): WindowSession[] {
  const workspaces = preferences.restoreSession ? sessions.filter(session => session.kind === "workspace") : [];
  const simple = preferences.restoreSimpleWindows ? sessions.filter(session => session.kind === "simple" && hasDocuments(session.ui)) : [];
  return [...(preferences.reopenWorkspaceWindows ? workspaces : workspaces.slice(0, 1)), ...simple];
}
