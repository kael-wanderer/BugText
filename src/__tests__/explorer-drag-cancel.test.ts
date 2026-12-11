// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ confirm: vi.fn(), message: vi.fn() }));
import { startPointerDrag } from "../explorer";

const node = { name: "a.md", path: "/notes/a.md", isDir: false, expanded: false, children: [] } as never;
const pointer = (type: string, x: number) => document.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: 0, bubbles: true }));

beforeEach(() => {
  document.body.replaceChildren();
  document.elementFromPoint = () => null;
});

it.each([
  ["the pointer is cancelled", () => pointer("pointercancel", 40)],
  ["Escape is pressed", () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))],
  ["the window loses focus", () => window.dispatchEvent(new Event("blur"))],
])("ends a drag without moving when %s", (_why, cancel) => {
  startPointerDrag(new MouseEvent("pointerdown", { clientX: 0, clientY: 0 }) as PointerEvent, node);
  pointer("pointermove", 40);
  expect(document.querySelector(".tree-drag-ghost")).not.toBeNull();
  cancel();
  expect(document.querySelector(".tree-drag-ghost")).toBeNull();
  pointer("pointermove", 80);
  expect(document.querySelector(".tree-drag-ghost")).toBeNull();
});
