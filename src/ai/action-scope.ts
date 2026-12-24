/** What an action would send now, said before it runs and checked again when it does. */
import { actionEngine, type RunnableAction } from "./actions";
import type { AISettings } from "./aisettings";
import { engineLabel, type CliInfo } from "./engines";

type Doc = { path?: string | null; text: string; selection: string; tabId: string };
/** The scope an action was started with: the tab, and whether it was the whole note. */
export type ShownScope = { tabId: string; whole: boolean };

const characters = (n: number): string => `${n.toLocaleString("en-US")} ${n === 1 ? "character" : "characters"}`;
const nameOf = (doc: Doc): string => doc.path?.split(/[\\/]/).pop() || "Untitled";

export function shownScope(doc: Doc): ShownScope { return { tabId: doc.tabId, whole: !doc.selection.trim() }; }

/** "Selected text · 82 characters", or the note by name. Empty when there is nothing to send. */
export function scopeLine(doc: Doc, wholeNote = false): string {
  if (!wholeNote && doc.selection.trim()) return `Selected text · ${characters(doc.selection.length)}`;
  return doc.text.trim() ? `${nameOf(doc)} · ${characters(doc.text.length)}` : "";
}

/** One action's input, engine and destination. */
export function actionLine(action: RunnableAction, doc: Doc, settings: AISettings, clis: CliInfo[]): string {
  const row = actionEngine(action, settings, clis);
  return [
    scopeLine(doc, action.input === "note") || "Nothing to send",
    row.engine.kind === "none" ? "No engine chosen" : engineLabel(row, settings),
    action.result === "edit" ? `Review edit in ${nameOf(doc)}` : "Chat",
  ].join(" · ");
}

/** Why an action must not run on `doc` although it was started from `shown`; null when nothing important changed. */
export function scopeChanged(action: RunnableAction, shown: ShownScope, doc: Doc): string | null {
  if (shown.tabId !== doc.tabId) return `Another note is open now, so nothing was sent. Run ${action.name} again to use ${nameOf(doc)}.`;
  if (action.input === "note" || shown.whole || doc.selection.trim()) return null;
  return `The selection is gone, so nothing was sent. Run ${action.name} again to send the whole note (${characters(doc.text.length)}).`;
}
