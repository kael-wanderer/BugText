// Whether a sheet or dialog is on screen. Some sheets carry aria-modal, others only
// their backdrop, so both are looked for. The palette itself does not count.

const SHEETS = [
  '[aria-modal="true"]:not(.palette-box)',
  "dialog[open]",
  ".workspace-sheet-overlay",
  ".capture-sheet-overlay",
  ".recovery-scrim",
  ".organize-scrim",
  ".tpl-scrim",
].join(", ");

const onScreen = (el: Element): boolean => el.getClientRects().length > 0;

export function sheetOpen(doc: Document = document, visible: (el: Element) => boolean = onScreen): boolean {
  return [...doc.querySelectorAll(SHEETS)].some(visible);
}
