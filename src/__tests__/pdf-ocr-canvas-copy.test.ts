import { expect, it, vi } from "vitest";

const seen = vi.hoisted(() => ({ image: null as unknown }));
vi.mock("tesseract.js", () => ({
  createWorker: async () => ({
    recognize: async (image: { width: number; height: number }) => {
      seen.image = image;
      return { data: { blocks: [{ text: "Hello", confidence: 90, bbox: { x0: 0, y0: 0, x1: image.width, y1: image.height } }], text: "Hello", confidence: 90 } };
    },
    terminate: async () => {},
  }),
}));

import { recognizePdfPageCanvas } from "../pdf-ocr";

it("reads a copy of the page canvas, so releasing the page meanwhile changes nothing", async () => {
  const drawn: unknown[] = [];
  const copy = { width: 0, height: 0, getContext: () => ({ drawImage: (source: unknown) => drawn.push(source) }) };
  const pageCanvas = { width: 200, height: 100, ownerDocument: { createElement: () => copy } };
  const running = recognizePdfPageCanvas(pageCanvas as unknown as HTMLCanvasElement, { page: 1, width: 400, height: 200 });
  // The page scrolls away and its canvas is released before the recognizer starts.
  pageCanvas.width = 0; pageCanvas.height = 0;
  const [operation] = await running;
  expect(drawn).toEqual([pageCanvas]);
  expect(seen.image).toBe(copy);
  expect(operation.rect).toMatchObject({ width: 400, height: 200 });
});
