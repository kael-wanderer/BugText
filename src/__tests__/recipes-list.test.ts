// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { describeAction } from "../ai/describe-action";
import { openActionsSheet, statusText } from "../recipes/list";
import { STARTER_ACTIONS } from "../recipes/starters";
import type { Recipe, SavedAction } from "../ai/actions-store";

let host: HTMLElement;
beforeEach(() => { document.body.replaceChildren(); host = document.createElement("div"); document.body.append(host); });
const recipe = (r: Recipe, name = "R"): SavedAction & { recipe: Recipe } =>
  ({ id: name, name, instruction: "Do", result: "answer", input: "note", engine: null, panel: false, recipe: r });
const plain = (over: Partial<SavedAction> = {}): SavedAction =>
  ({ id: "Plain", name: "Plain", instruction: "Do", result: "answer", input: "selection-or-note", engine: null, panel: true, ...over });

describe("describeAction", () => {
  const starter = (name: string) => describeAction(STARTER_ACTIONS.find(s => s.name === name)!);
  it("says what an action reads and where the result goes", () => {
    expect(starter("Meeting notes → decisions, questions, tasks")).toBe("Current note → {{dir}}/{{title}} summary.md");
    expect(starter("Compare reports against my criteria")).toBe("Selected files → research/comparison.md");
    expect(starter("Weekly review")).toBe("Changed in 7 days + completed tasks → Reviews/{{year}}-W{{week}}.md");
    expect(starter("File this note")).toBe("Current note → properties as a diff");
    expect(starter("Translate to English")).toBe("Selection, else whole note → review as a diff");
    expect(starter("Extract action items")).toBe("Selection, else whole note → Chat");
    expect(describeAction(plain({ input: "note" }))).toBe("Whole note → Chat");
    expect(describeAction(recipe({ inputs: [{ kind: "glob", folder: "research", glob: "*.md" }, { kind: "view", viewId: "v" }], output: { kind: "chat" } })))
      .toBe("Notes matching research/*.md + saved view → Chat");
  });
});

describe("statusText", () => {
  const last = { at: "2026-11-12T02:05:00.000Z", output: null, sources: {} };
  const changed: Recipe = { inputs: [{ kind: "changed", days: 7 }], output: { kind: "chat" } };
  const current: Recipe = { inputs: [{ kind: "current-note" }], output: { kind: "chat" } };
  it("maps counts to text", () => {
    expect(statusText(changed, undefined, 3)).toBe("Never run");
    expect(statusText(changed, last, 0)).toBe("Up to date");
    expect(statusText(changed, last, 1)).toBe("1 source changed since last run");
    expect(statusText(changed, last, 4)).toBe("4 sources changed since last run");
  });
  it("shows no count for an action that reads the current note", () => {
    expect(statusText(current, undefined, 2)).toBe("Never run");
    expect(statusText(current, last, 2)).toMatch(/^Last run 12 Nov$/);
  });
});

describe("Actions sheet", () => {
  const weekly = recipe(STARTER_ACTIONS.find(s => s.name === "Weekly review")!.recipe!, "Weekly review");
  const open = (over: Partial<Parameters<typeof openActionsSheet>[1]> = {}) => {
    const deps = { actions: () => [plain(), weekly], status: vi.fn(async () => "4 sources changed since last run"), run: vi.fn(), newAction: vi.fn(), ...over };
    openActionsSheet(host, deps); return deps;
  };
  const press = (label: string, at = 0) => [...host.querySelectorAll("button")].filter(b => b.textContent === label)[at].click();

  it("lists every action in order, and marks and dates only the ones that ask first", async () => {
    const deps = open();
    const rows = [...host.querySelectorAll("li")];
    expect(rows.map(r => r.querySelector("strong")!.textContent)).toEqual(["Plain", "Weekly review"]);
    expect(rows.map(r => r.textContent!.includes("Asks first"))).toEqual([false, true]);
    await vi.waitFor(() => expect(rows[1].textContent).toContain("4 sources changed since last run"));
    expect(deps.status).toHaveBeenCalledTimes(1);
    expect(deps.status).toHaveBeenCalledWith(weekly);
  });

  it("closes, then runs the chosen action", () => {
    for (const [at, id] of [[0, "Plain"], [1, "Weekly review"]] as const) {
      const run = vi.fn(() => expect(host.querySelector(".organize-scrim")).toBeNull());
      open({ run }); press("Run", at);
      expect(run).toHaveBeenCalledWith(expect.objectContaining({ id }));
    }
  });

  it("offers a new action and every starter, with or without actions", () => {
    for (const actions of [[], [plain()]]) {
      const deps = open({ actions: () => actions });
      expect(host.textContent!.includes("No actions yet.")).toBe(!actions.length);
      const menu = host.querySelector<HTMLSelectElement>('[aria-label="Start from"]')!;
      expect([...menu.options].slice(1).map(o => o.textContent)).toEqual(STARTER_ACTIONS.map(s => s.name));
      menu.value = "Weekly review"; menu.dispatchEvent(new Event("change"));
      expect(deps.newAction).toHaveBeenCalledWith(STARTER_ACTIONS.find(s => s.name === "Weekly review"));
      expect(host.querySelector(".organize-scrim")).toBeNull();
      const again = open({ actions: () => actions }); press("New action…");
      expect(again.newAction).toHaveBeenCalledWith();
    }
  });

  it("renders names as text", () => {
    open({ actions: () => [plain({ name: "<img src=x onerror=alert(1)>" })] });
    expect(host.querySelector("img")).toBeNull();
  });
});
