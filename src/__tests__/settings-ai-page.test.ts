import { beforeEach, expect, it, vi } from "vitest";
import { installTestDom } from "./setup";
import { DEFAULT_AI_SETTINGS, type AISettings } from "../ai/aisettings";
import { DEFAULT_SETTINGS } from "../settings";
import { renderUseFor } from "../settings-screen/page-ai-use-for";
import { aiPage } from "../settings-screen/page-ai";
import {
  createSettingsScreen,
  type ScreenDeps,
} from "../settings-screen/screen";
import type { AiPageDeps } from "../settings-screen/page-ai";
let settings: AISettings;
let deps: ScreenDeps & AiPageDeps;
beforeEach(() => {
  installTestDom();
  settings = structuredClone(DEFAULT_AI_SETTINGS);
  settings.connections = [
    {
      id: "evil",
      name: "<img onerror>",
      provider: "openai",
      baseUrl: "https://api.openai.com/v1",
      auth: "bearer",
      textModel: "m",
    },
  ];
  settings.uses.rewrite = {
    engine: { kind: "api", connectionId: "evil" },
    model: "custom",
    effort: "",
  };
  deps = {
    getSettings: () => DEFAULT_SETTINGS,
    getAISettings: () => settings,
    onAISettingsChange: vi.fn((next) => {
      settings = next;
    }),
    onSettingsChange: vi.fn(),
    getClis: () => [],
    rescan: vi.fn(),
    getModelsCache: () => ({}),
    onOpenSettingsFile: vi.fn(),
    onOpenAISettingsFile: vi.fn(),
    
    getActiveTabName: () => null,
    getAppVersion: async () => "1",
    setDockIcon: async () => {},
    isMac: true,
  };
});
it("renders five aligned feature rows and safe connection text", () => {
  const host = document.createElement("div");
  renderUseFor(host, deps);
  const rows = host.querySelectorAll(".st-use-row");
  expect(
    Array.from(rows).map((r) => (r as HTMLElement).dataset.setting),
  ).toEqual([
    "use-chat",
    "use-proofread",
    "use-rewrite",
    "use-summarize",
    "use-outline",
  ]);
  for (const r of rows)
    expect((r as HTMLElement).style.gridTemplateColumns).toBeFalsy();
  expect(host.querySelector("img")).toBeNull();
  expect(host.textContent).toContain("<img onerror>");
});
it("toggles rewrite and resets model when its engine changes", () => {
  const host = document.createElement("div");
  renderUseFor(host, deps);
  const toggle = host.querySelector(
    '[aria-label="Enable Rewrite"]',
  ) as HTMLInputElement;
  toggle.checked = false;
  toggle.dispatchEvent(new Event("change"));
  expect(settings.enabled.rewrite).toBe(false);
  const engine = host.querySelector(
    '[aria-label="Rewrite engine"]',
  ) as HTMLSelectElement;
  engine.value = "none";
  engine.dispatchEvent(new Event("change"));
  expect(settings.uses.rewrite?.model).toBe("");
});
it("disables effort for API engines", () => {
  const host = document.createElement("div");
  renderUseFor(host, deps);
  const effort = host.querySelector(
    '[aria-label="Rewrite effort"]',
  ) as HTMLSelectElement;
  expect(effort.disabled).toBe(true);
  expect(effort.textContent).toContain("No effort");
});
it("shows rail subitems in order", () => {
  for (const id of ["settings-rail", "settings-pane", "ab-settings"]) {
    const el = document.createElement("div");
    el.id = id;
    document.body.append(el);
  }
  const screen = createSettingsScreen(deps, [aiPage]);
  screen.open("ai");
  const items = document
    .getElementById("settings-rail")!
    .querySelectorAll(".st-sub-nav");
  expect(Array.from(items).map((x) => x.textContent)).toEqual([
    "Use for",
    "Actions",
    "Context",
    "Local CLI",
    "API providers",
    "MCP server",
  ]);
});

it("lists AI sub-pages in their own navigation, shown only on the AI page", () => {
  document.body.replaceChildren();
  for (const id of ["settings-rail", "settings-pane", "ab-settings"]) {
    const el = document.createElement("div");
    el.id = id;
    document.body.append(el);
  }
  const screen = createSettingsScreen(deps, [aiPage]);
  screen.open("ai");
  const rail = document.getElementById("settings-rail")!;
  const subNav = rail.querySelector<HTMLElement>(".st-subnav")!;
  expect(rail.querySelector(".st-nav .st-sub-nav")).toBeNull();
  expect(subNav.hidden).toBe(false);
  expect(document.body.classList.contains("settings-ai-sub")).toBe(true);
  screen.open("general");
  expect(subNav.hidden).toBe(true);
  screen.close();
  expect(document.body.classList.contains("settings-ai-sub")).toBe(false);
});

it("tells the app once it has closed, so the editors it hid can measure again", () => {
  document.body.replaceChildren();
  for (const id of ["settings-rail", "settings-pane", "ab-settings"]) {
    const el = document.createElement("div");
    el.id = id;
    document.body.append(el);
  }
  const onClosed = vi.fn(() => {
    // The editors are visible again by the time this runs.
    expect(document.body.classList.contains("settings-active")).toBe(false);
  });
  const screen = createSettingsScreen({ ...deps, onClosed }, [aiPage]);
  screen.close();
  expect(onClosed).not.toHaveBeenCalled(); // closing a closed screen is not a close
  screen.open("general");
  expect(onClosed).not.toHaveBeenCalled();
  screen.close();
  expect(onClosed).toHaveBeenCalledTimes(1);
});

it("puts every feature control on the shared control grid", () => {
  const host = document.createElement("div");
  renderUseFor(host, deps);
  const grids = host.querySelectorAll(".st-use-controls-grid");
  expect(grids).toHaveLength(5);
  expect(Array.from(grids).every((grid) => grid.classList.contains("st-use-controls-grid"))).toBe(true);
});

it("keeps the engine badge outside the select text area", () => {
  settings.uses.chat = { engine: { kind: "cli", tool: "claude" }, model: "", effort: "" };
  const host = document.createElement("div");
  renderUseFor(host, deps);
  const control = host.querySelector(".st-engine-control")!;
  const badge = control.querySelector(".st-engine-badge")!;
  expect(badge.classList.contains("st-engine-badge-inline")).toBe(true);
  expect(control.children[0]).toBe(badge);
});

it("reveals a search hit after its lazy page finishes rendering", async () => {
  for (const id of ["settings-rail", "settings-pane", "ab-settings"]) {
    const node = document.createElement("div"); node.id = id; document.body.append(node);
  }
  let finish!: () => void;
  const screen = createSettingsScreen(deps, [{ id: "ai", render: host => new Promise<void>(resolve => {
    finish = () => { const row = document.createElement("div"); row.dataset.setting = "my-actions"; host.append(row); resolve(); };
  }) }]);
  screen.open("ai");
  const search = document.body.querySelector<HTMLInputElement>('[aria-label="Search settings"]')!;
  search.value = "My actions"; search.dispatchEvent(new Event("input"));
  const result = [...document.getElementById("settings-pane")!.querySelectorAll("button")].find(button => button.textContent?.includes("My actions"));
  expect(result).toBeTruthy(); result!.click();
  finish();
  await vi.waitFor(() => expect(document.body.querySelector('[data-setting="my-actions"]')?.classList.contains("flash")).toBe(true));
  screen.close();
});
