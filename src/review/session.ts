/** Where the owner was before the review queue took them away. In memory only, one per window and folder. */
import type { DocumentViewMode as ViewMode } from "../document-kind";

export type ReviewOrigin<Panel extends string = string> = {
  tabId: string; mode: ViewMode; panel: Panel; sidebar: boolean;
  /** Null for a document without text, such as a PDF: its own reading position is enough. */
  place: TextPlace | null;
};
export type TextPlace = { text: string; from: number; to: number; topLine: number };
export type OriginStatus = "none" | "ready" | "closed";

export type ReviewSessionDeps<Panel extends string> = {
  folder(): string | null;
  /** The document in front, or null when no tab is open. */
  capture(): ReviewOrigin<Panel> | null;
  isOpen(tabId: string): boolean;
  restore(origin: ReviewOrigin<Panel>): Promise<void>;
  changed(): void;
};

export function createReviewSession<Panel extends string>(deps: ReviewSessionDeps<Panel>) {
  type Session = { folder: string; origin: ReviewOrigin<Panel>; visited: Set<string>; jumping: string | null };
  let session: Session | null = null;
  const current = (): Session | null => {
    if (session && session.folder !== deps.folder()) session = null;
    return session;
  };
  return {
    status(): OriginStatus {
      const now = current();
      return !now ? "none" : deps.isOpen(now.origin.tabId) ? "ready" : "closed";
    },
    /** Opens a queued note. The first jump remembers where it started; later ones keep that place. */
    async jump<T>(path: string, open: () => Promise<T>): Promise<T> {
      const folder = deps.folder();
      if (!current() && folder) {
        const origin = deps.capture();
        if (origin) session = { folder, origin, visited: new Set(), jumping: null };
      }
      const mine = session;
      if (mine) mine.jumping = path;
      try { return await open(); } finally {
        if (mine?.jumping === path) mine.jumping = null;
        deps.changed();
      }
    },
    /** A tab came to the front. Anything but the queue's own notes ends the review detour. */
    activated(tabId: string, path: string | null): void {
      const now = current();
      if (!now) return;
      if (path !== null && path === now.jumping) { now.visited.add(tabId); return; }
      if (now.visited.has(tabId)) return;
      session = null;
      deps.changed();
    },
    /** Closing a reviewed note brings its neighbour forward; that is not leaving the review. */
    neighbour(tabId: string): void { current()?.visited.add(tabId); },
    /** False when the starting tab is gone; the session then stays so the panel can say so. */
    async back(): Promise<boolean> {
      const now = current();
      if (!now || !deps.isOpen(now.origin.tabId)) { deps.changed(); return false; }
      session = null;
      await deps.restore(now.origin);
      deps.changed();
      return true;
    },
    end(): void { if (session) { session = null; deps.changed(); } },
  };
}

/** The saved place in the text as it is now. Unchanged text keeps it exactly; otherwise the top line is found
 * again by its words, nearest first, and the cursor is where the editor carried it. */
export function placeIn(place: TextPlace, text: string, cursor: number): { from: number; to: number; topLine: number } {
  if (text === place.text) return { from: place.from, to: place.to, topLine: place.topLine };
  const before = place.text.split("\n"), now = text.split("\n");
  const at = Math.min(Math.max(1, place.topLine), before.length) - 1;
  let topLine = Math.min(at + 1, now.length);
  if (before[at].trim()) {
    let best = -1;
    now.forEach((line, index) => { if (line === before[at] && (best < 0 || Math.abs(index - at) < Math.abs(best - at))) best = index; });
    if (best >= 0) topLine = best + 1;
  }
  const caret = Math.min(Math.max(0, cursor), text.length);
  return { from: caret, to: caret, topLine };
}
