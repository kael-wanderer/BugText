// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ invoke: vi.fn(), pick: vi.fn(), bytes: vi.fn() }));
vi.mock("../file-bytes", () => ({ readFileBytes: mocks.bytes }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: mocks.invoke }));
vi.mock("../files", () => ({ pickExportPath: mocks.pick }));
vi.mock("../render-extras", () => ({ enhancePreview: vi.fn(async () => {}) }));
import { exportCombined } from "../export/combine-export";
import { COMBINE_LIMIT, showCombineSheet, type CombineSheetDeps } from "../export/combine-sheet";
import { lastCombine, parsePresets, presetsFor } from "../export/presets";
import { parseSettings } from "../settings";

const FILES: Record<string, string> = {
  "/r/order.md": "# Order\n\n- [Two](b.md)\n- [One](a.md)\n- [Gone](gone.md)", "/r/a.md": "# One\n\ntext", "/r/b.md": "# Two\n\nSee [c](sub/c.md) next.", "/r/sub/c.md": "# Three\n\n![p](no.png)",
};
const tools = (typst = true) => ({ pandoc: { found: true, version: "Pandoc 3", path: "/p" }, typst: { found: typst, version: "Typst 1", path: "/t" }, fonts: [] });
function setup(start: string[], over: Partial<CombineSheetDeps> = {}) {
  const deps: CombineSheetDeps = {
    folder: "/r", start, title: "r", settings: parseSettings("{}").export, linksFor: "/r",
    read: async path => { if (!(path in FILES)) throw new Error("gone"); return { text: FILES[path], dirty: false }; },
    stat: async () => { throw new Error("no"); }, library: async () => ({ status: "none" }),
    notes: () => ["sub/c.md", "a.md", "b.md", "order.md"], diagnostics: vi.fn(async () => tools()),
    copy: vi.fn(async () => {}), pickOut: vi.fn(async () => "/out.pdf"), run: vi.fn(async () => {}), editPreset: vi.fn(), toast: vi.fn(), ...over,
  };
  showCombineSheet(document.body, deps);
  return deps;
}
const button = (text: string) => [...document.querySelectorAll("button")].find(b => b.textContent === text)!;
const titles = () => [...document.querySelectorAll(".combine-title")].map(e => e.textContent);
const rows = () => [...document.querySelectorAll<HTMLElement>(".combine-list li")];
const checks = () => document.querySelector(".export-sheet-checks")!.textContent!;
const said = () => document.querySelector(".combine-said")!.textContent;
const settled = () => vi.waitFor(() => { expect(checks()).not.toContain("Checking"); });
const press = (el: HTMLElement, key: string, altKey = false) => el.dispatchEvent(new KeyboardEvent("keydown", { key, altKey, bubbles: true, cancelable: true }));
const choose = (label: string, value: string) => { const select = [...document.querySelectorAll("label")].find(l => l.textContent!.startsWith(label))!.querySelector("select")!; select.value = value; select.dispatchEvent(new Event("change")); };
afterEach(() => { document.body.replaceChildren(); vi.clearAllMocks(); mocks.invoke.mockReset(); });

describe("Combine Notes sheet", () => {
  it("adds linked notes in order and leaves out a note that is only the list", async () => {
    setup(["/r/order.md"]); await settled();
    expect(button("Export…").disabled).toBe(true); expect(checks()).toContain("Add at least one more note.");
    button("Add linked notes").click(); await settled();
    expect(titles()).toEqual(["Two", "One"]); expect(button("Export…").disabled).toBe(false);
    expect(checks()).toContain("Links to 1 note not in the list become plain text");
    // Two links to c.md: now the first chapter brings it in, and stays.
    button("Add linked notes").click(); await settled();
    expect(titles()).toEqual(["Two", "Three", "One"]); expect(checks()).toContain("1 image could not be found: no.png");
    expect(button("Add linked notes").disabled).toBe(true);
  });
  it("moves and removes chapters with the keyboard, keeps focus and says the place", async () => {
    setup(["/r/a.md", "/r/b.md", "/r/sub/c.md"]); await settled();
    rows()[0].focus(); press(rows()[0], "ArrowDown", true);
    expect(titles()).toEqual(["Two", "One", "Three"]); expect(document.activeElement).toBe(rows()[1]); expect(said()).toBe("One, chapter 2 of 3");
    press(rows()[1], "ArrowDown"); expect(document.activeElement).toBe(rows()[2]);
    press(rows()[2], "ArrowDown", true); expect(titles()).toEqual(["Two", "One", "Three"]);
    press(rows()[2], "Backspace"); expect(titles()).toEqual(["Two", "One"]); expect(document.activeElement).toBe(rows()[1]); expect(said()).toBe("Removed Three");
    expect(rows().map(r => r.tabIndex)).toEqual([-1, 0]);
  });
  it("moves with the row buttons and keeps focus on the same button", async () => {
    setup(["/r/a.md", "/r/b.md", "/r/sub/c.md"]); await settled();
    const down = rows()[0].querySelector<HTMLButtonElement>("[data-control=down]")!; down.focus(); down.click();
    expect(titles()).toEqual(["Two", "One", "Three"]); expect(document.activeElement).toBe(rows()[1].querySelector("[data-control=down]"));
  });
  it("blocks an unreadable note, a missing tool and different reference files, each with a reason", async () => {
    setup(["/r/a.md", "/r/gone.md"]); await settled();
    expect(button("Export…").disabled).toBe(true); expect(rows()[1].textContent).toContain("can't be read");
    press(rows()[1], "Delete"); document.body.replaceChildren();
    setup(["/r/a.md", "/r/b.md"], { diagnostics: async () => tools(false) }); await settled();
    expect(button("Export…").disabled).toBe(true); expect(checks()).toContain("Typst is not installed");
    choose("Format", "docx"); expect(button("Export…").disabled).toBe(false); expect(document.querySelector(".organize-note")!.textContent).toContain("apply to PDF only");
    document.body.replaceChildren();
    setup(["/r/x.md", "/r/y.md"], { read: async path => ({ text: `[@k] ${path}`, dirty: true }), library: async path => ({ status: "ok", library: { path: `${path}.bib`, entries: new Map() } }) as never }); await settled();
    expect(button("Export…").disabled).toBe(true); expect(checks()).toContain("different reference files: x.md.bib, y.md.bib"); expect(checks()).toContain("2 notes have unsaved changes");
  });
  it("exports what the sheet shows, once, and closes", async () => {
    let done = (): void => {};
    const deps = setup(["/r/a.md", "/r/b.md"], { run: vi.fn(() => new Promise<void>(resolve => { done = resolve; })) }); await settled();
    choose("Contents page", "sections"); button("Export…").click(); button("Export…").click();
    await vi.waitFor(() => expect(deps.run).toHaveBeenCalledOnce());
    expect(deps.run).toHaveBeenCalledWith(expect.objectContaining({ out: "/out.pdf", paths: ["/r/a.md", "/r/b.md"], title: "r", format: "pdf", contents: "sections", preset: expect.objectContaining({ id: "report" }) }));
    expect(checks()).toContain("Exporting 2 chapters…"); press(rows()[0], "ArrowDown", true); expect(titles()).toEqual(["One", "Two"]);
    done(); await vi.waitFor(() => expect(document.querySelector(".combine-sheet")).toBeNull());
  });
  it("keeps the list after a cancelled save panel and after a failure", async () => {
    const deps = setup(["/r/a.md", "/r/b.md"], { pickOut: vi.fn(async () => null as string | null), run: vi.fn(async () => { throw "bad picture"; }) }); await settled();
    button("Export…").click(); await vi.waitFor(() => expect(checks()).not.toContain("Exporting"));
    expect(deps.run).not.toHaveBeenCalled(); expect(button("Export…").disabled).toBe(false);
    vi.mocked(deps.pickOut).mockResolvedValue("/out.pdf"); button("Export…").click();
    await vi.waitFor(() => expect(checks()).toContain("Not exported: bad picture")); expect(titles()).toEqual(["One", "Two"]); expect(button("Export…").disabled).toBe(false);
  });
  it("says a failure in a toast when the sheet was closed meanwhile", async () => {
    let fail = (_: Error): void => {};
    const deps = setup(["/r/a.md", "/r/b.md"], { run: vi.fn(() => new Promise<void>((_, reject) => { fail = reject; })) }); await settled();
    button("Export…").click(); await vi.waitFor(() => expect(deps.run).toHaveBeenCalled());
    button("Close").click(); fail(new Error("late")); await vi.waitFor(() => expect(deps.toast).toHaveBeenCalledWith("Export failed: late"));
  });
  it("copies the list as links and limits it", async () => {
    const deps = setup(["/r/a.md", "/r/sub/c.md"]); await settled();
    button("Copy as links").click(); await vi.waitFor(() => expect(deps.copy).toHaveBeenCalledWith("- [One](a.md)\n- [Three](sub/c.md)"));
    document.body.replaceChildren();
    setup(Array.from({ length: COMBINE_LIMIT + 5 }, (_, i) => `/r/${i}.md`), { read: async () => ({ text: "x", dirty: false }) }); await settled();
    expect(rows()).toHaveLength(COMBINE_LIMIT); expect(checks()).toContain(`Only the first ${COMBINE_LIMIT} notes`); expect(button("Add note…").disabled).toBe(true);
  });
});

describe("exporting combined notes", () => {
  const notes = { folder: "/r", read: async (path: string) => ({ text: FILES[path], dirty: false }), stat: async () => true, library: async () => ({ status: "none" as const }) };
  const settings = parseSettings("{}"), report = presetsFor(settings.export).find(p => p.id === "report")!;
  it("sends one page with the sheet's title and contents, and remembers the choices", async () => {
    mocks.invoke.mockResolvedValue(undefined); const saveSettings = vi.fn(), toast = vi.fn();
    await exportCombined({ out: "/o/Guide.pdf", paths: ["/r/b.md", "/r/a.md"], title: "Guide", format: "pdf", preset: report, contents: "chapters", fonts: [] }, notes, { settings: () => settings, saveSettings, toast });
    const [command, args] = mocks.invoke.mock.calls[0];
    expect(command).toBe("export_pdf_html"); expect(args).toMatchObject({ out: "/o/Guide.pdf", resourceDir: "/r", citations: null, combined: { title: "Guide", contents: "chapters" }, meta: { title: "" } });
    expect(args.html.indexOf(">Two</h1>")).toBeLessThan(args.html.indexOf(">One</h1>")); expect(toast).toHaveBeenCalledWith("Exported Guide.pdf");
    const saved = saveSettings.mock.calls[0][0]; expect(saved.export.last).toMatchObject({ pdf: settings.export.last.pdf, combine: { format: "pdf", preset: "report", contents: "chapters" } });
    expect(lastCombine(parsePresets(JSON.parse(JSON.stringify(saved.export))))).toEqual({ format: "pdf", preset: "report", contents: "chapters" });
  });
  it("gives a short reason, and the name of a picture that can't be drawn", async () => {
    vi.stubGlobal("createImageBitmap", async (blob: Blob) => { if (blob.size === 3) throw new Error("no"); });
    mocks.bytes.mockImplementation(async (path: string) => { if (path.endsWith("gone.png")) throw new Error("no"); return new Uint8Array(path === "/r/sub/bad one.png" ? 3 : 9); });
    const run = () => exportCombined({ out: "/o.pdf", paths: ["/r/a.md", "/r/sub/c.md"], title: "", format: "pdf", preset: report, contents: "none", fonts: [] }, { ...notes, read: async () => ({ text: "![a](gone.png) ![b](ok.png) ![c](<bad one.png>)", dirty: false }) }, { settings: () => settings, saveSettings: vi.fn(), toast: vi.fn() });
    mocks.invoke.mockRejectedValueOnce("[WARNING] Could not fetch resource x\nerror: failed to decode image (Invalid PNG signature.)\n  ┌─ /private/var/T/a.typ:2:5\n");
    await expect(run()).rejects.toThrow(/^sub\/bad one\.png is damaged or not a picture\.$/);
    mocks.invoke.mockRejectedValueOnce("error: unknown font\n ┌─ /private/var/T/a.typ"); await expect(run()).rejects.toThrow(/^unknown font$/);
    mocks.invoke.mockRejectedValueOnce("The export took longer than two minutes and was stopped."); await expect(run()).rejects.toThrow("longer than two minutes");
    vi.unstubAllGlobals();
  });
  it("writes nothing when a note is gone, and ignores bad saved choices", async () => {
    await expect(exportCombined({ out: "/o.pdf", paths: ["/r/a.md", "/r/z.md"], title: "", format: "pdf", preset: report, contents: "none", fonts: [] }, { ...notes, read: async path => { if (path === "/r/z.md") throw new Error("/secret/path"); return { text: "x", dirty: false }; } }, { settings: () => settings, saveSettings: vi.fn(), toast: vi.fn() })).rejects.toThrow("z.md can't be read.");
    expect(mocks.invoke).not.toHaveBeenCalled();
    expect(lastCombine({ ...settings.export, last: { ...settings.export.last, combine: { format: "exe", preset: "nope", contents: 4 } as never } })).toEqual({ format: "pdf", preset: "report", contents: "chapters" });
  });
});
