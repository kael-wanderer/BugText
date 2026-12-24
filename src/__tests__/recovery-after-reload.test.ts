// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args) }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ confirm: vi.fn() }));

import { adoptDraft, releaseDraft, restoreDrafts } from "../recovery";

const draft = (id: string, path: string | null, thisRun?: boolean) => ({ id, path, name: id, contents: "text", updatedAt: 1, windowId: "main", ...(thisRun ? { thisRun } : {}) });

beforeEach(() => {
  document.body.innerHTML = "";
  invoke.mockImplementation(async (command: string, args?: { path: string }) => {
    if (command === "recovery_list_drafts") return [draft("mine", "/mine.md"), draft("other", "/other.md"), draft("untitled", null)];
    if (command === "document_owned_elsewhere") return args?.path === "/other.md";
  });
});

const show = async (reloaded: boolean) => {
  const onPending = vi.fn();
  await restoreDrafts({ review: () => {}, restoreAll: () => {}, host: document.body, onPending, reloaded });
  return { onPending, text: document.querySelector(".recovery-banner span")?.textContent };
};

it("after a reload, counts only drafts that are not open in another window", async () => {
  const { onPending, text } = await show(true);
  expect(onPending).toHaveBeenCalledWith(2);
  expect(text).toBe("BugText recovered 2 unsaved documents after this window reloaded.");
});

it("at launch, counts every draft from the last session", async () => {
  const { onPending, text } = await show(false);
  expect(onPending).toHaveBeenCalledWith(3);
  expect(text).toContain("from your last session");
});

it("does not call another open window's unsaved text recovered", async () => {
  invoke.mockImplementation(async (command: string, args?: { path: string }) => {
    if (command === "recovery_list_drafts") return [draft("other", "/other.md", true)];
    if (command === "document_owned_elsewhere") return args?.path === "/other.md";
  });
  const { onPending, text } = await show(false);
  expect(text).toBeUndefined(); expect(onPending).not.toHaveBeenCalled();
});

it("does not offer the unsaved text of a tab that was moved into this window", async () => {
  adoptDraft("mine");
  const { onPending } = await show(false);
  releaseDraft("mine");
  expect(onPending).toHaveBeenCalledWith(2);
});
