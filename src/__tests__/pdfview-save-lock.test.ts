import { beforeEach, expect, it, vi } from "vitest";
import { installTestDom } from "./setup";
import { addPdfEditOperation, createPdfEditDocument, pdfSourceDigest, serializePdfEditDocument } from "../pdf-edit-document";

const io = vi.hoisted(() => ({ draft: null as string | null, finishWrite: () => {}, wrote: false }));
vi.mock("../pdf-annotations/controller", () => ({ createAnnotationController: () => ({ destroy: () => {}, edit: () => {}, copy: () => {} }) }));
vi.mock("../pdf-annotations/store", () => ({
  AnnotationStore: { load: vi.fn(async (path: string, digest: string, pages: number) => ({
    document: { path, digest, pages, annotations: [] }, changed: false,
    keepDigest: vi.fn(), destroy: vi.fn(),
  })) },
}));
vi.mock("../recovery", () => ({ manualBinarySnapshot: vi.fn(async () => {}) }));
vi.mock("../pdf-edit-writer", () => ({ writeEditedPdfWithReport: vi.fn(async () => ({ bytes: new Uint8Array([9]), directFallback: 0 })) }));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async (command: string) => {
    if (command === "pdf_draft_read") return io.draft;
    if (command === "pdf_draft_write") return null;
    if (command === "file_stat") return { mtimeMs: 1, size: 3 };
    if (command === "read_file_bytes") return new Uint8Array([1, 2, 3]).buffer;
    if (command === "backup_file") return "/backup/a.pdf";
    if (command === "save_bytes") return new Promise<void>((resolve) => { io.finishWrite = () => { io.wrote = true; resolve(); }; });
    return null;
  }),
}));
vi.mock("@tauri-apps/plugin-dialog", () => ({ confirm: vi.fn(async () => true) }));
vi.mock("../files", () => ({ pickExportPath: vi.fn(), pickImagePath: vi.fn() }));
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "worker.js" }));
vi.mock("pdfjs-dist", () => ({
  GlobalWorkerOptions: {},
  getDocument: () => ({ promise: Promise.resolve({ numPages: 0, getMetadata: async () => ({ info: {} }) }), destroy: vi.fn() }),
}));

import { PDF_SAVE_EVENT, renderPdf } from "../pdfview";

const path = "/notes/a.pdf";
beforeEach(async () => {
  installTestDom();
  Object.assign(window, { document });
  Object.assign(globalThis, { HTMLInputElement: class {}, HTMLTextAreaElement: class {} });
  io.wrote = false;
  const edited = addPdfEditOperation(createPdfEditDocument(path), { page: 1, width: 600, height: 800 },
    { id: "op1", type: "textBox", page: 1, rect: { x: 10, y: 10, width: 100, height: 20 }, text: "Hi", style: { fontFamily: "Helvetica", fontSize: 12, color: "#000000", bold: false, italic: false, align: "left", opacity: 1 } } as never);
  io.draft = serializePdfEditDocument({ ...edited, sourceDigest: await pdfSourceDigest(new Uint8Array([1, 2, 3])) });
});
const until = async (done: () => boolean) => { for (let i = 0; i < 50 && !done(); i++) await new Promise((r) => setTimeout(r, 0)); };

it("takes no edits on the pages or in the inspector while a save writes", async () => {
  const host = document.createElement("div");
  const handle = await renderPdf(host, path);
  const pages = host.querySelector(".pdf-document") as HTMLElement & { inert?: boolean };
  host.dispatchEvent(new Event(PDF_SAVE_EVENT));
  await until(() => pages.inert === true);
  expect(pages.inert).toBe(true);
  expect(io.wrote).toBe(false);

  io.finishWrite();
  await until(() => pages.inert === false);
  expect(io.wrote).toBe(true);
  expect(pages.inert).toBe(false);
  handle.destroy();
});
