import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), message: vi.fn(async () => {}), read: vi.fn(), write: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: mocks.invoke }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ message: mocks.message }));
vi.mock("../filesys", () => ({ getAISettingsFile: mocks.read }));
vi.mock("../files", () => ({ writeSettingsFile: mocks.write }));
import { DEFAULT_AI_SETTINGS_JSON, parseAISettings } from "../ai/aisettings";
import { createAISettingsStore } from "../ai/aisettings-store";

const PATH = "/config/agent.json";
const withKey = JSON.stringify({ providers: [{ id: "openai", type: "http", key: "sk-secret" }] });
const file = (contents: string) => mocks.read.mockResolvedValue({ path: PATH, contents });
const setup = () => {
  const changed = vi.fn(), saved = vi.fn();
  return { store: createAISettingsStore({ changed, saved }), changed, saved };
};

describe("AI settings store", () => {
  beforeEach(() => {
    for (const mock of Object.values(mocks)) mock.mockReset();
    mocks.invoke.mockResolvedValue(false);
    mocks.write.mockResolvedValue(undefined);
  });

  it("loads a current file without writing it, then allows saving", async () => {
    file(DEFAULT_AI_SETTINGS_JSON);
    const { store, changed, saved } = setup();
    await store.load();
    expect(store.ready()).toBe(true);
    expect(store.path).toBe(PATH);
    expect(changed).toHaveBeenCalledOnce();
    expect(mocks.write).not.toHaveBeenCalled();
    store.write(store.current);
    await vi.waitFor(() => expect(saved).toHaveBeenCalledOnce());
    expect(mocks.write).toHaveBeenCalledWith("agent", JSON.stringify(store.current, null, 2));
  });

  it("refuses to save before the file is loaded or when it is unreadable", async () => {
    const { store } = setup();
    store.write(parseAISettings("{}"));
    file("{ not json");
    await store.load();
    expect(store.needsLoad()).toBe(true);
    store.write(parseAISettings("{}"));
    expect(mocks.message).toHaveBeenCalledTimes(2);
    expect(mocks.write).not.toHaveBeenCalled();
  });

  it("forgets the path when the file cannot be opened", async () => {
    mocks.read.mockRejectedValue(new Error("denied"));
    const { store } = setup();
    await store.load();
    expect(store.path).toBe("");
    expect(store.needsLoad()).toBe(true);
  });

  it("moves keys to secure storage and takes them out of the file", async () => {
    file(withKey);
    const { store, saved } = setup();
    await store.load();
    expect(mocks.invoke).toHaveBeenCalledWith("set_secret", { id: "openai", secret: "sk-secret" });
    expect(mocks.write).toHaveBeenCalled();
    for (const [, contents] of mocks.write.mock.calls) expect(contents).not.toContain("sk-secret");
    expect(saved).toHaveBeenCalled();
    expect(store.ready()).toBe(true);
  });

  it("leaves the file alone when a key cannot be moved, and retries on the next load", async () => {
    file(withKey);
    mocks.invoke.mockImplementation(async (command: string) => { if (command === "set_secret") throw new Error("locked"); return false; });
    const { store } = setup();
    await store.load();
    expect(mocks.write).not.toHaveBeenCalled();
    expect(store.ready()).toBe(false);
    expect(store.needsLoad()).toBe(true);
    mocks.invoke.mockResolvedValue(false);
    await store.load();
    expect(store.ready()).toBe(true);
  });

  it("keeps the settings in use when another window or a tab saves something unreadable", async () => {
    file(DEFAULT_AI_SETTINGS_JSON);
    const { store } = setup();
    await store.load();
    const before = store.current;
    file("{ broken");
    expect(await store.reread()).toBe(false);
    store.useText("{ broken");
    expect(store.current).toBe(before);
    file(DEFAULT_AI_SETTINGS_JSON);
    expect(await store.reread()).toBe(true);
    expect(store.current).not.toBe(before);
  });
});
