// Keyboard and double-click behaviour shared by the two column dividers: the seam
// between editor and preview, and the splitter between the Main and Sub groups.
// Pointer dragging stays with each divider's owner.

export const DIVIDER_MIN = 0.2;
export const DIVIDER_MAX = 0.8;
export const DIVIDER_STEP = 0.03;

export function clampRatio(ratio: number): number {
  return Math.max(DIVIDER_MIN, Math.min(DIVIDER_MAX, ratio));
}

/** The ratio an arrow key moves to, or null for a key the divider does not handle. */
export function ratioForKey(key: string, ratio: number): number | null {
  if (key === "ArrowLeft") return clampRatio(ratio - DIVIDER_STEP);
  if (key === "ArrowRight") return clampRatio(ratio + DIVIDER_STEP);
  if (key === "Home") return DIVIDER_MIN;
  if (key === "End") return DIVIDER_MAX;
  return null;
}

export function makeDividerAccessible(
  divider: HTMLElement,
  options: {
    label: string;
    /** The share of the row the left side takes now, 0–1. */
    get: () => number;
    set: (ratio: number) => void;
    /** Double-click and Enter go back to an even split. */
    reset?: () => void;
  },
): void {
  divider.setAttribute("role", "separator");
  divider.setAttribute("aria-orientation", "vertical");
  divider.setAttribute("aria-label", options.label);
  divider.setAttribute("aria-valuemin", String(DIVIDER_MIN * 100));
  divider.setAttribute("aria-valuemax", String(DIVIDER_MAX * 100));
  divider.tabIndex = 0;
  divider.title = `${options.label}: drag, or use the arrow keys`;
  const announce = (): void => divider.setAttribute("aria-valuenow", String(Math.round(options.get() * 100)));
  const reset = (): void => {
    if (options.reset) options.reset();
    else options.set(0.5);
    announce();
  };
  divider.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      reset();
      return;
    }
    const next = ratioForKey(event.key, options.get());
    if (next === null) return;
    event.preventDefault();
    options.set(next);
    announce();
  });
  // The owners' drag handlers cancel mousedown (no text selection while dragging), which
  // also stops the browser focusing the divider; focus it here so the arrow keys work
  // after a click as well as after Tab.
  divider.addEventListener("mousedown", (event) => {
    if (event.button === 0) divider.focus({ preventScroll: true });
  });
  divider.addEventListener("dblclick", reset);
  divider.addEventListener("focus", announce);
}
