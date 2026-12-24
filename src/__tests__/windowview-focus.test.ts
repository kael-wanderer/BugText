// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { createWindowView, type WindowHandlers } from "../windowview";
import { getState, setState } from "../store";

vi.mock("../pdfview", () => ({
  PDF_FIND_EVENT: "pdf-find", PDF_ZOOM_EVENT: "pdf-zoom", PDF_EDIT_EVENT: "pdf-edit",
  PDF_SAVE_AS_EVENT: "pdf-save-as", PDF_SAVE_EVENT: "pdf-save",
  renderPdf: vi.fn(() => new Promise(() => {})),
}));
vi.mock("../graph/view", () => ({ createGraphView: () => ({ setCenter() {}, setMode() {}, destroy() {} }) }));
vi.mock("../preview", () => ({ renderMarkdown: () => '<p data-line="1">Note</p>' }));
vi.mock("../render-extras", () => ({ enhancePreview: async () => {}, watchTone: () => () => {} }));
vi.mock("../preview-images", () => ({ resolvePreviewImages: () => {} }));
vi.mock("../links/follow", () => ({ bindPreviewLinks: () => () => {} }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => null) }));

Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const cleanups: (() => void)[] = [];
afterEach(() => { cleanups.splice(0).forEach(clean => clean()); document.body.replaceChildren(); document.body.className = ""; });

type Mode = "editor" | "preview" | "split";
function setup(mode: Mode, path = "/a.md", extra: object = {}) {
  setState({ windows: [{ id: "main", tabs: [{ id: "0", path, name: path, dirty: false, ...extra }], activeTabId: "0", mode }], activeWindowId: "main" });
  const host = document.createElement("div"); document.body.append(host);
  const handlers = new Proxy({ getTheme: () => "nord", syncScrollEnabled: () => false, graphIndex: {} },
    { get: (target, key) => (target as any)[key] ?? (() => {}) }) as unknown as WindowHandlers;
  const view = createWindowView(host, "main", true, handlers);
  cleanups.push(view.destroy);
  view.editor.openState("0", "one\ntwo"); view.activateDocument("0"); view.render();
  const show = (next: Mode) => { setState({ windows: [{ ...getState().windows[0], mode: next }] }); view.render(); };
  const update = (tab: object) => { const w = getState().windows[0]; setState({ windows: [{ ...w, tabs: [{ ...w.tabs[0], ...tab }] }] }); view.render(); };
  const inEditor = () => host.querySelector(".pane-editor")!.contains(document.activeElement);
  return { view, show, update, inEditor, preview: host.querySelector(".pane-preview")! };
}

it("takes the keyboard out of the editor when Reading view hides it", () => {
  const { view, show, inEditor, preview } = setup("editor");
  view.focus(); expect(inEditor()).toBe(true);
  show("preview");
  expect(inEditor()).toBe(false);
  expect(document.activeElement).toBe(preview);
});

it("gives the keyboard back when the editor returns", () => {
  const { view, show, inEditor } = setup("editor");
  view.focus(); show("preview"); show("editor");
  expect(inEditor()).toBe(true);
  show("preview"); show("split");
  expect(inEditor()).toBe(true);
});

it("focuses the note, not the hidden editor, in Reading view", () => {
  const { view, inEditor, preview } = setup("preview");
  view.focus();
  expect(inEditor()).toBe(false);
  expect(document.activeElement).toBe(preview);
});

it("leaves the keyboard alone when it is somewhere else", () => {
  const { view, show } = setup("editor");
  const chat = document.createElement("textarea"); document.body.append(chat);
  chat.focus(); show("preview");
  expect(document.activeElement).toBe(chat);
  show("editor"); view.focus(); show("preview"); chat.focus(); show("editor");
  expect(document.activeElement).toBe(chat);
});

it("keeps the keyboard in the editor while it is visible", () => {
  const { view, show, inEditor } = setup("editor");
  view.focus(); view.render(); expect(inEditor()).toBe(true);
  show("split"); expect(inEditor()).toBe(true);
});

it("keeps the keyboard in the editor in Focus mode, which shows it in every view", () => {
  const { view, show, inEditor } = setup("editor");
  document.body.classList.add("focus-active");
  view.focus(); show("preview");
  expect(inEditor()).toBe(true);
  view.focus(); expect(inEditor()).toBe(true);
});

it("takes the keyboard out of the editor under the project overview", () => {
  const { view, update, inEditor } = setup("editor");
  view.focus(); update({ overview: "/" });
  expect(inEditor()).toBe(false);
});

it("takes the keyboard out of the editor under the graph", () => {
  const { view, inEditor } = setup("editor");
  view.focus(); view.showGraph();
  expect(inEditor()).toBe(false);
  view.closeGraph();
  expect(inEditor()).toBe(true);
});

it("does not focus the hidden editor when a graph over Reading view closes", () => {
  const { view, inEditor } = setup("preview");
  view.showGraph(); view.closeGraph();
  expect(inEditor()).toBe(false);
});

/** What a click on a toolbar button leaves behind in WebKit: focus on the body, the selection still in the editor. */
function clickToolbarFrom(view: ReturnType<typeof setup>["view"]) {
  view.focus(); (document.activeElement as HTMLElement).blur();
  document.getSelection()!.collapse(document.querySelector(".cm-line")!.firstChild, 1);
}
const selectionInEditor = () => { const node = document.getSelection()!.anchorNode; return !!node && document.querySelector(".pane-editor")!.contains(node); };

it("clears the selection WebKit would type into when the hidden editor no longer has focus", () => {
  const { view, show, inEditor, preview } = setup("editor");
  clickToolbarFrom(view); expect(selectionInEditor()).toBe(true);
  show("preview");
  expect(selectionInEditor()).toBe(false);
  expect(document.activeElement).toBe(preview);
  show("editor");
  expect(inEditor()).toBe(true);
});

it("clears that selection without taking the keyboard from a control elsewhere", () => {
  const { view, show } = setup("editor");
  clickToolbarFrom(view);
  const button = document.createElement("button"); document.body.append(button); button.focus();
  document.getSelection()!.collapse(document.querySelector(".cm-line")!.firstChild, 1);
  show("preview");
  expect(selectionInEditor()).toBe(false);
  expect(document.activeElement).toBe(button);
});

it("keeps a selection made in the reading pane", () => {
  const { show, preview } = setup("preview");
  const text = document.createTextNode("read me"); preview.append(text);
  document.getSelection()!.setBaseAndExtent(text, 0, text, 4);
  show("preview");
  expect(document.getSelection()!.toString()).toBe("read");
});
