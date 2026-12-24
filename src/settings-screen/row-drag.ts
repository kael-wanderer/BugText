/**
 * Drag to reorder rows with pointer events. Not HTML5 drag and drop: Tauri takes the drop of a
 * native drag session on macOS, so it never reaches the page (as in the Explorer).
 */
const THRESHOLD = 4;
const MARKS = ["st-drop-before", "st-drop-after"];

/** Makes `row` draggable onto the other elements matching `selector`; `move` gets the row it was dropped on. */
export function dragRow(row: HTMLElement, selector: string, move: (target: HTMLElement) => void): void {
  row.addEventListener("pointerdown", down => {
    if (down.button !== 0 || (down.target as HTMLElement).closest("button")) return;
    const stop = new AbortController();
    let dragging = false;
    let target: HTMLElement | null = null;
    const finish = () => { stop.abort(); target?.classList.remove(...MARKS); row.classList.remove("st-dragging"); };
    const listen = { signal: stop.signal };
    document.addEventListener("pointermove", event => {
      if (!dragging && Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) < THRESHOLD) return;
      dragging = true;
      row.classList.add("st-dragging");
      const over = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>(selector) ?? null;
      target?.classList.remove(...MARKS);
      target = over === row ? null : over;
      // Moving down lands after the target, moving up before it.
      target?.classList.add(row.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING ? "st-drop-after" : "st-drop-before");
    }, listen);
    document.addEventListener("pointerup", () => { const landed = target; finish(); if (landed) move(landed); }, listen);
    document.addEventListener("pointercancel", finish, listen);
    window.addEventListener("keydown", event => {
      if (event.key !== "Escape" || !dragging) return;
      event.preventDefault(); event.stopPropagation(); finish();
    }, { signal: stop.signal, capture: true });
  });
}
