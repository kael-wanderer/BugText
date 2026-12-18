// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { showAnnotationExport } from "../pdf-annotations/export-sheet";
import type { Annotation } from "../pdf-annotations/model";
const item: Annotation = { id: "abc123", group: null, page: 4, rects: [[1, 2, 3, 4]], quote: "<img src=x onerror=alert(1)>", comment: "comment", color: "yellow", created: "", updated: "" };
it("previews as text and exports links relative to the destination", async () => {
  const run = vi.fn(async () => {});
  showAnnotationExport({ items: [item], title: "Paper", path: "/root/papers/a.pdf", initialName: "a — notes.md", folder: "/root", newDir: "/root/papers", noteDir: "/root/notes", run });
  const sheet = document.querySelector<HTMLElement>('[role=dialog]')!;
  expect(sheet.querySelector("img")).toBeNull(); expect(sheet.querySelector("pre")!.textContent).toContain(item.quote);
  expect(sheet.querySelector("pre")!.textContent).toContain("(a.pdf#page=4&annotation=abc123)");
  const select = sheet.querySelector("select")!; select.value = "insert"; select.dispatchEvent(new Event("change"));
  expect(sheet.querySelector("pre")!.textContent).toContain("(../papers/a.pdf#page=4&annotation=abc123)");
  [...sheet.querySelectorAll("button")].find((button) => button.textContent === "Export")!.click();
  await Promise.resolve(); expect(run).toHaveBeenCalledWith("insert", "a — notes.md", expect.stringContaining("../papers/a.pdf"));
});

const many = Array.from({ length: 30 }, (_, i) => ({ ...item, id: `id${i}`, quote: `quote ${i}` }));
const open = (items: Annotation[]) => {
  const opener = document.createElement("button"); opener.textContent = "Export"; document.body.append(opener); opener.focus();
  showAnnotationExport({ items, title: "Paper", path: "/root/a.pdf", initialName: "n.md", folder: "/root", newDir: "/root", noteDir: null, run: async () => {} });
  return opener;
};
it("says when the preview is cut to 20 lines", () => {
  document.body.replaceChildren(); open(many);
  const lines = document.querySelector("pre")!.textContent!.split("\n").length; expect(lines).toBe(20);
  expect(document.querySelector(".pdf-export-preview-note")!.textContent).toMatch(/^First 20 of \d+ lines$/);
  document.body.replaceChildren(); open([item]); expect(document.querySelector<HTMLElement>(".pdf-export-preview-note")!.hidden).toBe(true);
});
it("returns focus to the opener on Escape, Cancel and after export", async () => {
  for (const close of ["escape", "cancel", "export"]) {
    document.body.replaceChildren(); const opener = open([item]); expect(document.activeElement).not.toBe(opener);
    const sheet = document.querySelector<HTMLElement>("[role=dialog]")!;
    if (close === "escape") sheet.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    else [...sheet.querySelectorAll("button")].find((b) => b.textContent === (close === "cancel" ? "Cancel" : "Export"))!.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(document.querySelector("[role=dialog]")).toBeNull(); expect(document.activeElement).toBe(opener);
  }
});
