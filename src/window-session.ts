/** This native window's entry in window-sessions.json: when it is written, and when it ends. */
import { runSerialized } from "./save-binding";
import type { UIState } from "./state";
import type { WindowActivityState } from "./window-activity";
import type { WindowKind } from "./window-opening";
import { hasDocuments, removeWindowSession, saveWindowSession } from "./window-sessions";

type WindowSessionDeps = {
  activity: WindowActivityState;
  kind(): WindowKind;
  /** The window's current layout, ready to store. */
  capture(): UIState;
  /** Something worth saving changed, whether or not this session is ready to be written. */
  changed(): void;
};

export type WindowSessionState = ReturnType<typeof createWindowSession>;

export function createWindowSession(deps: WindowSessionDeps) {
  // Nothing is written while starting: a half-restored layout would replace the saved one.
  let phase: "starting" | "ready" | "closed" = "starting";
  let id: string = crypto.randomUUID();
  let focusedAt = Date.now();
  let timer: number | undefined;

  // A tab that is still being installed may be rolled back, so it is not saved yet.
  const receiving = (): boolean => deps.activity.current().kind === "receiving";

  async function flush(): Promise<void> {
    if (phase !== "ready" || receiving()) return;
    const session = { id, kind: deps.kind(), focusedAt, ui: deps.capture() };
    await runSerialized("window-session", () => session.kind === "simple" && !hasDocuments(session.ui)
      ? removeWindowSession(session.id) : saveWindowSession(session));
  }

  return {
    flush,
    started: (): boolean => phase !== "starting",
    ready(): void { phase = "ready"; },
    id: (): string => id,
    /** Continues a saved session instead of starting a new one. */
    resume(savedId: string): void { id = savedId; },
    focused(): void { focusedAt = Date.now(); },
    persist(): void {
      if (receiving()) return;
      deps.changed();
      if (phase === "starting") return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { void flush().catch(() => {}); }, 300);
    },
    /** Forgets this session and closes the window; it goes on being saved if either fails. */
    async end(closeWindow: () => Promise<void>): Promise<void> {
      phase = "closed";
      try {
        await runSerialized("window-session", () => removeWindowSession(id));
        await closeWindow();
      } catch (error) {
        phase = "ready";
        throw error;
      }
    },
  };
}
