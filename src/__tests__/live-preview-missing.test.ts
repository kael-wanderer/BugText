import { describe, expect, it, vi } from "vitest";
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));
import { configureLinks, noteLinkMissing } from "../links/follow";
import type { LinkIndex } from "../links/index";

function setup(ready: boolean, notes: string[]) {
  const index = { ready, get: (path: string) => (notes.includes(path) ? { path } : undefined) } as unknown as LinkIndex;
  configureLinks({
    index, context: (id) => (id === "t1" ? { path: "/w/a.md", text: "", folder: "/w" } : null),
    open: async () => {}, jump: () => {}, read: async () => "", create: async () => {}, toast: () => {},
  });
}

describe("missing note links in live preview", () => {
  it("flags a relative note link the index does not have", () => {
    setup(true, ["/w/here.md"]);
    expect(noteLinkMissing("t1", "gone.md")).toBe(true);
    expect(noteLinkMissing("t1", "here.md")).toBe(false);
  });
  it("never flags web links, files outside the folder or non-notes", () => {
    setup(true, []);
    expect(noteLinkMissing("t1", "https://example.com/x.md")).toBe(false);
    expect(noteLinkMissing("t1", "../outside.md")).toBe(false);
    expect(noteLinkMissing("t1", "image.png")).toBe(false);
  });
  it("does not flag anything before the index is ready or for an unknown tab", () => {
    setup(false, []);
    expect(noteLinkMissing("t1", "gone.md")).toBe(false);
    setup(true, []);
    expect(noteLinkMissing("nope", "gone.md")).toBe(false);
  });
});
