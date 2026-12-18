import { invoke } from '@tauri-apps/api/core';
import { emit, emitTo, listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  parsePresenterCommand, PRESENTER_COMMAND, PRESENTER_READY, PRESENTER_STATE, PRESENTING_STARTED,
  type PresenterState, type Rect, type Tone,
} from './protocol';
import { splitSlides, slideAtLine, type Slide } from './split';
import type { PresentAction } from './keys';
import type { Stage } from './stage';

export type PresentDeps = {
  host: HTMLElement;
  /** The active tab's text when it is a Markdown note, else null. */
  text(): string | null;
  notePath(): string | null;
  cursorLine(): number;
  capture(): unknown;
  restore(snapshot: unknown): void;
  isFullscreen(): Promise<boolean>;
  setFullscreen(on: boolean): Promise<void>;
  appTone(): Tone;
  themeName(): string;
  notesSize(): number;
  saveNotesSize(size: number): void;
  presenterBounds(): Rect | null;
  savePresenterBounds(bounds: Rect): void;
  toast(text: string): void;
  /** macOS: route Escape for this window through `escape()` while on (see `present_keys.rs`). */
  catchEscape(on: boolean): Promise<void>;
};

const isRect = (v: unknown): v is Rect => !!v && typeof v === 'object'
  && ['x', 'y', 'width', 'height'].every(k => Number.isFinite((v as Record<string, unknown>)[k]));

export function createPresentController(deps: PresentDeps) {
  let stage: Stage | null = null;
  let snapshot: unknown;
  let wasFullscreen = false;
  // Starting awaits fullscreen; a Leave pressed meanwhile is kept and run once
  // the start ends, rather than ignored.
  let phase: { kind: 'idle' } | { kind: 'starting'; leave: boolean } | { kind: 'active' } | { kind: 'leaving' } = { kind: 'idle' };
  let unlisten: UnlistenFn[] = [];
  let slides: Slide[] = [];
  let path: string | null = null;
  let owner = 'main';

  function publish(): void {
    if (!stage) return;
    const index = stage.index();
    const state: PresenterState = {
      index, total: slides.length, current: slides[index].source, next: slides[index + 1]?.source ?? null,
      notes: slides[index].notes, notePath: path, themeName: deps.themeName(), tone: stage.tone(),
      notesSize: deps.notesSize(), owner,
    };
    void emitTo('presenter', PRESENTER_STATE, state).catch(() => {});
  }
  function saveNotesSize(size: number): void { deps.saveNotesSize(size); publish(); }
  function openPresenter(): void {
    void invoke('open_presenter_window', { owner, saved: deps.presenterBounds() })
      .catch(() => deps.toast('Could not open the presenter window.'));
  }
  async function listenToPresenter(): Promise<void> {
    try {
      const current = getCurrentWindow();
      owner = current.label;
      unlisten = await Promise.all([
        listen(PRESENTER_READY, () => publish()),
        current.listen(PRESENTER_COMMAND, event => {
          const command = parsePresenterCommand(event.payload);
          if (!command) return;
          if ('closed' in command) deps.savePresenterBounds(command.closed);
          else if (!stage) return;
          else if ('action' in command) stage.go(command.action);
          else if ('goto' in command) stage.go({ goto: command.goto });
          else saveNotesSize(command.notesSize);
        }),
      ]);
    } catch { /* Tests and browser previews have no native event bridge. */ }
  }

  function stopListening(): void {
    unlisten.forEach(stop => stop());
    unlisten = [];
  }

  async function start(fromCursor: boolean): Promise<void> {
    if (phase.kind !== 'idle') return;
    const text = deps.text();
    if (text === null) { deps.toast('Open a Markdown note to present.'); return; }
    slides = splitSlides(text);
    if (!slides.length) { deps.toast('This note has nothing to present.'); return; }
    const starting: { kind: 'starting'; leave: boolean } = { kind: 'starting', leave: false };
    phase = starting;
    // Until the stage takes the keyboard, Escape still means Leave.
    const escapeWhileStarting = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || stage) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      starting.leave = true;
    };
    window.addEventListener('keydown', escapeWhileStarting, true);
    // The fullscreen animation drops key presses before the page sees them; AppKit
    // still has them, so Escape comes back through `escape()` from now on.
    const catching = deps.catchEscape(true).catch(() => {});
    try {
      const first = fromCursor ? slideAtLine(slides, deps.cursorLine()) : 0;
      snapshot = deps.capture();
      path = deps.notePath();
      wasFullscreen = await deps.isFullscreen().catch(() => false);
      const { createStage } = await import('./stage');
      await listenToPresenter();
      stage = createStage({
        host: deps.host, slides, start: first, notePath: path, appTone: deps.appTone(), notesSize: deps.notesSize(),
        onLeave: () => void leave(), onPresenter: openPresenter, onNotesSize: saveNotesSize,
        onIndex: publish, onTone: publish,
      });
      document.body.classList.add('presenting');
      void emit(PRESENTING_STARTED, { owner }).catch(() => {});
      await catching;
      if (!wasFullscreen) await deps.setFullscreen(true).catch(() => {});
      phase = { kind: 'active' };
    } catch {
      // The stage failed to load: drop the presenter listeners it would have used.
      stopListening();
      stage?.destroy();
      stage = null;
      document.body.classList.remove('presenting');
      phase = { kind: 'idle' };
      void catching.then(() => deps.catchEscape(false)).catch(() => {});
      deps.toast('Could not start the presentation.');
      return;
    } finally {
      window.removeEventListener('keydown', escapeWhileStarting, true);
    }
    if (starting.leave) await leave();
  }

  async function leave(): Promise<void> {
    if (phase.kind === 'starting') { phase.leave = true; return; }
    if (phase.kind !== 'active' || !stage) return;
    phase = { kind: 'leaving' };
    try {
      stage.destroy();
      stage = null;
      document.body.classList.remove('presenting');
      const bounds = await invoke<unknown>('close_presenter_window', { owner }).catch(() => null);
      if (isRect(bounds)) deps.savePresenterBounds(bounds);
      stopListening();
      await deps.catchEscape(false).catch(() => {});
      if (!wasFullscreen) await deps.setFullscreen(false).catch(() => {});
      void invoke('present_refocus').catch(() => {});
      deps.restore(snapshot);
    } finally { phase = { kind: 'idle' }; }
  }

  /** Escape from AppKit: Leave while starting, else the stage's own Escape action. */
  function escape(): void {
    if (phase.kind === 'starting' && !stage) { phase.leave = true; return; }
    if (phase.kind === 'starting' || phase.kind === 'active') stage?.go('leave');
  }

  return {
    start, leave, escape,
    active: () => stage !== null,
    owner: () => owner,
    go: (action: PresentAction) => stage?.go(action),
  };
}
