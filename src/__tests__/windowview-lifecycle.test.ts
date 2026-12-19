// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { createWindowView, type WindowHandlers } from "../windowview";
import { setState } from "../store";
import type { PdfFindHandle } from "../pdfview";

const pdf = vi.hoisted(() => ({ runs: [] as { options: any; resolve: (handle: PdfFindHandle) => void; reject: (error: unknown) => void }[] }));
vi.mock("../pdfview", () => ({
  PDF_FIND_EVENT: "pdf-find", PDF_ZOOM_EVENT: "pdf-zoom", PDF_EDIT_EVENT: "pdf-edit",
  PDF_SAVE_AS_EVENT: "pdf-save-as", PDF_SAVE_EVENT: "pdf-save",
  renderPdf: vi.fn((_host, _path, options) => new Promise((resolve, reject) => pdf.runs.push({ options, resolve, reject }))),
}));
vi.mock("../preview", () => ({ renderMarkdown: () => '<p data-line="1">Note</p>' }));
vi.mock("../render-extras", () => ({ enhancePreview: async () => {}, watchTone: () => () => {} }));
vi.mock("../preview-images", () => ({ resolvePreviewImages: () => {} }));
vi.mock("../links/follow", () => ({ bindPreviewLinks: () => () => {} }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => null) }));

Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const cleanups: (() => void)[] = [];
afterEach(() => { cleanups.splice(0).forEach(clean => clean()); document.body.replaceChildren(); });

it("puts a status chip after the tab name", () => {
  setState({ windows: [{ id: "main", tabs: [{ id: "0", path: "/a.md", name: "a.md", dirty: false }, { id: "1", path: "/b.md", name: "b.md", dirty: false }], activeTabId: "0", mode: "editor" }], activeWindowId: "main" });
  const host = document.createElement("div"); document.body.append(host);
  const handlers = new Proxy({
    getTheme: () => "nord", syncScrollEnabled: () => false,
    tabStatus: (tab: { path: string | null }) => (tab.path === "/a.md" ? "superseded" : null),
  }, { get: (target, key) => (target as any)[key] ?? (() => {}) }) as unknown as WindowHandlers;
  const view = createWindowView(host, "main", true, handlers);
  cleanups.push(view.destroy);
  view.render();
  const tabs = host.querySelectorAll(".tab");
  const chip = tabs[0].querySelector(".tab-name + .lifecycle-chip.is-superseded");
  expect(chip?.textContent).toBe("superseded");
  expect(tabs[1].querySelector(".lifecycle-chip")).toBeNull();
  expect(view.lifecycleHost.classList.contains("lifecycle-bar")).toBe(true);
});

it("names each tab in full on hover, and lets tabs other than the active one shorten", async () => {
  setState({ windows: [{ id: "main", tabs: [
    { id: "0", path: "/notes/a-very-long-meeting-name.md", name: "a-very-long-meeting-name.md", dirty: false },
    { id: "1", path: null, name: "Untitled <b>draft</b>", dirty: false },
  ], activeTabId: "0", mode: "editor" }], activeWindowId: "main" });
  const host = document.createElement("div"); document.body.append(host);
  const handlers = new Proxy({ getTheme: () => "nord", syncScrollEnabled: () => false },
    { get: (target, key) => (target as any)[key] ?? (() => {}) }) as unknown as WindowHandlers;
  const view = createWindowView(host, "main", true, handlers);
  cleanups.push(view.destroy);
  view.render();
  const tabs = host.querySelectorAll<HTMLElement>(".tab");
  expect(tabs[0].title).toBe("/notes/a-very-long-meeting-name.md");
  // An unsaved tab has no path: its name is the tooltip, kept as plain text.
  expect(tabs[1].title).toBe("Untitled <b>draft</b>");
  expect(tabs[1].querySelector("b")).toBeNull();

  // The project has no Node type definitions; give fs the one call used here.
  const { readFileSync } = (await import("node:fs" as string)) as { readFileSync: (path: string, encoding: "utf8") => string };
  const css = readFileSync("src/workbench.css", "utf8");
  expect(css).toMatch(/\.editor-header \.tab \{\s*flex: 0 1 auto;\s*min-width: 120px;/);
  expect(css).toMatch(/\.editor-header \.tab\.active \{\s*flex-shrink: 0;/);
  expect(css).toMatch(/\.editor-header \.tab-name \{\s*min-width: 0;/);
});

it("hides the formatting bar in a narrow editor pane instead of cutting off its buttons", async () => {
  const { readFileSync } = (await import("node:fs" as string)) as { readFileSync: (path: string, encoding: "utf8") => string };
  const css = readFileSync("src/styles.css", "utf8");
  expect(css).toMatch(/\.window \.pane-editor \{\s*container: editor-pane \/ inline-size;/);
  expect(css).toMatch(/@container editor-pane \(max-width: 400px\) \{\s*\.format-toolbar \{ display: none; \}/);
  const rule = css.slice(css.indexOf(".format-toolbar {"), css.indexOf("}", css.indexOf(".format-toolbar {")));
  expect(rule).not.toMatch(/flex-wrap/);
});

it("colours scrollbar thumbs from the theme, not a fixed dark grey", async () => {
  const { readFileSync } = (await import("node:fs" as string)) as { readFileSync: (path: string, encoding: "utf8") => string };
  const styles = readFileSync("src/styles.css", "utf8");
  const thumbs = [...styles.matchAll(/::-webkit-scrollbar-thumb(?::hover)? \{[^}]*\}/g)].map(m => m[0]);
  expect(thumbs.length).toBeGreaterThanOrEqual(4);
  for (const rule of thumbs) expect(rule).toMatch(/background: var\(--scrollbar-thumb(-hover)?\);/);
  const themes = readFileSync("src/themes.css", "utf8");
  expect(themes).toMatch(/--scrollbar-thumb: color-mix\(in srgb, var\(--muted\)/);
});

it("lets the active tab shrink in a narrow group and hides status chips there", async () => {
  const { readFileSync } = (await import("node:fs" as string)) as { readFileSync: (path: string, encoding: "utf8") => string };
  const css = readFileSync("src/workbench.css", "utf8");
  const start = css.indexOf("@container group (max-width: 420px)");
  const block = css.slice(start, css.indexOf("\n}\n", start));
  expect(block).toMatch(/\.editor-header \.tab\.active \{ flex-shrink: 1; \}/);
  expect(block).toMatch(/\.editor-header \.tab > \.lifecycle-chip \{ display: none; \}/);
});

it("moves the toolbar to its own row in a group dragged to its narrowest", async () => {
  // The project has no Node type definitions; give fs the one call used here.
  const { readFileSync } = (await import("node:fs" as string)) as { readFileSync: (path: string, encoding: "utf8") => string };
  const css = readFileSync("src/workbench.css", "utf8");
  const start = css.indexOf("@container group (max-width: 420px)");
  expect(start).toBeGreaterThan(0);
  const block = css.slice(start, css.indexOf("\n}\n", start));
  expect(block).toMatch(/\.editor-header \{ flex-wrap: wrap; \}/);
  expect(block).toMatch(/\.editor-header \.tabbar \{ flex: 1 0 100%; \}/);
  expect(block).toMatch(/\.window-toolbar \{[^}]*flex: 1 0 100%;[^}]*flex-wrap: wrap;/);
});

it("keeps the tab strip, group header and panes as siblings, with labeled view controls", () => {
  setState({ windows: [{ id: "main", tabs: [{ id: "0", path: "/a.md", name: "a.md", dirty: false }], activeTabId: "0", mode: "split" }], activeWindowId: "main" });
  const host = document.createElement("div"); document.body.append(host);
  const onSecondFile = vi.fn(); const onToggleSyncScroll = vi.fn();
  const handlers = new Proxy({ getTheme: () => "nord", syncScrollEnabled: () => true, onSecondFile, onToggleSyncScroll },
    { get: (target, key) => (target as any)[key] ?? (() => {}) }) as unknown as WindowHandlers;
  const view = createWindowView(host, "main", true, handlers);
  cleanups.push(view.destroy);
  view.render();
  const root = host.querySelector(".window")!;
  const children = [...root.children].map(child => child.className.split(" ")[0]);
  expect(children.slice(0, 2)).toEqual(["editor-header", "window-status"]);
  expect(root.querySelector(":scope > .window-panes > .seam")).not.toBeNull();
  const seam = root.querySelector<HTMLElement>(".seam")!;
  expect(seam.getAttribute("role")).toBe("separator");
  expect(seam.tabIndex).toBe(0);
  const sync = root.querySelector<HTMLButtonElement>(".wt-sync")!;
  expect(sync.hidden).toBe(false);
  expect(sync.textContent).toBe("Synced");
  sync.click(); expect(onToggleSyncScroll).toHaveBeenCalled();
  root.querySelector<HTMLButtonElement>(".wt-second")!.click(); expect(onSecondFile).toHaveBeenCalled();
  expect(root.querySelector('[data-mode="split"]')!.getAttribute("aria-pressed")).toBe("true");
});
