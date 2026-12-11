// The Quick Note panel shown over other apps. It only collects text: the window that
// owns the folder writes it. Text goes in and out through .value / textContent only.

export type Target = { label: string | null; folder: string; folderName: string };
export type Resolved = { relative: string | null; folderName: string };
export type Added = { relative: string; folderName: string };

export type PanelApi = {
  target: () => Promise<Target>;
  relay: <T>(kind: "resolve" | "add", requestId: string, text?: string) => Promise<T>;
  close: (restore: boolean) => Promise<void>;
  openBugText: () => Promise<void>;
  newId: () => string;
  today: () => string;
  /** Delay before the panel closes after an add, in ms. */
  closeDelay?: number;
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const message = (error: unknown, fallback: string): string =>
  typeof error === "string" && error ? error : error instanceof Error && error.message ? error.message : fallback;

export function createPanel(host: HTMLElement, api: PanelApi): { opened: () => Promise<void> } {
  const input = el("textarea", "qnp-input");
  input.rows = 1;
  input.placeholder = "Add a note…";
  input.setAttribute("aria-label", "Add a note");
  const status = el("span", "qnp-status", "→ …");
  status.setAttribute("role", "status");
  const action = el("button", "qnp-action");
  action.type = "button";
  action.hidden = true;
  const hints = el("span", "qnp-hints", "Enter add · ⇧Enter new line · Esc close");
  const info = el("div", "qnp-info");
  const left = el("span", "qnp-left");
  left.append(status, action);
  info.append(left, hints);
  host.append(input, info);

  let draftDay = api.today();
  let ready = false;
  let busy = false;
  // Each opening is its own session: work started in an earlier one (an add's
  // close delay) never acts on the panel shown now.
  let openSeq = 0;
  let closeTimer: ReturnType<typeof setTimeout> | null = null;
  // One id per line typed, so pressing Enter twice adds the line once.
  let pendingId: string | null = null;

  const show = (text: string, kind: "" | "ok" | "err" = ""): void => {
    status.textContent = text;
    status.className = `qnp-status${kind ? ` ${kind}` : ""}`;
  };
  const resize = (): void => { input.rows = Math.min(5, Math.max(1, input.value.split("\n").length)); };

  async function opened(): Promise<void> {
    const seq = ++openSeq;
    if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
    if (api.today() !== draftDay) { input.value = ""; draftDay = api.today(); pendingId = null; }
    resize();
    ready = false;
    action.hidden = true;
    show("→ …");
    input.focus();
    try {
      const target = await api.target();
      const resolved = await api.relay<Resolved>("resolve", api.newId());
      if (seq !== openSeq) return;
      show(resolved.relative ? `→ ${resolved.relative} · ${target.folderName}` : `→ ${target.folderName}`);
      ready = true;
    } catch (error) {
      if (seq !== openSeq) return;
      const text = message(error, "Quick Note is not available.");
      show(text, "err");
      if (/open a folder/i.test(text)) {
        action.textContent = "Open Folder…";
        action.hidden = false;
      }
    }
  }

  async function submit(): Promise<void> {
    const text = input.value;
    if (!text.trim() || busy || !ready) return;
    busy = true;
    const seq = openSeq;
    pendingId ??= api.newId();
    try {
      const added = await api.relay<Added>("add", pendingId, text);
      // Text typed since (after reopening) is a new line, not this one.
      if (input.value === text) { input.value = ""; pendingId = null; resize(); }
      show(`✓ Added to ${added.relative}`, "ok");
      if (seq === openSeq) closeTimer = setTimeout(() => { closeTimer = null; void api.close(true); }, api.closeDelay ?? 900);
    } catch (error) {
      show(message(error, "Could not add the note."), "err");
    } finally {
      busy = false;
    }
  }

  input.addEventListener("input", () => { pendingId = null; resize(); });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Escape" || (event.key === "w" && event.metaKey)) {
      event.preventDefault();
      void api.close(true);
    } else if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      void submit();
    }
  });
  action.addEventListener("click", () => { void api.openBugText(); });

  return { opened };
}
