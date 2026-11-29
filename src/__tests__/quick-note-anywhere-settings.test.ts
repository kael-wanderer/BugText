// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { templatesRows } from "../settings-screen/templates-section";
import { DEFAULT_SETTINGS, type Settings } from "../settings";
import type { ScreenDeps } from "../settings-screen/screen";

function mount(anywhere = true) {
  let settings: Settings = { ...DEFAULT_SETTINGS, templates: { ...DEFAULT_SETTINGS.templates, anywhere } };
  const deps = {
    getSettings: () => settings,
    onSettingsChange: vi.fn((next: Settings) => { settings = next; }),
  } as unknown as ScreenDeps;
  document.body.replaceChildren(...templatesRows(deps));
  const key = document.querySelector<HTMLButtonElement>(".st-kbd")!;
  // WebKit on macOS leaves focus on the body after a button click, so keys arrive there.
  const press = (init: KeyboardEventInit) => {
    const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
    document.body.dispatchEvent(event);
    return event;
  };
  return { key, press, settings: () => settings };
}

describe("Quick Note from any app shortcut recorder", () => {
  it("records a shortcut with at least two modifiers", () => {
    const { key, press, settings } = mount();
    key.click();
    expect(key.textContent).toBe("Press keys…");
    press({ key: "k", code: "KeyK", ctrlKey: true, altKey: true, shiftKey: true });
    expect(settings().templates.anywhereShortcut).toBe("Ctrl+Alt+Shift+K");
    expect(key.textContent).not.toBe("Press keys…");
  });

  it("ignores a one-modifier press and stops on Escape without saving", () => {
    const { key, press, settings } = mount();
    key.click();
    press({ key: "k", code: "KeyK", ctrlKey: true });
    expect(key.textContent).toBe("Press keys…");
    // Escape is consumed so it does not also close Settings.
    expect(press({ key: "Escape", code: "Escape" }).defaultPrevented).toBe(true);
    expect(key.textContent).not.toBe("Press keys…");
    expect(settings().templates.anywhereShortcut).toBe("Ctrl+Alt+CmdOrCtrl+N");
  });

  it("stops on a click elsewhere and leaves later keys alone", () => {
    const { key, press, settings } = mount();
    key.click();
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(key.textContent).not.toBe("Press keys…");
    expect(press({ key: "k", code: "KeyK", ctrlKey: true, altKey: true, shiftKey: true }).defaultPrevented).toBe(false);
    expect(settings().templates.anywhereShortcut).toBe("Ctrl+Alt+CmdOrCtrl+N");
  });
});
