// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { keyHint } from "../empty-states/key-hint";
import { createWindowView, type WindowHandlers } from "../windowview";
import { getState, setState } from "../store";

vi.mock("../pdfview", () => ({
  PDF_FIND_EVENT: "pdf-find", PDF_ZOOM_EVENT: "pdf-zoom", PDF_EDIT_EVENT: "pdf-edit",
  PDF_SAVE_AS_EVENT: "pdf-save-as", PDF_SAVE_EVENT: "pdf-save",
  renderPdf: vi.fn(() => new Promise(() => {})),
}));
vi.mock("../preview", () => ({ renderMarkdown: () => '<p data-line="1">Note</p>' }));
vi.mock("../render-extras", () => ({ enhancePreview: async () => {}, watchTone: () => () => {} }));
vi.mock("../preview-images", () => ({ resolvePreviewImages: () => {} }));
vi.mock("../links/follow", () => ({ bindPreviewLinks: () => () => {} }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => null) }));

Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();
const observers: (() => void)[] = [];
vi.stubGlobal("ResizeObserver", class { constructor(run: () => void) { observers.push(run); } observe() {} unobserve() {} disconnect() {} });

const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).forEach(clean => clean()); observers.length = 0;
  document.body.replaceChildren(); document.head.replaceChildren(); delete document.body.dataset.windowKind;
});

function setup(options: { id?: string; mode?: "editor" | "preview" | "split"; path?: string; keymap?: Record<string, string>; kind?: string } = {}) {
  const { id = "main", mode = "split", path = "/a.md" } = options;
  let keymap = options.keymap ?? {};
  if (options.kind) document.body.dataset.windowKind = options.kind;
  setState({ windows: [{ id, tabs: [{ id: "0", path, name: path, dirty: false }], activeTabId: "0", mode }], activeWindowId: id });
  const host = document.createElement("div"); document.body.append(host);
  const known = { getTheme: () => "nord", syncScrollEnabled: () => true, shortcut: (command: string) => keyHint(command, keymap),
    notesLabel: () => "Notes 3", onNotes: vi.fn(), onSecondFile: vi.fn(), onToggleSyncScroll: vi.fn() };
  const handlers = new Proxy(known, { get: (target, key) => (target as any)[key] ?? (() => {}) }) as unknown as WindowHandlers;
  const view = createWindowView(host, id, id === "main", handlers);
  cleanups.push(view.destroy);
  view.editor.openState("0", "one\ntwo"); view.activateDocument("0"); view.render();
  const mode_ = (name: string) => host.querySelector<HTMLButtonElement>(`[data-mode="${name}"]`)!;
  /** Hides controls the way the container queries do; jsdom has none. */
  const narrow = (selectors: string) => { const style = document.createElement("style"); style.textContent = `${selectors} { display: none; }`; document.head.replaceChildren(style); observers.forEach(run => run()); };
  const more = host.querySelector<HTMLButtonElement>(".wt-more")!;
  const items = () => [...document.querySelectorAll<HTMLButtonElement>(".toolbar-more-menu button")];
  const labels = () => items().map(item => item.querySelector("span")!.textContent);
  const press = (key: string) => document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  return { view, host, known, button: mode_, narrow, more, items, labels, press, rebind: (next: Record<string, string>) => { keymap = next; view.render(); } };
}
const NARROW = ".preview-zoom-group, .wt-second, .wt-notes, .wt-sync";

describe("view modes", () => {
  it.each(["simple", "workspace"])("have the same three names in a %s window", kind => {
    const { button } = setup({ kind });
    for (const [mode, name] of [["editor", "Edit"], ["preview", "Read"], ["split", "Split"]]) {
      expect(button(mode).textContent).toBe(name);
      expect(button(mode).getAttribute("aria-label")).toBe(name);
    }
    expect(button("split").getAttribute("aria-pressed")).toBe("true");
  });

  it("show the shortcut that really switches to them", () => {
    const { button, rebind } = setup();
    expect(button("editor").title).toBe("Edit");
    expect(button("preview").title).toBe("Read (⌘E)");
    expect(button("split").title).toBe("Split (⌘P)");
    rebind({ "view.reading": "Ctrl+Alt+R", "view.toggle_preview": "" });
    expect(button("preview").title).toBe("Read (⌃⌥R)");
    expect(button("split").title).toBe("Split");
  });

  it("show no shortcut that two commands share", () => {
    const { button } = setup({ keymap: { "view.reading": "CmdOrCtrl+P" } });
    expect(button("preview").title).toBe("Read");
    expect(button("split").title).toBe("Split");
  });
});

describe("More menu", () => {
  it("lists only the controls the narrow toolbar hides", () => {
    const { narrow, more, labels } = setup();
    narrow(".preview-zoom-group");
    more.click();
    expect(labels()).toEqual(["Zoom Preview In", "Zoom Preview Out", "Reset Preview Zoom"]);
    more.click();
    narrow(NARROW);
    more.click();
    expect(labels()).toEqual(["Second File…", "Notes 3", "Scroll Together", "Zoom Preview In", "Zoom Preview Out", "Reset Preview Zoom"]);
  });

  it("runs the pane's own controls and says what is on", () => {
    const { narrow, more, items, known } = setup();
    narrow(NARROW);
    more.click();
    expect(items()[2].getAttribute("role")).toBe("menuitemcheckbox");
    expect(items()[2].getAttribute("aria-checked")).toBe("true");
    items()[2].click();
    expect(known.onToggleSyncScroll).toHaveBeenCalledOnce();
    more.click(); items()[0].click();
    expect(known.onSecondFile).toHaveBeenCalledOnce();
    expect(items()).toHaveLength(0);
  });

  it("stays open while zooming", () => {
    const { narrow, more, items, host } = setup();
    narrow(NARROW);
    more.click();
    items()[3].click(); items()[3].click();
    expect(host.querySelector(".wt-preview-reset")!.textContent).toBe("120%");
    expect(items()[5].textContent).toContain("120%");
  });

  it("leaves out what the pane or window does not have", () => {
    const sub = setup({ id: "sub", mode: "editor" });
    sub.narrow(NARROW); sub.more.click();
    expect(sub.labels()).toEqual(["Notes 3", "Zoom Preview In", "Zoom Preview Out", "Reset Preview Zoom"]);
    sub.more.click();
    const simple = setup({ kind: "simple" });
    simple.narrow(NARROW); simple.more.click();
    expect(simple.labels()).not.toContain("Second File…");
  });

  it("works from the keyboard and gives focus back", () => {
    const { narrow, more, items, press } = setup();
    narrow(NARROW);
    more.focus(); more.click();
    expect(document.activeElement).toBe(items()[0]);
    press("ArrowUp"); expect(document.activeElement).toBe(items()[5]);
    press("ArrowDown"); press("ArrowDown"); expect(document.activeElement).toBe(items()[1]);
    press("Escape");
    expect(items()).toHaveLength(0);
    expect(document.activeElement).toBe(more);
  });

  it("follows a control that a resize hides, and comes back with it", () => {
    const { narrow, more, host } = setup();
    const zoom = host.querySelector<HTMLButtonElement>('[data-preview-zoom="in"]')!;
    zoom.focus();
    narrow(NARROW);
    expect(document.activeElement).toBe(more);
    narrow(".wt-more, .none");
    expect(document.activeElement).toBe(zoom);
  });

  it("closes, and frees the keyboard, when widening leaves nothing to list", () => {
    const { narrow, more, items, button } = setup();
    narrow(NARROW);
    more.focus(); more.click();
    narrow(".wt-more, .none");
    expect(items()).toHaveLength(0);
    expect(document.activeElement).toBe(button("split"));
  });
});

it("keeps the open document and mode when only labels change", () => {
  const { rebind } = setup({ mode: "preview" });
  rebind({ "view.reading": "" });
  expect(getState().windows[0]).toMatchObject({ mode: "preview", activeTabId: "0" });
});
