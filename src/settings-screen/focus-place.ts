// Where someone is typing on a settings page that is about to be drawn again: the control by its
// name, its selection and its own scroll. Buttons without a name are left to `settingFocusKey`.

export type FocusPlace = { label: string; nth: number; caret: [number, number, "forward" | "backward" | "none"] | null; scroll: number };

const named = (root: Element, label: string): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>("[aria-label]")].filter(node => node.getAttribute("aria-label") === label);

export function focusPlace(root: Element, active: Element | null): FocusPlace | null {
  const label = active && root.contains(active) ? active.getAttribute("aria-label") : null;
  if (!label) return null;
  const field = active as HTMLInputElement;
  // Number and date fields have no selection to read.
  const caret = typeof field.selectionStart === "number" ? [field.selectionStart, field.selectionEnd!, field.selectionDirection ?? "none"] as FocusPlace["caret"] : null;
  return { label, nth: named(root, label).indexOf(active as HTMLElement), caret, scroll: active!.scrollTop };
}

/** False when that control is gone. */
export function restorePlace(root: Element, place: FocusPlace | null): boolean {
  const field = place ? named(root, place.label)[place.nth] as HTMLInputElement | undefined : undefined;
  if (!field || !place) return false;
  field.focus({ preventScroll: true });
  if (place.caret && typeof field.selectionStart === "number") field.setSelectionRange(...place.caret);
  field.scrollTop = place.scroll;
  return true;
}
