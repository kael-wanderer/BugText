// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

const appendNote = vi.fn(async (folder: string, relative: string, _text: string) => `${folder}/${relative}`);
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => ({})) }));
vi.mock("../recovery", () => ({ recordStat: vi.fn(async () => {}) }));
vi.mock("../templates/library", () => ({
  appendNote: (folder: string, relative: string, text: string) => appendNote(folder, relative, text),
  createFromTemplate: vi.fn(async () => "/notes/Daily/x.md"),
  createTemplateFile: vi.fn(),
  listTemplates: vi.fn(async () => []),
  readTemplate: vi.fn(),
  templatesFolder: vi.fn(),
}));

import { createTemplateActions, type TemplateHost } from "../templates/actions";
import { DEFAULT_SETTINGS } from "../settings";

function actions(folder: string | null = "/notes") {
  const host = {
    host: () => document.body,
    getFolder: () => folder,
    getTemplates: () => DEFAULT_SETTINGS.templates,
    setLastUsed: vi.fn(),
    refreshExplorer: vi.fn(async () => {}),
    revealInExplorer: vi.fn(async () => {}),
    openPath: vi.fn(async () => {}),
    openUntitled: vi.fn(),
    placeCursor: vi.fn(),
    revealInFinder: vi.fn(async () => {}),
    findOpenTab: () => null,
    appendToTab: vi.fn(),
    afterDiskWrite: vi.fn(),
  } as unknown as TemplateHost;
  return createTemplateActions(host);
}

describe("Quick Note requests from the panel", () => {
  it("resolves today's daily note", async () => {
    const result = await actions().remote("resolve", "r1", null);
    expect(result.relative).toMatch(/^Daily\/\d{4}-\d{2}-\d{2}\.md$/);
  });

  it("writes a repeated request id once", async () => {
    appendNote.mockClear();
    const a = actions();
    const [one, two] = await Promise.all([a.remote("add", "same", "hello"), a.remote("add", "same", "hello")]);
    expect(one).toEqual(two);
    expect(appendNote).toHaveBeenCalledTimes(1);
    expect(appendNote.mock.calls[0][2]).toMatch(/^- \d\d:\d\d hello$/);
  });

  it("refuses empty text, unknown kinds and a window with no folder", async () => {
    await expect(actions().remote("add", "e", "   ")).rejects.toThrow("Nothing to add.");
    await expect(actions().remote("delete", "e", "x")).rejects.toThrow("Nothing to add.");
    await expect(actions(null).remote("resolve", "e", null)).rejects.toThrow("Open a folder in BugText first.");
  });
});
