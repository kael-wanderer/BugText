/** Source Control in a window: whether it is offered for the open folder, and its panel wired to the window's tabs. */
import type { GuardDeps } from "../ai/agent-run-guard";
import { joinPath } from "../paths";
import { getState } from "../store";
import { findTabByPath } from "../windowops";
import { gitAction, gitCancel, gitDiff, gitRepo, gitStatus } from "./api";
import { gitCheckFailed, gitCheckFinished, gitCheckStarted, type GitAvailability } from "./availability";
import { gitRoots, runGitAction } from "./flow";
import { gitPaletteItems } from "./palette";
import { createGitPanel, type GitPanelControl } from "./panel";

type SourceControlDeps = {
  /** The sidebar button; hidden unless the open folder is a repository. */
  button: HTMLElement;
  host: HTMLElement;
  /** Recovery snapshots and disk checks for open tabs, shared with AI runs. */
  guard: GuardDeps;
  /** Settings ▸ Git ▸ Show Source Control. */
  enabled(): boolean;
  isActive(): boolean;
  /** Shows or hides the panel; the sidebar owns which panel is visible. */
  setActive(on: boolean): void;
  closeSettings(): void;
  activateTab(windowId: string, tabId: string): void;
  /** Saves the active tab. */
  save(): Promise<boolean>;
  openPath(path: string): Promise<unknown>;
};

export function createSourceControl(deps: SourceControlDeps) {
  // Changed only by setAvailability.
  let availability: GitAvailability = { kind: "off" };
  let generation = 0;

  const panel = createGitPanel(deps.host, {
    repo: gitRepo,
    status: async folder => {
      const status = await gitStatus(folder);
      if (folder === getState().folder) deps.button.classList.toggle("has-changes", status.total > 0);
      return status;
    },
    diff: gitDiff,
    action: req => runGitAction(req, gitRoots(req.folder, availability.kind === "repo" ? availability.info : null), {
      ...deps.guard,
      invoke: gitAction,
      save: saveOpenTab,
      confirmSave: count => panel.confirmSave(count),
      refresh: async () => {},
    }),
    cancel: gitCancel,
    openFile: (folder, path) => { void deps.openPath(joinPath(folder, path)); },
  });

  /** Saves an open tab through the normal save, then returns to the tab that was active. */
  async function saveOpenTab(path: string): Promise<boolean> {
    const found = findTabByPath(getState().windows, path);
    if (!found) return false;
    const oldWindow = getState().activeWindowId;
    const oldTab = getState().windows.find(w => w.id === oldWindow)?.activeTabId;
    deps.activateTab(found.windowId, found.tab.id);
    try { return await deps.save(); }
    finally {
      if (oldTab && getState().windows.some(w => w.id === oldWindow && w.tabs.some(t => t.id === oldTab))) deps.activateTab(oldWindow, oldTab);
    }
  }

  function setAvailability(next: GitAvailability): void {
    availability = next;
    const available = next.kind === "repo";
    deps.button.hidden = !available;
    // The panel never stays open without its button.
    if (!available) deps.setActive(false);
  }

  /** Checks the open folder again: after a folder change, a settings change or a failed check. */
  async function refreshAvailability(): Promise<void> {
    const folder = getState().folder, token = ++generation;
    if (!folder || !deps.enabled()) { setAvailability({ kind: "off" }); return; }
    setAvailability(gitCheckStarted(availability, folder));
    const current = (): boolean => token === generation && folder === getState().folder;
    try {
      const info = await gitRepo(folder);
      if (!current()) return;
      setAvailability(gitCheckFinished(folder, info));
      if (info.in_repo) panel.setFolder(folder);
    } catch {
      if (current()) setAvailability(gitCheckFailed(availability, folder));
    }
  }

  function refreshPanel(): void { void panel.refresh(); }

  function open(control: GitPanelControl): void {
    if (availability.kind !== "repo") return;
    deps.closeSettings();
    deps.setActive(true);
    panel.focus(control);
  }

  return {
    refreshAvailability,
    refreshPanel,
    /** Whether the panel may open: a repository, with the setting on. */
    offered: (): boolean => availability.kind === "repo" && deps.enabled(),
    folderChanged(): void { panel.setFolder(null); void refreshAvailability(); },
    windowFocused(): void {
      if (availability.kind === "repo") refreshPanel();
      // A failed repository check is retried when the window comes back.
      else if (availability.kind === "error") void refreshAvailability();
    },
    /** A file was written: its status may have changed when it is inside the open folder. */
    fileWritten(path: string): void {
      const folder = getState().folder;
      if (folder && path.startsWith(folder.replace(/[\\/]$/, "") + "/")) refreshPanel();
    },
    toggle(): void { deps.closeSettings(); deps.setActive(!deps.isActive()); },
    paletteItems: () => gitPaletteItems(availability.kind === "repo", open),
  };
}
