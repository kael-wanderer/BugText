// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

const initialize = vi.fn();
const render = vi.fn();
vi.mock("mermaid", () => ({ default: { initialize, render } }));

import { documentTone, enhancePreview, mermaidResult, watchTone } from "../render-extras";

function block(code: string): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = `<pre><code class="language-mermaid"></code></pre>`;
  root.querySelector("code")!.textContent = code;
  document.body.appendChild(root);
  return root;
}

describe("enhancePreview mermaid config", () => {
  it("initializes strict, plain-label, dagre classic", async () => {
    render.mockResolvedValue({ svg: "<svg></svg>" });
    await enhancePreview(block("graph TD; A-->B"));
    expect(initialize).toHaveBeenCalledTimes(1);
    expect(initialize).toHaveBeenCalledWith(
      expect.objectContaining({
        securityLevel: "strict",
        suppressErrorRendering: true,
        htmlLabels: false,
        flowchart: { htmlLabels: false },
        layout: "dagre",
        look: "classic",
      }),
    );
  });

  it("shows an error instead of throwing on a bad diagram", async () => {
    render.mockRejectedValue(new Error("Parse error"));
    const root = block("nonsense");
    await enhancePreview(root);
    const host = root.querySelector(".mermaid-error");
    expect(host?.textContent).toContain("Mermaid error");
  });
});

it("remembers each diagram's source, line and error", async () => {
  render.mockResolvedValue({ svg: "<svg></svg>" });
  const root = block("graph TD; A-->B");
  root.querySelector("pre")!.setAttribute("data-line", "7");
  await enhancePreview(root);
  const host = root.querySelector<HTMLElement>(".mermaid-rendered")!;
  expect(host.getAttribute("data-line")).toBe("7");
  expect(mermaidResult(host)).toEqual({ code: "graph TD; A-->B", error: null, line: 7 });
});
it("records the error text of a failed diagram", async () => {
  render.mockRejectedValue(new Error("Parse error on line 2"));
  const root = block("nonsense");
  await enhancePreview(root);
  const result = mermaidResult(root.querySelector<HTMLElement>(".mermaid-error")!)!;
  expect(result.error).toContain("Parse error on line 2");
  expect(result.line).toBeNull();
});

it("removes only this render's temporary elements after repeated failures", async () => {
  const root = block("nonsense");
  const unrelated = document.createElement("div");
  unrelated.id = "other-render";
  document.body.append(unrelated);
  const initialChildren = document.body.childElementCount;
  const ids: string[] = [];
  render.mockImplementation(async (id: string) => {
    ids.push(id);
    const wrapper = document.createElement("div");
    wrapper.id = `d${id}`;
    const graphic = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    graphic.id = id;
    document.body.append(wrapper, graphic);
    throw new Error("Parse error");
  });

  for (let pass = 0; pass < 2; pass++) {
    if (pass) {
      const pre = document.createElement("pre");
      const code = document.createElement("code");
      code.className = "language-mermaid";
      code.textContent = "nonsense again";
      pre.append(code);
      root.replaceChildren(pre);
    }
    await enhancePreview(root);
    expect(root.querySelector(".mermaid-error")?.textContent).toContain("Parse error");
    for (const id of ids) {
      expect(document.getElementById(id)).toBeNull();
      expect(document.getElementById(`d${id}`)).toBeNull();
    }
    expect(document.body.childElementCount).toBe(initialChildren);
    expect(unrelated.isConnected).toBe(true);
  }
});

it("keeps the successful SVG inside the preview host while cleaning its temporary wrapper", async () => {
  render.mockImplementation(async (id: string) => {
    const wrapper = document.createElement("div");
    wrapper.id = `d${id}`;
    document.body.append(wrapper);
    return { svg: `<svg id="${id}" xmlns="http://www.w3.org/2000/svg"><text>Diagram</text></svg>` };
  });
  const root = block("graph TD; A-->B");
  await enhancePreview(root);
  const host = root.querySelector(".mermaid-rendered")!;
  const svg = host.querySelector("svg")!;
  expect(svg?.isConnected).toBe(true);
  expect(svg.textContent).toBe("Diagram");
  expect(document.getElementById(svg.id)).toBe(svg);
  expect(document.getElementById(`d${svg.id}`)).toBeNull();
  expect(host.classList.contains("mermaid-error")).toBe(false);
});

describe("Mermaid palette follows the theme", () => {
  const themeOf = (call: unknown[]) => (call[0] as { theme: string }).theme;

  it("draws light themes with Mermaid's light palette and dark themes with its dark one", async () => {
    render.mockResolvedValue({ svg: "<svg></svg>" });
    document.documentElement.dataset.theme = "ayu-light";
    initialize.mockClear();
    await enhancePreview(block("graph TD; A-->B"));
    expect(initialize.mock.calls.map(themeOf)).toEqual(["default"]);

    document.documentElement.dataset.theme = "nord";
    await enhancePreview(block("graph TD; A-->B"));
    expect(initialize.mock.calls.map(themeOf)).toEqual(["default", "dark"]);
  });

  it("does not set Mermaid up again while the tone stays the same", async () => {
    render.mockResolvedValue({ svg: "<svg></svg>" });
    document.documentElement.dataset.theme = "dracula";
    await enhancePreview(block("graph TD; A-->B"));
    initialize.mockClear();
    document.documentElement.dataset.theme = "tokyo-night";
    await enhancePreview(block("graph TD; A-->B"));
    expect(initialize).not.toHaveBeenCalled();
  });

  it("treats an unknown or missing theme as dark", async () => {
    render.mockResolvedValue({ svg: "<svg></svg>" });
    document.documentElement.dataset.theme = "light";
    await enhancePreview(block("graph TD; A-->B"));
    initialize.mockClear();
    document.documentElement.dataset.theme = "<img onerror=x>";
    await enhancePreview(block("graph TD; A-->B"));
    expect(initialize.mock.calls.map(themeOf)).toEqual(["dark"]);
    delete document.documentElement.dataset.theme;
    expect(documentTone()).toBe("dark");
  });

  it("an explicit tone wins over the app theme, and each render gets its own palette", async () => {
    document.documentElement.dataset.theme = "dark";
    const order: string[] = [];
    initialize.mockImplementation((config: { theme: string }) => order.push(`init:${config.theme}`));
    render.mockImplementation(async (id: string) => { order.push(`render:${id}`); return { svg: "<svg></svg>" }; });
    await Promise.all([
      enhancePreview(block("graph TD; A-->B"), { tone: "light" }),
      enhancePreview(block("graph TD; C-->D")),
    ]);
    initialize.mockReset();
    // Each render follows the palette set just before it.
    const kinds = order.map((step) => step.split(":")[0]);
    expect(order[0]).toBe("init:default");
    expect(order).toContain("init:dark");
    expect(order.indexOf("init:dark")).toBeGreaterThan(order.findIndex((s) => s.startsWith("render:")));
    expect(kinds.filter((k) => k === "render")).toHaveLength(2);
  });

  it("keeps rendering after a failed diagram", async () => {
    render.mockRejectedValueOnce(new Error("Parse error")).mockResolvedValueOnce({ svg: "<svg></svg>" });
    const bad = block("nonsense");
    const good = block("graph TD; A-->B");
    await enhancePreview(bad);
    await enhancePreview(good);
    expect(bad.querySelector(".mermaid-error")).not.toBeNull();
    expect(good.querySelector(".mermaid-rendered svg")).not.toBeNull();
  });
});

describe("watchTone", () => {
  it("fires only when the theme crosses between light and dark, and stops when asked", async () => {
    document.documentElement.dataset.theme = "dark";
    const onChange = vi.fn();
    const stop = watchTone(onChange);
    const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

    document.documentElement.dataset.theme = "nord";
    await settle();
    expect(onChange).not.toHaveBeenCalled();

    document.documentElement.dataset.theme = "github-light";
    await settle();
    expect(onChange).toHaveBeenCalledTimes(1);

    document.documentElement.dataset.theme = "solarized-light";
    await settle();
    expect(onChange).toHaveBeenCalledTimes(1);

    stop();
    document.documentElement.dataset.theme = "dark";
    await settle();
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
