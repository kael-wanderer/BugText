/**
 * The one action being edited in this window's Settings. It outlives the page, which is drawn again
 * on every settings change, MCP event and page switch; only Save or Discard ends it. Memory only:
 * an unfinished prompt is never written to settings, Recovery or logs.
 */
import type { SavedAction } from "../ai/actions-store";
import { draftAction, openDraft, type ActionDraft } from "./action-draft";
import type { ActionEditorDeps } from "./action-inputs";

export type ActionEdit = {
  phase: "editing" | "saving";
  draft: ActionDraft;
  /** The stored action this draft started from; null for a new one. */
  stored: string | null;
  /** The draft as it was opened, to tell an untouched form from unfinished work. */
  opened: string;
  comparing: boolean;
};

/** `draw` and `say` act on the page now on screen: a save may finish after the page was replaced. */
export type ActionSession = { edit: ActionEdit | null; editorDeps?: ActionEditorDeps; draw: () => void; say: (text: string) => void };

const sessions = new WeakMap<object, ActionSession>();
/** The session of the window that owns these page deps. */
export function actionSession(owner: object): ActionSession {
  let session = sessions.get(owner);
  if (!session) sessions.set(owner, session = { edit: null, draw: () => {}, say: () => {} });
  return session;
}

export function startEdit(source: SavedAction, actions: SavedAction[]): ActionEdit {
  const draft = openDraft(source);
  const stored = actions.find(a => a.id === source.id);
  return { phase: "editing", draft, stored: stored ? JSON.stringify(stored) : null, opened: JSON.stringify(draft), comparing: false };
}

export function touched(edit: ActionEdit): boolean { return JSON.stringify(edit.draft) !== edit.opened; }

/** What another window did to this action since the edit began. */
export function conflictOf(edit: ActionEdit, actions: SavedAction[]): "changed" | "deleted" | null {
  if (edit.stored === null) return null;
  const now = actions.find(a => a.id === edit.draft.action.id);
  if (!now) return "deleted";
  return JSON.stringify(now) === edit.stored ? null : "changed";
}

/** The draft as a new action, under a name no other action has. */
export function copyOf(draft: ActionDraft, actions: SavedAction[]): SavedAction {
  const taken = new Set(actions.map(a => a.name.trim().toLowerCase()));
  const base = draft.action.name.trim();
  let name = base;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base.slice(0, 60 - String(n).length - 1)} ${n}`;
  return { ...draftAction(draft), id: crypto.randomUUID(), name };
}
