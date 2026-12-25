// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), message: vi.fn(async () => {}), pick: vi.fn(), sheet: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: mocks.invoke }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ message: mocks.message }));
vi.mock("../files", () => ({ pickExportPath: mocks.pick }));
vi.mock("../export/export-sheet", () => ({ showExportSheet: mocks.sheet }));
vi.mock("../render-extras", () => ({ enhancePreview: vi.fn(async () => {}) }));
import { createDocumentExport } from "../export/document-export";
import { parseSettings } from "../settings";
import type { WindowView } from "../windowview";

const toast = vi.fn();
const { runFromMenu } = createDocumentExport({
  combine: () => null,
  activeTab: () => ({ id: "t1", path: "/notes/a.md", name: "a.md", dirty: false }),
  activeView: () => ({ editor: { getText: () => "- [ ] open\n- [x] done" } }) as unknown as WindowView,
  settings: () => parseSettings("{}"), saveSettings: vi.fn(), openExportSettings: vi.fn(), toast,
});
const sent = (command: string) => mocks.invoke.mock.calls.find(([name]) => name === command)?.[1] as { html: string } | undefined;

describe("PDF and Word export", () => {
  beforeEach(() => {
    toast.mockReset(); mocks.message.mockClear(); mocks.invoke.mockReset().mockResolvedValue(null);
    mocks.sheet.mockResolvedValue({ action: "export", preset: { id: "standard" }, fonts: [] });
  });

  it("draws task boxes in a PDF and says where it went", async () => {
    mocks.pick.mockResolvedValue("/out/báo cáo.pdf");
    await runFromMenu("doc-pdf");
    await vi.waitFor(() => expect(toast).toHaveBeenCalledExactlyOnceWith("Exported báo cáo.pdf"));
    expect(sent("export_pdf_html")?.html).toMatch(/<img[^>]*alt="To do"/);
    expect(sent("export_pdf_html")?.html).not.toMatch(/[☐☑]/);
  });

  it("keeps the marks as text in Word", async () => {
    mocks.pick.mockResolvedValue("/out/a.docx");
    await runFromMenu("doc-docx");
    await vi.waitFor(() => expect(toast).toHaveBeenCalledExactlyOnceWith("Exported a.docx"));
    expect(sent("export_docx_html")?.html).toContain("☐ open");
  });

  it("reports a failed export and does not call it exported", async () => {
    mocks.pick.mockResolvedValue("/out/a.pdf");
    mocks.invoke.mockImplementation(async (command: string) => { if (command === "export_pdf_html") throw "Typst failed"; return null; });
    await runFromMenu("doc-pdf");
    await vi.waitFor(() => expect(mocks.message).toHaveBeenCalledWith("Typst failed", { title: "Export", kind: "error" }));
    expect(toast).not.toHaveBeenCalled();
  });
});
