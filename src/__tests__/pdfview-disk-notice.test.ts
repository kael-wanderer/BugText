import { beforeEach, expect, it, vi } from "vitest";
import { installTestDom } from "./setup";
import { addPdfEditOperation, createPdfEditDocument, pdfSourceDigest, serializePdfEditDocument } from "../pdf-edit-document";

const disk = vi.hoisted(() => ({ bytes: [1, 2, 3], stamp: 1, draft: null as string | null }));
vi.mock("../pdf-annotations/controller", () => ({ createAnnotationController: () => ({ destroy: () => {}, edit: () => {}, copy: () => {} }) }));
vi.mock("../pdf-annotations/store", () => ({
  AnnotationStore: { load: vi.fn(async (path: string, digest: string, pages: number) => ({
    document: { path, digest, pages, annotations: [] }, changed: false,
    keepDigest: vi.fn(), destroy: vi.fn(),
  })) },
}));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async (command: string) => {
    if (command === "pdf_draft_read") return disk.draft;
    if (command === "pdf_draft_write") return null;
    if (command === "file_stat") return { mtimeMs: disk.stamp, size: disk.bytes.length };
    if (command === "read_file_bytes") return new Uint8Array(disk.bytes).buffer;
    return null;
  }),
}));
vi.mock("@tauri-apps/plugin-dialog", () => ({ confirm: vi.fn() }));
vi.mock("../files", () => ({ pickExportPath: vi.fn(), pickImagePath: vi.fn() }));
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "worker.js" }));
vi.mock("pdfjs-dist", () => ({
  GlobalWorkerOptions: {},
  getDocument: () => ({ promise: Promise.resolve({ numPages: 0, getMetadata: async () => ({ info: {} }) }), destroy: vi.fn() }),
}));

import { renderPdf } from "../pdfview";

const path = "/notes/a.pdf";
beforeEach(async () => {
  installTestDom();
  Object.assign(window, { document });
  Object.assign(globalThis, { HTMLInputElement: class {}, HTMLTextAreaElement: class {} });
  disk.bytes = [1, 2, 3]; disk.stamp = 1;
  // One unsaved edit, made on the bytes now on disk.
  const edited = addPdfEditOperation(createPdfEditDocument(path), { page: 1, width: 600, height: 800 },
    { id: "op1", type: "textBox", page: 1, rect: { x: 10, y: 10, width: 100, height: 20 }, text: "Hi", style: { fontFamily: "Helvetica", fontSize: 12, color: "#000000", bold: false, italic: false, align: "left", opacity: 1 } } as never);
  disk.draft = serializePdfEditDocument({ ...edited, sourceDigest: await pdfSourceDigest(new Uint8Array(disk.bytes)) });
});
const notice = (host: HTMLElement) => host.querySelector(".pdf-disk-notice");

it("shows the disk bar when the PDF changes under unsaved edits", async () => {
  const host = document.createElement("div");
  const handle = await renderPdf(host, path);
  disk.bytes = [1, 2, 3, 4]; disk.stamp = 2;
  await handle.checkDisk();
  expect(notice(host)?.textContent).toContain("This PDF changed on disk.");
  // Inside the sticky toolbar, so it stays in view when the pages are scrolled.
  expect(notice(host)?.parentElement).toBe(host.querySelector(".pdf-toolbar"));
  handle.destroy();
});

it("shows the bar again for a later change after Keep Editing", async () => {
  const host = document.createElement("div");
  const handle = await renderPdf(host, path);
  disk.bytes = [1, 2, 3, 4]; disk.stamp = 2;
  await handle.checkDisk();
  Array.from(notice(host)!.querySelectorAll("button")).find(b => b.textContent === "Keep Editing")!.dispatchEvent(new Event("click"));
  expect(notice(host)).toBeNull();
  await handle.checkDisk();
  expect(notice(host)).toBeNull();
  disk.bytes = [1, 2, 3, 4, 5]; disk.stamp = 3;
  await handle.checkDisk();
  expect(notice(host)).not.toBeNull();
  handle.destroy();
});
