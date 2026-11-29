import { describe, expect, it } from "vitest";
import { applyPreset } from "../note-types/model";

describe("apply note type edge cases", () => {
  it("keeps CRLF line endings", () => {
    const source = "---\r\nstatus: draft\r\n---\r\nBody\r\n";
    const { text } = applyPreset(source, { category: "work" }, true);
    expect(text).toBe("---\r\nstatus: draft\r\ncategory: work\r\n---\r\nBody\r\n");
  });
  it("fills empty front matter", () => {
    const { text, added } = applyPreset("---\n---\nBody\n", { status: "planned" }, true);
    expect(added).toEqual(["status"]);
    expect(text).toBe("---\nstatus: planned\n---\nBody\n");
  });
  it("keeps a body with no trailing newline", () => {
    const { text } = applyPreset("---\nstatus: draft\n---\nlast", { tags: ["a"] }, true);
    expect(text).toBe("---\nstatus: draft\ntags: [ a ]\n---\nlast");
  });
  it("keeps blank lines and comments between keys", () => {
    const source = "---\nstatus: draft # inline\n\n# group\ntags: []\n---\n";
    const { text } = applyPreset(source, { category: "x" }, true);
    expect(text.startsWith("---\nstatus: draft # inline\n\n# group\ntags: []\n")).toBe(true);
  });
});
