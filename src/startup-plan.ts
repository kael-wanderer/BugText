/** Decides what a new window shows: what it was asked to open, or what it had last time. */
import type { Settings } from "./settings";
import type { UIState } from "./state";
import type { Launch, WindowKind } from "./window-opening";
import { eligibleSessions, type WindowSession } from "./window-sessions";
import type { Workspace, loadWorkspaces } from "./workspaces/store";

type WorkspaceFile = Awaited<ReturnType<typeof loadWorkspaces>>["file"];

/** The saved session a window should show, and whether its page is starting again after it stopped. */
export type SessionHandoff = { id: string; reloaded: boolean; repeated: boolean };

export type StartupPlan = {
  kind: WindowKind;
  /** The saved session this window continues, if any. */
  sessionId: string | null;
  start:
    | { kind: "empty" }
    | { kind: "layout"; ui: UIState }
    | { kind: "workspace"; id: string }
    /** A folder reopens its named workspace or its saved layout when it has one. */
    | { kind: "folder"; path: string; workspace?: Workspace; ui?: UIState };
  workspaceFile: WorkspaceFile;
  files: string[];
  errors: string[];
  otherFolders: string[];
  otherWorkspaces: string[];
  otherSessions: WindowSession[];
  /** This window was the last one used, so it comes back to the front after the others open. */
  focusAfterRestore: boolean;
  /** Set when the page stopped and started again; `repeated` leaves the documents closed, as one may be the cause. */
  reload: "restored" | "repeated" | null;
};

type StartupDeps = {
  primary: boolean;
  settings(): Pick<Settings, "restoreSession" | "reopenWorkspaceWindows" | "restoreSimpleWindows">;
  /** `seal` ends the launch: later opens arrive as routed documents instead. */
  launch(seal: boolean): Promise<Launch>;
  takeFolder(): Promise<string | null>;
  takeWorkspace(): Promise<string | null>;
  takeSession(): Promise<SessionHandoff | null>;
  migrateLegacy(): Promise<void>;
  readSessions(): Promise<WindowSession[]>;
  readWorkspaces(): Promise<WorkspaceFile>;
  warn(message: string): void;
};

export async function planStartup(deps: StartupDeps): Promise<StartupPlan> {
  const { primary } = deps;
  const launch = (seal: boolean): Promise<Launch> => deps.launch(seal).catch(() => ({ items: [], errors: [] }));
  const preview = await launch(false);
  const pendingFolder = await deps.takeFolder().catch(() => null);
  const pendingWorkspace = await deps.takeWorkspace().catch(() => null);
  const isExplicit = (value: Launch) => value.items.length > 0 || value.errors.length > 0 || !!pendingFolder || !!pendingWorkspace;
  const handoff = await deps.takeSession().catch(() => null);
  if (primary) await deps.migrateLegacy().catch(() => deps.warn("The previous window session could not be migrated."));

  const readSessions = () => deps.readSessions().catch(() => { deps.warn("Window layouts could not be read."); return []; });
  const previewHasFolder = preview.items.some(item => item.folder);
  let sessions = handoff || pendingFolder || previewHasFolder || (!isExplicit(preview) && primary) ? await readSessions() : [];
  // Files can still arrive while the sessions are read, so the launch is sealed only now.
  const launched = await launch(true);
  const explicit = isExplicit(launched);
  if (!sessions.length && !previewHasFolder && launched.items.some(item => item.folder)) sessions = await readSessions();

  const settings = deps.settings();
  const eligible = !explicit && !handoff && primary ? eligibleSessions(sessions, settings) : [];
  const restoring = !handoff ? eligible.shift()
    : handoff.repeated ? undefined : sessions.find(session => session.id === handoff.id);
  const files = launched.items.filter(item => !item.folder).map(item => item.path);
  const folders = launched.items.filter(item => item.folder).map(item => item.path);
  const folder = pendingFolder ?? (!files.length ? folders.shift() : undefined);
  const reopenNamed = !explicit && !handoff && primary && settings.restoreSession && settings.reopenWorkspaceWindows;
  const workspaceFile = restoring?.kind === "workspace" || pendingWorkspace || folder || reopenNamed ? await deps.readWorkspaces() : null;

  const restoredNamed = new Set([restoring, ...eligible].map(session => session?.kind === "workspace" ? session.ui.activeWorkspaceId : null));
  const named = reopenNamed ? (workspaceFile?.reopen ?? []).filter(id => !restoredNamed.has(id)) : [];
  const workspaceId = pendingWorkspace ?? (!restoring ? named[0] : undefined);

  let sessionId = restoring?.id ?? null;
  let start: StartupPlan["start"] = { kind: "empty" };
  if (restoring?.kind === "workspace") start = { kind: "layout", ui: restoring.ui };
  else if (workspaceId) start = { kind: "workspace", id: workspaceId };
  else if (folder) {
    const workspace = (workspaceFile?.workspaces ?? []).filter(item => item.folder === folder)
      .sort((left, right) => right.openedAt - left.openedAt)[0];
    const saved = workspace
      ? sessions.find(session => session.ui.activeWorkspaceId === workspace.id)
      : sessions.find(session => session.kind === "workspace" && !session.ui.activeWorkspaceId && session.ui.folder === folder);
    if (saved) sessionId = saved.id;
    start = { kind: "folder", path: folder, workspace, ui: workspace ? undefined : saved?.ui };
  } else if (restoring) start = { kind: "layout", ui: restoring.ui };

  return {
    kind: folder || workspaceId || restoring?.kind === "workspace" ? "workspace" : "simple",
    sessionId, start, workspaceFile, files,
    errors: launched.errors,
    otherFolders: folders,
    otherWorkspaces: named,
    otherSessions: eligible,
    focusAfterRestore: !!restoring && eligible.length > 0 && eligible.every(session => session.focusedAt <= restoring.focusedAt),
    reload: !handoff?.reloaded ? null : handoff.repeated ? "repeated" : "restored",
  };
}
