/**
 * What this window is doing with its documents as a whole. While it is not idle the
 * documents must not change: the page is inert, and code that edits without the
 * page (MCP, menus, saves) asks here first.
 */
export type WindowActivity =
  | { kind: "idle" }
  | { kind: "moving"; tabId: string }
  | { kind: "receiving" }
  /** A number is the quit attempt this window is answering. */
  | { kind: "closing"; attempt: "manual" | number };

export type WindowActivityState = ReturnType<typeof createWindowActivity>;

export function createWindowActivity(onBusy: (busy: boolean) => void) {
  const idle: WindowActivity = { kind: "idle" };
  let current: WindowActivity = idle;
  return {
    current: (): WindowActivity => current,
    idle: (): boolean => current === idle,
    moving: (tabId: string): boolean => current.kind === "moving" && current.tabId === tabId,
    /** Starts an activity, or returns null when another one is running. The result ends this one only. */
    begin(next: Exclude<WindowActivity, { kind: "idle" }>): (() => void) | null {
      if (current !== idle) return null;
      current = next;
      onBusy(true);
      return () => {
        if (current !== next) return;
        current = idle;
        onBusy(false);
      };
    },
  };
}
