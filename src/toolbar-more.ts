// The "More" menu of a pane's toolbar: the controls a narrow pane hides. CSS alone decides
// what is hidden (container queries in workbench.css); this reads that decision, so the menu
// never lists a control that is still on the toolbar.

export type MoreItem = {
  /** The toolbar control this stands for; its own hidden state and display decide if it is listed. */
  control: HTMLElement;
  label: string;
  hint?: string;
  /** Set for an on/off control. */
  on?: boolean;
  /** Zoom steps are pressed several times in a row. */
  stay?: boolean;
  run: () => void;
};

export type ToolbarMore = {
  /** Reads the items again after a state change while the menu is open. */
  refresh(): void;
  destroy(): void;
};

/** On the toolbar: neither it nor a group around it is hidden. */
export function onToolbar(control: HTMLElement, toolbar: HTMLElement): boolean {
  for (let node: HTMLElement | null = control; node && node !== toolbar; node = node.parentElement)
    if (node.hidden || getComputedStyle(node).display === "none") return false;
  return true;
}

/** Available for this document, but without room on the toolbar. */
function squeezedOut(control: HTMLElement, toolbar: HTMLElement): boolean {
  for (let node: HTMLElement | null = control; node && node !== toolbar; node = node.parentElement) if (node.hidden) return false;
  return !onToolbar(control, toolbar);
}

export function createToolbarMore(toolbar: HTMLElement, button: HTMLButtonElement, items: () => MoreItem[], fallback: () => HTMLElement | null): ToolbarMore {
  let menu: HTMLElement | null = null;
  // The control that has, or had when it was hidden, the keyboard.
  let last: HTMLElement | null = null;

  const listed = (): MoreItem[] => items().filter(item => squeezedOut(item.control, toolbar));

  function close(refocus: boolean): void {
    if (!menu) return;
    menu.remove(); menu = null;
    button.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", onOutside, true);
    if (refocus) button.focus();
  }
  function onOutside(event: Event): void {
    const target = event.target as Node;
    if (!menu?.contains(target) && !button.contains(target)) close(false);
  }

  function paint(): void {
    if (!menu) return;
    const rows = [...menu.querySelectorAll("button")];
    const at = rows.indexOf(document.activeElement as HTMLButtonElement);
    menu.replaceChildren(...listed().map(item => {
      const row = document.createElement("button");
      row.type = "button"; row.className = "ctx-item"; row.tabIndex = -1;
      row.setAttribute("role", item.on === undefined ? "menuitem" : "menuitemcheckbox");
      if (item.on !== undefined) row.setAttribute("aria-checked", String(item.on));
      const label = document.createElement("span"); label.textContent = item.label;
      row.append(label);
      if (item.hint) { const hint = document.createElement("small"); hint.textContent = item.hint; row.append(hint); }
      row.addEventListener("click", () => {
        if (!item.stay) close(true);
        item.run();
        paint();
      });
      return row;
    }));
    if (at >= 0) (menu.children[Math.min(at, menu.children.length - 1)] as HTMLElement | undefined)?.focus();
  }

  function open(): void {
    menu = document.createElement("div");
    menu.className = "ctx-menu toolbar-more-menu";
    menu.setAttribute("role", "menu"); menu.setAttribute("aria-label", "More document actions");
    menu.addEventListener("keydown", onKey);
    document.body.append(menu);
    paint();
    if (!menu.children.length) { menu.remove(); menu = null; return; }
    button.setAttribute("aria-expanded", "true");
    const anchor = button.getBoundingClientRect(), size = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(4, Math.min(anchor.right - size.width, window.innerWidth - size.width - 4))}px`;
    menu.style.top = `${anchor.bottom + 4}px`;
    document.addEventListener("pointerdown", onOutside, true);
    (menu.firstElementChild as HTMLElement).focus();
  }

  function onKey(event: KeyboardEvent): void {
    const rows = [...menu!.querySelectorAll("button")];
    const at = rows.indexOf(document.activeElement as HTMLButtonElement);
    const go = (index: number): void => { event.preventDefault(); rows[(index + rows.length) % rows.length]?.focus(); };
    if (event.key === "ArrowDown") go(at + 1);
    else if (event.key === "ArrowUp") go(at - 1);
    else if (event.key === "Home") go(0);
    else if (event.key === "End") go(rows.length - 1);
    else if (event.key === "Tab") close(true);
    else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(true); }
  }

  /** The pane changed width: keep the menu and the keyboard on controls that are still there. */
  function resized(): void {
    if (menu && !listed().length) { last = button; close(false); }
    else paint();
    const focused = document.activeElement;
    if (!last || (focused && focused !== document.body && focused !== last && focused !== button)) return;
    if (last !== button && onToolbar(last, toolbar)) { if (focused === button || focused === document.body) last.focus(); return; }
    if (onToolbar(button, toolbar)) { if (last !== button) { const kept = last; button.focus(); last = kept; } return; }
    fallback()?.focus();
  }

  const onFocusIn = (event: FocusEvent): void => {
    const target = event.target as HTMLElement;
    // More stands in for a hidden control, which stays the one to go back to.
    if (target === button && last && !onToolbar(last, toolbar)) return;
    last = target;
  };
  const onFocusOut = (event: FocusEvent): void => {
    // A control hidden by a resize also loses focus, but to nothing.
    if (event.relatedTarget || (last && onToolbar(last, toolbar))) last = menu ? last : null;
  };
  toolbar.addEventListener("focusin", onFocusIn);
  toolbar.addEventListener("focusout", onFocusOut);
  button.setAttribute("aria-haspopup", "menu");
  button.setAttribute("aria-expanded", "false");
  button.addEventListener("click", () => (menu ? close(true) : open()));
  const observer = new ResizeObserver(resized);
  observer.observe(toolbar.closest(".window") ?? toolbar);

  return { refresh: paint, destroy() { close(false); observer.disconnect(); } };
}
