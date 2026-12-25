/** Moves an open tab to another native window, and installs one arriving here. */
import { invoke } from "@tauri-apps/api/core";
import { cleanText } from "./clean-text";
import { fileLanguageInfo, isPdfFile } from "./document-kind";
import { adoptDraft, forgetStat, hasDiskChanged, readRecordedStat, releaseDraft, restoreRecordedStat, writeDraftNow } from "./recovery";
import { draftIdFor } from "./recovery-policy";
import { saveQueued } from "./save-binding";
import type { ViewMode } from "./state";
import { getState, getWindow, patchWindow, setState } from "./store";
import { isVirtualTab, nextActiveAfterClose } from "./tabops";
import { chooseTransferWindow, handOffTab, type TransferDocument } from "./tab-transfer";
import { showToast } from "./toast";
import type { WindowActivityState } from "./window-activity";
import type { WindowKind } from "./window-opening";
import type { WindowView } from "./windowview";
import type { createPositionTracker } from "./workspaces/positions";

type TabMoveDeps = {
  activity: WindowActivityState;
  views: Map<string, WindowView>;
  windowKind(): WindowKind;
  windowLabel: string;
  simpleModes: Map<string, ViewMode>;
  recoveredDraftIds: Map<string, string>;
  readingPositions: ReturnType<typeof createPositionTracker>;
  pauseWorkspace(paused: boolean): void;
  activateTab(windowId: string, tabId: string, recordNavigation?: boolean, organizerAccepted?: boolean): void;
  ensureSubWindow(): void;
  removeSplitter(): void;
  renderAll(): void;
  reportWindow(): void;
  persist(): void;
  /** Ends this window's session and closes it, after its last tab moved away. */
  closeEmptyWindow(): Promise<void>;
};

export function createTabMove(deps: TabMoveDeps) {
  const { views, simpleModes, recoveredDraftIds, readingPositions, pauseWorkspace,
    activateTab, ensureSubWindow, removeSplitter, renderAll, reportWindow } = deps;

  async function transferTab(windowId: string, tabId: string, kind: WindowKind, compare = false): Promise<void> {
    const tab = getWindow(windowId)?.tabs.find(item => item.id === tabId);
    const view = views.get(windowId);
    if (!tab || !view || isVirtualTab(tab) || !deps.activity.idle()) return;
    if (tab.dirty && isPdfFile(tab.path ?? tab.name) || view.hasPdfOrganizer() || saveQueued(`tab:${tabId}`) || (tab.path && saveQueued(tab.path))) {
      showToast("Finish the current save or PDF edit before moving this tab.");
      return;
    }
    let release: (() => void) | null = null;
    try {
      const destination = await chooseTransferWindow({ kind, compare, name: tab.name, path: tab.path, dirty: tab.dirty, source: deps.windowLabel });
      if (!destination || !deps.activity.idle()) return;
      const pane = getWindow(windowId);
      const live = pane?.tabs.find(item => item.id === tabId);
      if (!live || !pane || live.path !== tab.path || saveQueued(`tab:${tabId}`) || (live.path && saveQueued(live.path)) || view.hasPdfOrganizer() ||
          (live.dirty && isPdfFile(live.path ?? live.name))) throw new Error("The document changed. Try moving it again.");
      const revision = view.editor.revision(tabId);
      const stillCurrent = () => {
        const current = getWindow(windowId)?.tabs.find(item => item.id === tabId);
        return current?.path === live.path && current.dirty === live.dirty && view.editor.revision(tabId) === revision && !saveQueued(`tab:${tabId}`) && !(live.path && saveQueued(live.path));
      };
      release = deps.activity.begin({ kind: "moving", tabId });
      await handOffTab(destination, compare, live.path, async () => {
        if (live.path && await hasDiskChanged(live.path)) throw new Error("Resolve the changed file on disk before moving this tab.");
        view.captureReadingPosition();
        const text = view.editor.getText(tabId);
        if (live.dirty) {
          await writeDraftNow({ windowId, tabId, path: live.path, name: live.name,
            contents: text, replacedDraftId: recoveredDraftIds.get(tabId) });
        }
        return { tab: live, text, clean: cleanText.get(tabId), disk: live.path ? await readRecordedStat(live.path) : null,
          recoveredId: recoveredDraftIds.get(tabId), position: readingPositions.get(tabId), mode: simpleModes.get(tabId) ?? pane.mode };
      }, stillCurrent);
      const source = getWindow(windowId);
      if (!source) return;
      const next = nextActiveAfterClose(source.tabs, tabId, source.activeTabId);
      patchWindow(windowId, { tabs: source.tabs.filter(item => item.id !== tabId), activeTabId: next });
      view.editor.closeState(tabId);
      cleanText.forget(tabId);
      readingPositions.forget(tabId);
      simpleModes.delete(tabId);
      recoveredDraftIds.delete(tabId);
      if (live.path) forgetStat(live.path);
      releaseDraft(draftIdFor(live.path, tabId));
      if (next) activateTab(windowId, next);
      else { view.renderPreview(""); renderAll(); }
      reportWindow();
      if (deps.windowKind() === "simple" && !getState().windows.some(pane => pane.tabs.length)) {
        await deps.closeEmptyWindow();
      }
    } catch (error) {
      // Retry looks the windows up again: the one that failed may be gone.
      showToast(error instanceof Error ? error.message : String(error), 9000, { label: "Retry", run: () => void transferTab(windowId, tabId, kind, compare) });
    } finally {
      release?.();
    }
  }

  /** Where an arriving tab goes. Sub needs a document in Main to sit beside; without one the tab goes to Main. */
  const receivingPane = (compare: boolean): "main" | "sub" => compare && getWindow("main")?.activeTabId ? "sub" : "main";

  function stageTransferredTab(compare: boolean, doc: TransferDocument): (keep: boolean) => void {
    const windowId = receivingPane(compare);
    const previousWindow = getState().activeWindowId;
    const previousPane = getWindow(windowId);
    const tab = doc.tab;
    const release = deps.activity.begin({ kind: "receiving" });
    if (!release) throw new Error("This window is busy.");
    pauseWorkspace(true);

    function finish(keep: boolean): void {
      release?.();
      pauseWorkspace(false);
      if (keep) {
        if (tab.dirty) adoptDraft(draftIdFor(tab.path, tab.id));
        deps.persist();
        views.get(windowId)?.focus();
        void views.get(windowId)?.restoreReadingPosition();
        reportWindow();
        void invoke("workspace_focus", { label: deps.windowLabel }).catch(() => {});
        return;
      }
      const view = views.get(windowId);
      if (view) view.editor.closeState(tab.id);
      cleanText.forget(tab.id);
      recoveredDraftIds.delete(tab.id);
      readingPositions.forget(tab.id);
      simpleModes.delete(tab.id);
      if (tab.path) forgetStat(tab.path);
      if (previousPane) {
        patchWindow(windowId, previousPane);
      } else if (view) {
        view.destroy();
        views.delete(windowId);
        setState({ windows: getState().windows.filter(pane => pane.id !== windowId) });
        removeSplitter();
      }
      const active = getWindow(previousWindow)?.activeTabId;
      if (active) activateTab(previousWindow, active, false, true);
      else { setState({ activeWindowId: previousWindow }); renderAll(); }
    }

    try {
      if (windowId === "sub") ensureSubWindow();
      const pane = getWindow(windowId)!;
      views.get(windowId)!.editor.openState(tab.id, doc.text, fileLanguageInfo(tab.path ?? tab.name).editor);
      if (doc.clean !== undefined) cleanText.set(tab.id, doc.clean);
      if (doc.recoveredId) recoveredDraftIds.set(tab.id, doc.recoveredId);
      if (tab.path) restoreRecordedStat(tab.path, doc.disk);
      if (doc.position) readingPositions.remember(tab.id, doc.position);
      if (deps.windowKind() === "simple") simpleModes.set(tab.id, doc.mode);
      patchWindow(windowId, { tabs: [...pane.tabs, tab], activeTabId: tab.id, mode: doc.mode });
      activateTab(windowId, tab.id, false, true);
      return finish;
    } catch (error) {
      finish(false);
      throw error;
    }
  }

  return { transferTab, receivingPane, stageTransferredTab };
}
