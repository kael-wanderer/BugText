import { isLightTheme } from "./theme-catalog";

export type MermaidResult = { code: string; error: string | null; line: number | null };
const results = new WeakMap<HTMLElement, MermaidResult>();

export function mermaidResult(host: HTMLElement): MermaidResult | undefined {
  return results.get(host);
}

/** Light themes get Mermaid's light palette; dark themes its dark one. */
export type MermaidTone = "light" | "dark";

export function documentTone(): MermaidTone {
  return isLightTheme(document.documentElement.dataset.theme ?? "") ? "light" : "dark";
}

/** Calls onChange when the app theme switches between light and dark. Returns a stop function. */
export function watchTone(onChange: () => void): () => void {
  let tone = documentTone();
  const observer = new MutationObserver(() => {
    const next = documentTone();
    if (next === tone) return;
    tone = next;
    onChange();
  });
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

let counter = 0;
let mermaidPromise: Promise<typeof import("mermaid").default> | null = null;

function loadMermaid(): Promise<typeof import("mermaid").default> {
  if (!mermaidPromise) {
    mermaidPromise = import("mermaid").then(({ default: mermaid }) => mermaid);
  }
  return mermaidPromise;
}

let configuredTone: MermaidTone | null = null;
// Mermaid's configuration is global, so renders run one at a time and each
// sets the palette it needs first (an export can draw light while the
// preview of a dark theme draws dark).
let renderQueue: Promise<unknown> = Promise.resolve();

function renderDiagram(
  mermaid: typeof import("mermaid").default,
  tone: MermaidTone,
  id: string,
  code: string,
): Promise<{ svg: string }> {
  const run = renderQueue.then(() => {
    if (configuredTone !== tone) {
      configure(mermaid, tone);
      configuredTone = tone;
    }
    return mermaid.render(id, code);
  });
  renderQueue = run.catch(() => {});
  return run;
}

function configure(mermaid: typeof import("mermaid").default, tone: MermaidTone): void {
  mermaid.initialize({
    startOnLoad: false,
    theme: tone === "light" ? "default" : "dark",
    securityLevel: "strict",
    suppressErrorRendering: true,
    // Plain SVG text labels: PDF export (Typst) cannot draw HTML labels
    // inside <foreignObject>.
    htmlLabels: false,
    flowchart: { htmlLabels: false },
    // Mermaid 12 defaults to the ELK layout (a 1.5 MB lazy chunk) and the
    // "neo" look; keep the Mermaid 11 appearance that export was tuned for.
    layout: "dagre",
    look: "classic",
  });
}

/** Renders the Mermaid blocks in container; tone defaults to the app theme's. */
export async function enhancePreview(
  container: HTMLElement,
  options: { tone?: MermaidTone } = {},
): Promise<void> {
  const blocks =
    container.querySelectorAll<HTMLElement>("code.language-mermaid");
  if (blocks.length === 0) return;

  const mermaid = await loadMermaid();
  const tone = options.tone ?? documentTone();
  await Promise.all(
    Array.from(blocks, async (block) => {
      if (!block.isConnected) return;
      const code = block.textContent ?? "";
      const host = document.createElement("div");
      host.className = "mermaid-rendered";
      const pre = block.closest("pre");
      const sourceLine = Number(pre?.getAttribute("data-line"));
      const line = Number.isInteger(sourceLine) && sourceLine > 0 ? sourceLine : null;
      if (line !== null) host.setAttribute("data-line", String(line));
      const result: MermaidResult = { code, error: null, line };
      results.set(host, result);
      (pre ?? block).replaceWith(host);
      const id = `mmd-${counter++}`;
      try {
        const { svg } = await renderDiagram(mermaid, tone, id, code);
        if (host.isConnected) host.innerHTML = svg;
      } catch (error) {
        result.error = String(error);
        host.textContent = `Mermaid error: ${result.error}`;
        host.classList.add("mermaid-error");
      } finally {
        for (const renderId of [id, `d${id}`]) {
          const leftover = document.getElementById(renderId);
          if (leftover && !host.contains(leftover)) leftover.remove();
        }
      }
    }),
  );
}
