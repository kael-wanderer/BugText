import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(), message: vi.fn(async (_text: string, _options?: unknown) => {}), pick: vi.fn(), menu: vi.fn(), svg: vi.fn(),
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: mocks.invoke }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ message: mocks.message }));
vi.mock("../files", () => ({ pickExportPath: mocks.pick }));
vi.mock("../contextmenu", () => ({ showContextMenu: mocks.menu }));
vi.mock("../capture", () => ({ htmlToSvg: mocks.svg, htmlToCanvas: vi.fn() }));
import { createDocumentExport, errorText } from "../export/document-export";
import { parseSettings } from "../settings";
import type { TabMeta } from "../tabops";
import type { WindowView } from "../windowview";

const tab = (path: string): TabMeta => ({ id: "t1", path, name: path.slice(1), dirty: false });
function setup(active?: TabMeta, combine: (() => void) | null = null) {
  const savePdfAs = vi.fn();
  const toast = vi.fn();
  const view = { savePdfAs, editor: { getText: () => "<p>Hi</p>" } } as unknown as WindowView;
  const documentExport = createDocumentExport({
    activeTab: () => active, activeView: () => view, settings: () => parseSettings("{}"), saveSettings: vi.fn(), openExportSettings: vi.fn(), toast, combine: () => combine,
  });
  return { ...documentExport, savePdfAs, toast };
}

describe("document export", () => {
  beforeEach(() => { for (const mock of Object.values(mocks)) mock.mockReset(); });

  it("saves a copy when a PDF is exported as PDF", async () => {
    const { runFromMenu, savePdfAs } = setup(tab("/a.pdf"));
    await runFromMenu("doc-pdf");
    expect(savePdfAs).toHaveBeenCalledOnce();
    expect(mocks.message).not.toHaveBeenCalled();
  });

  it("says so when the format does not fit the document, or nothing is open", async () => {
    await setup(tab("/a.html")).runFromMenu("doc-docx");
    await setup(tab("/a.pdf")).runFromMenu("img-png");
    await setup().runFromMenu("doc-pdf");
    expect(mocks.message).toHaveBeenCalledTimes(3);
    expect(mocks.pick).not.toHaveBeenCalled();
  });

  it("writes an SVG to the chosen file, and nothing when the dialog is cancelled", async () => {
    const { runFromMenu, toast } = setup(tab("/a.html"));
    mocks.svg.mockResolvedValue("<svg/>");
    mocks.pick.mockResolvedValueOnce(null).mockResolvedValueOnce("/out.svg");
    await runFromMenu("img-svg");
    await vi.waitFor(() => expect(mocks.pick).toHaveBeenCalledOnce());
    expect(mocks.invoke).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
    await runFromMenu("img-svg");
    await vi.waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith("save_file", { path: "/out.svg", contents: "<svg/>" }));
    await vi.waitFor(() => expect(toast).toHaveBeenCalledExactlyOnceWith("Exported out.svg"));
  });

  it("shows why an export failed", async () => {
    mocks.svg.mockRejectedValue(new Error("No room"));
    mocks.pick.mockResolvedValue("/out.svg");
    const { runFromMenu, toast } = setup(tab("/a.html"));
    await runFromMenu("img-svg");
    await vi.waitFor(() => expect(mocks.message).toHaveBeenCalledWith("No room", { title: "Export", kind: "error" }));
    expect(toast).not.toHaveBeenCalled();
    expect(errorText("plain")).toBe("plain");
  });

  it("offers the formats of the active document in the toolbar menu", () => {
    setup().openMenu(1, 2);
    expect(mocks.menu).not.toHaveBeenCalled();
    setup(tab("/a.md")).openMenu(1, 2);
    expect(mocks.menu.mock.calls[0][2].map((item: { label: string }) => item.label)).toEqual(["Document", "Image"]);
  });

  it("offers Combine Notes when a folder is open, also without a document", () => {
    const combine = vi.fn();
    setup(tab("/a.md"), combine).openMenu(1, 2);
    expect(mocks.menu.mock.calls[0][2].map((item: { label: string } | "separator") => item === "separator" ? "-" : item.label)).toEqual(["Document", "Image", "-", "Combine Notes…"]);
    setup(undefined, combine).openMenu(1, 2);
    const items = mocks.menu.mock.calls[1][2] as { label: string; action(): void }[];
    expect(items).toHaveLength(1);
    items[0].action();
    expect(combine).toHaveBeenCalledOnce();
  });
});
