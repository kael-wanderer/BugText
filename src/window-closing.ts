/** Closing this window, or quitting the app: every unsaved document reaches Recovery first. */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { isPdfFile } from "./document-kind";
import { pdfDraftIsDurable } from "./pdf-draft-store";
import { writeDraftNow } from "./recovery";
import { saveQueued } from "./save-binding";
import { getState, getWindow } from "./store";
import { showToast } from "./toast";
import type { WindowActivityState } from "./window-activity";
import type { WindowSessionState } from "./window-session";
import type { WindowView } from "./windowview";

type WindowClosingDeps = {
  activity: WindowActivityState;
  session: WindowSessionState;
  views: Map<string, WindowView>;
  recoveredDraftIds: Map<string, string>;
  flushWorkspace(): Promise<void>;
  /** The window is closing for good, not quitting: it should not reopen at launch. */
  forgetReopen(): Promise<void>;
  listenScoped: typeof listen;
};

export function connectWindowClosing(deps: WindowClosingDeps): void {
  const { activity, session, views, recoveredDraftIds, listenScoped } = deps;

  async function protectOpenDocuments(): Promise<void> {
    const tabs = getState().windows.flatMap(pane => pane.tabs.map(tab => ({ pane, tab })));
    if (tabs.some(({ tab }) => saveQueued(`tab:${tab.id}`) || (tab.path && saveQueued(tab.path)))) {
      throw new Error("A document is still saving. Try closing again once the save finishes.");
    }
    const pending = tabs.filter(({ tab }) => tab.dirty).map(({ pane, tab }) => {
      const editor = views.get(pane.id)!.editor;
      return { pane, tab, editor, revision: editor.revision(tab.id) };
    });
    for (const { pane, tab, editor } of pending) {
      if (isPdfFile(tab.path ?? tab.name)) {
        if (!tab.path || !(await pdfDraftIsDurable(tab.path))) throw new Error("Save the pending PDF edits before closing.");
        continue;
      }
      await writeDraftNow({ windowId: pane.id, tabId: tab.id, path: tab.path, name: tab.name,
        contents: editor.getText(tab.id), replacedDraftId: recoveredDraftIds.get(tab.id) });
    }
    await deps.flushWorkspace();
    await session.flush();
    const dirtyAfter = getState().windows.flatMap(pane => pane.tabs.filter(tab => tab.dirty));
    if (dirtyAfter.some(tab => !pending.some(saved => saved.tab.id === tab.id && saved.tab.path === tab.path)) ||
        pending.some(({ pane, tab, editor, revision }) =>
          !getWindow(pane.id)?.tabs.some(current => current.id === tab.id && current.path === tab.path) || editor.revision(tab.id) !== revision)) {
      throw new Error("A document changed while recovery was being saved. Try again.");
    }
  }

  let quitAttempt: { generation: number; release: () => void } | null = null;
  void listenScoped<number>("bugtext://before-quit", async ({ payload: generation }) => {
    const release = session.started() ? activity.begin({ kind: "closing", attempt: generation }) : null;
    if (!release) {
      await invoke("window_quit_ack", { generation, saved: false });
      return;
    }
    // Stays closing until the app quits or says the attempt was cancelled.
    const attempt = quitAttempt = { generation, release };
    try {
      await protectOpenDocuments();
      if (quitAttempt === attempt) await invoke("window_quit_ack", { generation, saved: true });
    } catch (error) {
      await invoke("window_quit_ack", { generation, saved: false }).catch(() => {});
      showToast(String(error), 9000);
    }
  });
  void listen<number>("bugtext://quit-cancelled", ({ payload }) => {
    if (quitAttempt?.generation !== payload) return;
    quitAttempt.release();
    quitAttempt = null;
    showToast("Quit paused. Your windows are still open. Try quitting again.");
  });
  void listenScoped("bugtext://close-document", async () => {
    const release = activity.begin({ kind: "closing", attempt: "manual" });
    if (!release) return;
    try {
      await protectOpenDocuments();
      await deps.forgetReopen();
      await session.end(() => invoke("finish_document_close"));
    } catch (error) {
      release();
      showToast(String(error), 9000);
    }
  });
}
