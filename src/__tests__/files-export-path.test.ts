import { expect, it } from "vitest";
import { exportPathFor } from "../files";

it("suggests the note's own name beside the note", () => {
  expect(exportPathFor("/r/notes/Plan v1.2.md", "pdf")).toBe("/r/notes/Plan v1.2.pdf");
  expect(exportPathFor("Untitled", "docx")).toBe("Untitled.docx");
  expect(exportPathFor("/r/.hidden", "png")).toBe("/r/.hidden.png");
});
