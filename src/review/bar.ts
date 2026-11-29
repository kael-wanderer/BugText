import { counts, shortDate } from "./format";
import type { Changes } from "./changes";
import type { ReviewAction, ReviewItem } from "./types";

export type ReviewBarDeps = {
  mark(action: ReviewAction): Promise<void>;
  showDiff(): void; explain(): void;
  /** Moves to the previous or next marked block; resolves to its index, or -1 when none. */
  step(direction: 1 | -1): Promise<number> | number | void;
  canExplain(): boolean; dirty(): boolean;
  /** Number of marked blocks in the reading view; 0 hides the stepper. */
  marks?(): number;
};

export function barText(item: ReviewItem, changes: Changes | null, sections: number): string {
  if (item.reviewedAt === null) return "New file · not reviewed yet";
  const date = shortDate(item.reviewedAt);
  if (item.baseline) return `Changed since tracking began on ${date} · No reviewed version yet`;
  const parts = [`Changed since you reviewed it on ${date}`];
  if (sections > 0) parts.push(`${sections} section${sections === 1 ? "" : "s"}`);
  if (changes) parts.push(counts(changes));
  return parts.join(" · ");
}

/** Stepper label: the change count until a step lands on one, then "n of m". */
export function stepLabel(index: number, total: number): string {
  return index < 0 ? `${total} change${total === 1 ? "" : "s"}` : `${index + 1} of ${total}`;
}

/** Updates the stepper after a step made outside the bar (menu or palette command). */
export function showStepPosition(host: HTMLElement, index: number, total: number): void {
  const position = host.querySelector(".review-step-pos");
  if (position && index >= 0) position.textContent = stepLabel(index, total);
}

function button(text: string, onClick: () => void, className = "review-btn"): HTMLButtonElement {
  const node = document.createElement("button");
  node.type = "button";
  node.className = className;
  node.textContent = text;
  node.addEventListener("click", onClick);
  return node;
}

type MenuItem = { label: string; run: () => void; className?: string };

/** A "More ▾" button with a small menu: arrow keys move, Esc or a click elsewhere closes. */
function moreMenu(items: MenuItem[]): HTMLElement {
  const wrap = document.createElement("span");
  wrap.className = "review-more";
  const menu = document.createElement("div");
  menu.className = "review-menu";
  menu.setAttribute("role", "menu");
  menu.hidden = true;
  const open = button("More ▾", () => (menu.hidden ? show() : close(true)));
  open.setAttribute("aria-haspopup", "menu");
  open.setAttribute("aria-expanded", "false");
  const visible = (): HTMLButtonElement[] =>
    [...menu.querySelectorAll<HTMLButtonElement>("button")].filter(b => getComputedStyle(b).display !== "none");
  const onOutside = (event: PointerEvent): void => {
    if (!wrap.isConnected) { document.removeEventListener("pointerdown", onOutside, true); return; }
    if (!wrap.contains(event.target as Node)) close(false);
  };
  function show(): void {
    menu.hidden = false;
    open.setAttribute("aria-expanded", "true");
    document.addEventListener("pointerdown", onOutside, true);
    visible()[0]?.focus();
  }
  function close(refocus: boolean): void {
    menu.hidden = true;
    open.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", onOutside, true);
    if (refocus) open.focus();
  }
  for (const item of items) {
    const entry = button(item.label, () => { close(true); item.run(); }, item.className ?? "");
    entry.setAttribute("role", "menuitem");
    menu.append(entry);
  }
  menu.addEventListener("keydown", event => {
    const list = visible();
    const index = list.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = event.key === "ArrowDown" ? index + 1 : index - 1 + list.length;
      list[next % list.length]?.focus();
    } else if (event.key === "Escape") {
      // The window closes other things on Escape; this one only closes the menu.
      event.preventDefault(); event.stopPropagation();
      close(true);
    }
  });
  wrap.append(open, menu);
  return wrap;
}

/** The bar above a queued note in Reading view: one row with a single strong action. A null item empties the host. */
export function renderReviewBar(host: HTMLElement, item: ReviewItem | null, changes: Changes | null, sections: number, deps: ReviewBarDeps): void {
  if (!item) { host.replaceChildren(); host.hidden = true; return; }
  const row = document.createElement("div");
  row.className = "review-bar-row";
  const text = document.createElement("div");
  text.className = "review-bar-text";
  text.textContent = barText(item, changes, sections);
  text.title = text.textContent;
  row.append(text);

  const total = deps.marks?.() ?? 0;
  if (total > 0) {
    const stepper = document.createElement("span");
    stepper.className = "review-stepper";
    const position = document.createElement("span");
    position.className = "review-step-pos";
    position.setAttribute("aria-live", "polite");
    position.textContent = stepLabel(-1, total);
    const go = (direction: 1 | -1): void => {
      void Promise.resolve(deps.step(direction)).then(index => {
        if (typeof index === "number" && index >= 0) position.textContent = stepLabel(index, total);
      });
    };
    const previous = button("‹", () => go(-1));
    previous.setAttribute("aria-label", "Previous change");
    previous.title = "Previous change";
    stepper.append(previous, position, button("Next change ›", () => go(1)));
    row.append(stepper);
  }

  const items: MenuItem[] = [];
  if (item.hasText) {
    row.append(button("Show diff", () => deps.showDiff(), "review-btn review-diff"));
    // Shown instead of the row button when the bar is narrow (container query in styles.css).
    items.push({ label: "Show diff", run: () => deps.showDiff(), className: "review-more-diff" });
    if (deps.canExplain()) items.push({ label: "Explain changes", run: () => deps.explain() });
  }
  items.push({ label: "Later", run: () => void deps.mark("later") });
  row.append(moreMenu(items));

  const mark = button("Mark reviewed", () => void deps.mark("reviewed"), "review-btn review-mark");
  if (deps.dirty()) { mark.disabled = true; mark.title = "Save your changes first"; }
  else mark.title = "Records that you have read this version. It does not check facts.";
  row.append(mark);
  host.replaceChildren(row);
  host.hidden = false;
}
