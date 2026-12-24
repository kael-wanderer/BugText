import { expect, it, vi } from "vitest";
import { permitAISettingsSave, type AISettingsLoad } from "../ai/aisettings-write-guard";
it.each<[AISettingsLoad, RegExp]>([
  ["loading", /still loading/],
  ["unreadable", /could not be read/],
  ["keys-not-moved", /API keys/],
])("blocks saving while %s, saying why", (load, reason) => {
  const save = vi.fn();
  const blocked = vi.fn();
  expect(permitAISettingsSave(load, save, blocked)).toBe(false);
  expect(save).not.toHaveBeenCalled();
  expect(blocked).toHaveBeenCalledWith(expect.stringMatching(reason));
});
it("only blames the API keys when keys could not be moved", () => {
  const blocked = vi.fn();
  permitAISettingsSave("unreadable", vi.fn(), blocked);
  expect(blocked.mock.calls[0][0]).not.toMatch(/API keys/);
});
it("permits saving once loaded", () => {
  const save = vi.fn();
  expect(permitAISettingsSave("ready", save, vi.fn())).toBe(true);
  expect(save).toHaveBeenCalledOnce();
});
