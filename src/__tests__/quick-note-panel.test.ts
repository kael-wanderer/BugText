// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPanel, type PanelApi } from "../quick-note-panel/panel";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(over: Partial<PanelApi> = {}) {
  document.body.replaceChildren();
  const host = document.createElement("main");
  document.body.append(host);
  let id = 0;
  let day = "2026-11-29";
  const api: PanelApi = {
    target: vi.fn(async () => ({ label: "main", folder: "/notes/work", folderName: "work" })),
    relay: vi.fn(async (kind: string) => (kind === "resolve" ? { relative: "Daily/2026-11-29.md", folderName: "work" } : { relative: "Daily/2026-11-29.md", folderName: "work" })) as PanelApi["relay"],
    close: vi.fn(async () => {}),
    openBugText: vi.fn(async () => {}),
    newId: () => `id-${++id}`,
    today: () => day,
    closeDelay: 0,
    ...over,
  };
  const panel = createPanel(host, api);
  const input = host.querySelector("textarea")!;
  const status = () => host.querySelector(".qnp-status")!.textContent;
  const key = (k: string, extra: KeyboardEventInit = {}) => input.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...extra }));
  const type = (text: string) => { input.value = text; input.dispatchEvent(new Event("input")); };
  return { host, api, panel, input, status, key, type, setDay: (d: string) => { day = d; } };
}

describe("Quick Note panel", () => {
  beforeEach(() => vi.useRealTimers());

  it("does not close a panel opened again before the last add's close delay ran out", async () => {
    vi.useFakeTimers();
    const { panel, api, type, key } = setup({ closeDelay: 900 });
    await panel.opened();
    type("First line");
    key("Enter");
    await vi.advanceTimersByTimeAsync(0);
    await panel.opened();
    await vi.advanceTimersByTimeAsync(1000);
    expect(api.close).not.toHaveBeenCalled();
  });

  it("keeps text typed after reopening while the previous add was still sending", async () => {
    let finish!: (v: unknown) => void;
    const relay = vi.fn((kind: string) => kind === "resolve"
      ? Promise.resolve({ relative: "Daily/2026-11-29.md", folderName: "work" })
      : new Promise((resolve) => { finish = resolve; })) as unknown as PanelApi["relay"];
    const { panel, type, key, input } = setup({ relay });
    await panel.opened();
    type("First line");
    key("Enter");
    await panel.opened();
    type("Second line");
    finish({ relative: "Daily/2026-11-29.md", folderName: "work" });
    await flush();
    expect(input.value).toBe("Second line");
  });

  it("shows the destination and folder before typing", async () => {
    const { panel, status } = setup();
    await panel.opened();
    expect(status()).toBe("→ Daily/2026-11-29.md · work");
  });

  it("adds a line once even when Enter is pressed twice, then closes and restores focus", async () => {
    let finish!: (v: unknown) => void;
    const relay = vi.fn((kind: string) => kind === "resolve"
      ? Promise.resolve({ relative: "Daily/2026-11-29.md", folderName: "work" })
      : new Promise((resolve) => { finish = resolve; })) as unknown as PanelApi["relay"];
    const { panel, api, type, key, input, status } = setup({ relay });
    await panel.opened();
    type("Ask Linh about Sunday");
    key("Enter");
    key("Enter");
    const adds = (relay as unknown as ReturnType<typeof vi.fn>).mock.calls.filter((c) => c[0] === "add");
    expect(adds).toHaveLength(1);
    expect(adds[0]).toEqual(["add", "id-2", "Ask Linh about Sunday"]);
    finish({ relative: "Daily/2026-11-29.md", folderName: "work" });
    await flush(); await flush();
    expect(input.value).toBe("");
    expect(status()).toBe("✓ Added to Daily/2026-11-29.md");
    await flush();
    expect(api.close).toHaveBeenCalledWith(true);
  });

  it("retries a failed add with the same request id", async () => {
    let fail = true;
    const relay = vi.fn(async (kind: string) => {
      if (kind === "resolve") return { relative: "Inbox.md", folderName: "work" };
      if (fail) { fail = false; throw "BugText did not answer. Try again."; }
      return { relative: "Inbox.md", folderName: "work" };
    }) as unknown as PanelApi["relay"];
    const { panel, type, key, status } = setup({ relay });
    await panel.opened();
    type("one line");
    key("Enter"); await flush(); await flush();
    expect(status()).toBe("BugText did not answer. Try again.");
    key("Enter"); await flush(); await flush();
    const ids = (relay as unknown as ReturnType<typeof vi.fn>).mock.calls.filter((c) => c[0] === "add").map((c) => c[1]);
    expect(ids).toEqual(["id-2", "id-2"]);
  });

  it("keeps unsent text when reopened the same day and clears it the next day", async () => {
    const { panel, type, input, setDay } = setup();
    await panel.opened();
    type("half a thought");
    await panel.opened();
    expect(input.value).toBe("half a thought");
    setDay("2026-11-30");
    await panel.opened();
    expect(input.value).toBe("");
  });

  it("offers Open Folder when there is nothing to write to, and adds nothing", async () => {
    const { panel, api, host, status, type, key } = setup({ target: vi.fn(async () => { throw "Open a folder in BugText first."; }) });
    await panel.opened();
    expect(status()).toBe("Open a folder in BugText first.");
    const action = host.querySelector<HTMLButtonElement>(".qnp-action")!;
    expect(action.hidden).toBe(false);
    type("lost?"); key("Enter"); await flush();
    expect((api.relay as unknown as ReturnType<typeof vi.fn>).mock.calls.some((c) => c[0] === "add")).toBe(false);
    action.click();
    expect(api.openBugText).toHaveBeenCalled();
  });

  it("Escape and ⌘W close without adding; ⇧Enter does not add", async () => {
    const { panel, api, type, key } = setup();
    await panel.opened();
    type("x");
    key("Enter", { shiftKey: true });
    key("Escape");
    key("w", { metaKey: true });
    expect((api.relay as unknown as ReturnType<typeof vi.fn>).mock.calls.some((c) => c[0] === "add")).toBe(false);
    expect(api.close).toHaveBeenCalledTimes(2);
  });

  it("renders a hostile destination as text", async () => {
    const relay = vi.fn(async () => ({ relative: "<img src=x onerror=alert(1)>.md", folderName: "w" })) as unknown as PanelApi["relay"];
    const { panel, host } = setup({ relay });
    await panel.opened();
    expect(host.querySelector("img")).toBeNull();
  });
});
