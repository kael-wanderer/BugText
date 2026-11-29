// @vitest-environment jsdom
import { expect, it, vi } from "vitest";

const showToast = vi.fn();
let onAdded: ((path: string) => void) | null = null;
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => ({})) }));
vi.mock("../recovery", () => ({ recordStat: vi.fn(async () => {}) }));
vi.mock("../toast", () => ({ showToast: (...args: unknown[]) => showToast(...args) }));
vi.mock("../templates/quick-note-popover", () => ({
  showQuickNote: async (deps: { onAdded: (path: string) => void }) => { onAdded = deps.onAdded; },
}));

import { createTemplateActions, type TemplateHost } from "../templates/actions";
import { DEFAULT_SETTINGS } from "../settings";

function actions(folder: string | null) {
  const host = {
    host: () => document.body,
    getFolder: () => folder,
    getTemplates: () => DEFAULT_SETTINGS.templates,
    openPath: vi.fn(async () => {}),
  } as unknown as TemplateHost;
  return createTemplateActions(host);
}

it("says where a Quick Note line went, relative to the open folder", async () => {
  actions("/notes/work").quickNote();
  await Promise.resolve();
  onAdded!("/notes/work/Daily/2026-11-29.md");
  expect(showToast.mock.lastCall?.[0]).toBe("Added to Daily/2026-11-29.md");
});

it("asks for a folder instead of opening Quick Note without one", () => {
  onAdded = null;
  actions(null).quickNote();
  expect(onAdded).toBeNull();
  expect(showToast).toHaveBeenLastCalledWith("Open a folder to use Quick Note.");
});
