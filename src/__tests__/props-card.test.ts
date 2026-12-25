import { loadProperties } from "../properties/loader";
await loadProperties();
import { beforeEach, describe, expect, it, vi } from "vitest";
import { installTestDom } from "./setup";
import { createPropertiesCard } from "../properties/card";

const fold = (folded = false) => { const state = { folded: () => folded, set: vi.fn((next: boolean) => { folded = next; }), goToStart: vi.fn() }; return state; };

beforeEach(() => installTestDom());
describe("properties card", () => {
  it("renders values as text and shows source", () => {
    const host = document.createElement("div"); const source = fold();
    const card = createPropertiesCard(host, () => '---\ntags: [one, two]\ndate: 2026-10-29\ncount: 1\nchecked: true\ntext: "<img src=x onerror=alert(1)>"\n---\n', source);
    card.render();
    host.querySelector<HTMLButtonElement>("[aria-expanded]")!.click();
    expect(host.querySelectorAll(".properties-row")).toHaveLength(5);
    expect(host.querySelectorAll(".properties-chip")).toHaveLength(2);
    expect(host.textContent).toContain("<img src=x onerror=alert(1)>");
    expect(host.querySelector("img")).toBeNull();
    const toggle = () => host.querySelector<HTMLButtonElement>(".properties-source")!;
    toggle().click(); expect(source.set).toHaveBeenLastCalledWith(true); expect(source.goToStart).not.toHaveBeenCalled(); expect(toggle().textContent).toBe("Show source");
    toggle().click(); expect(source.set).toHaveBeenLastCalledWith(false); expect(source.goToStart).toHaveBeenCalledOnce(); expect(toggle().textContent).toBe("Hide source");
  });
  it("shows errors and hides without frontmatter", () => {
    const host = document.createElement("div"); let source = "---\nx: [\n---\n";
    const card = createPropertiesCard(host, () => source, fold()); card.render();
    expect(host.textContent).toContain("Properties could not be read — line 3:");
    expect(host.querySelectorAll(".properties-row")).toHaveLength(0);
    source = "plain"; card.render(); expect(host.hidden).toBe(true);
  });
});

it("opens folded source that has an error or lost its closing line", () => {
  for (const broken of ["---\nx: [\n---\n", "---\nx: 1\n"]) {
    const host = document.createElement("div"); let source = "---\nx: 1\n---\n"; const state = fold(true);
    const card = createPropertiesCard(host, () => source, state, vi.fn()); card.render();
    expect(state.folded()).toBe(true);
    source = broken; card.render();
    expect(state.folded()).toBe(false); expect(state.goToStart, "the cursor stays where the user types").not.toHaveBeenCalled();
    expect(host.querySelector(".properties-source")).toBeNull();
  }
});

it("removes a chip through one bound edit and refuses invalid YAML", () => {
  let source = "---\ntags: [one, two]\n---\nbody";
  const host = document.createElement("div"); const apply = vi.fn((current, edit) => {
    expect(current).toBe(source); source = source.slice(0, edit.from) + edit.insert + source.slice(edit.to); return true;
  });
  const card = createPropertiesCard(host, () => source, fold(), apply); card.render();
  host.querySelector<HTMLButtonElement>("[aria-expanded]")!.click();
  const chip = host.querySelector(".properties-chip")!;
  chip.querySelector("button")!.click();
  expect(apply).toHaveBeenCalledOnce(); expect(source).toContain("tags: [ two ]");
  source = "---\nx: [\n---\n"; card.render();
  expect(host.querySelectorAll("input")).toHaveLength(0);
  expect(apply).toHaveBeenCalledOnce();
});

it("starts compact, never writes on toggling and remembers each tab", () => {
  let id = "compact-a"; const apply = vi.fn(); const host = document.createElement("div");
  const card = createPropertiesCard(host, () => "---\nstatus: Active\ntags: [a, b, c]\n---\nbody", fold(), apply, () => id);
  card.render(); expect(host.textContent).toContain("Active · #a · #b · +1");
  expect(host.querySelectorAll(".properties-row")).toHaveLength(0);
  host.querySelector<HTMLButtonElement>("[aria-expanded]")!.click();
  id = "compact-b"; card.reset(); expect(host.querySelectorAll(".properties-row")).toHaveLength(0);
  id = "compact-a"; card.reset(); expect(host.querySelectorAll(".properties-row")).toHaveLength(2);
  expect(apply).not.toHaveBeenCalled();
});

it("keeps expansion per tab and forgets it when the tab closes", async () => {
  const { forgetPropertiesExpansion } = await import("../properties/card");
  const host = document.createElement("div");
  let tabId = "tab-a";
  const card = createPropertiesCard(host, () => "---\ntags: [one]\n---\n", fold(), undefined, () => tabId);
  card.render();
  const toggle = () => host.querySelector<HTMLButtonElement>("[aria-expanded]")!;
  toggle().click();
  expect(toggle().getAttribute("aria-expanded")).toBe("true");
  tabId = "tab-b"; card.render();
  expect(toggle().getAttribute("aria-expanded")).toBe("false");
  tabId = "tab-a"; card.render();
  expect(toggle().getAttribute("aria-expanded")).toBe("true");
  forgetPropertiesExpansion("tab-a"); card.render();
  expect(toggle().getAttribute("aria-expanded")).toBe("false");
});

it("shows a chip for a known status only", () => {
  const host = document.createElement("div");
  let source = "---\nstatus: Draft\n---\nbody";
  const card = createPropertiesCard(host, () => source, fold()); card.render();
  const chip = host.querySelector(".lifecycle-chip");
  expect(chip?.className).toBe("lifecycle-chip is-draft");
  expect(chip?.textContent).toBe("draft");
  source = "---\nstatus: archived\n---\nbody"; card.render();
  expect(host.querySelector(".lifecycle-chip")).toBeNull();
});
