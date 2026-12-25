import { renderMarkdown } from "./preview";
import { staticTaskMarks } from "./preview-tasks";
import { enhancePreview } from "./render-extras";
import { dirOf, isImagePath, isRelativeImageSrc } from "./image-insert";

const PRINT_CSS = `
body{margin:0;background:#fff;color:#111;font:16px/1.65 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
.doc{box-sizing:border-box;max-width:900px;margin:0 auto;padding:48px}
img,svg{max-width:100%;height:auto}
table{border-collapse:collapse;width:100%}
th,td{border:1px solid #bbb;padding:6px 10px;text-align:left}
pre{white-space:pre-wrap}

.doc sup.footnote-ref a { text-decoration: none; color: #345e96; }
.doc .footnotes { font-size: 0.85em; border-top: 1px solid #bbb; margin-top: 14px; padding-top: 8px; }
.doc .footnote-backref { text-decoration: none; margin-left: 0.3em; }


.doc blockquote.callout {
  margin: 0 0 12px;
  padding: 9px 14px;
  color: #111;
  font-style: normal;
  border: 1px solid color-mix(in srgb, var(--callout) 40%, #bbb);
  border-radius: 8px;
  background: color-mix(in srgb, var(--callout) 8%, transparent);
}
.callout-note { --callout: #7fa6d9; }
.callout-tip { --callout: #9fbf7f; }
.callout-important { --callout: #c98fb0; }
.callout-warning { --callout: #e0a356; }
.callout-caution { --callout: #d98a8a; }
.doc .callout-title { color: var(--callout); font-weight: 700; margin: 0 0 2px; }
.doc .callout > :last-child { margin-bottom: 0; }

`;

export function plainCallouts(root: ParentNode): void {
  for (const quote of root.querySelectorAll("blockquote.callout")) {
    quote.removeAttribute("class");
    const title = quote.querySelector(".callout-title");
    if (!title) continue;
    const strong = document.createElement("strong");
    strong.append(...Array.from(title.childNodes));
    title.append(strong);
    title.removeAttribute("class");
  }
}

export function staticFootnotes(root: ParentNode): void {
  for (const link of root.querySelectorAll("sup.footnote-ref a")) {
    link.replaceWith(document.createTextNode(link.textContent ?? ""));
  }
  for (const backref of root.querySelectorAll("a.footnote-backref")) backref.remove();
}

function svgToDataUri(svg: SVGElement): string {
  const xml = new XMLSerializer().serializeToString(svg);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
}

async function svgToPngDataUri(svg: SVGElement): Promise<string> {
  const image = new Image();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error("Could not rasterize diagram"));
    image.src = svgToDataUri(svg);
  });
  const viewBox = (svg as SVGSVGElement).viewBox?.baseVal;
  const width = Math.max(
    image.naturalWidth || viewBox?.width || svg.clientWidth || 1,
    1,
  );
  const height = Math.max(
    image.naturalHeight || viewBox?.height || svg.clientHeight || 1,
    1,
  );
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas rendering is unavailable");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  return canvas.toDataURL("image/png");
}

const IMAGE_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
};

/**
 * Image capture draws the page in this webview, where relative paths mean
 * nothing; embed the note's own images (no `..`, image types only) as data URIs.
 */
export async function inlineLocalImages(
  host: HTMLElement,
  notePath: string,
  read: (path: string) => Promise<Uint8Array>,
): Promise<void> {
  for (const img of Array.from(host.querySelectorAll("img"))) {
    const src = img.getAttribute("src") ?? "";
    if (!isRelativeImageSrc(src)) continue;
    let relative: string;
    try {
      relative = decodeURIComponent(src.split(/[?#]/)[0]);
    } catch {
      continue;
    }
    if (relative.split("/").includes("..") || !isImagePath(relative)) continue;
    const type = IMAGE_TYPES[relative.slice(relative.lastIndexOf(".") + 1).toLowerCase()];
    try {
      const bytes = await read(`${dirOf(notePath)}/${relative.replace(/^(\.\/)+/, "")}`);
      let binary = "";
      for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      img.src = `data:${type};base64,${btoa(binary)}`;
    } catch {
      // Leave it; the capture shows a broken image like the source would.
    }
  }
}

function promoteHeadings(root: HTMLElement): void {
  for (const heading of Array.from(root.querySelectorAll("h2, h3, h4, h5, h6"))) {
    const promoted = document.createElement(`h${Number(heading.tagName[1]) - 1}`);
    for (const attribute of Array.from(heading.attributes)) promoted.setAttribute(attribute.name, attribute.value);
    promoted.append(...Array.from(heading.childNodes));
    heading.replaceWith(promoted);
  }
}

export async function applyExportCitations(host: HTMLElement, options: { result: import("./citations/csl-json").LibraryResult; style: import("./citations/csl-json").CitationStyle; references: boolean }): Promise<{ cited: string[]; missing: string[] }> {
  const { applyCitations } = await import("./citations/apply");
  return applyCitations(host, options.result, options.style, { references: options.references });
}

type RenderOptions = {
    rasterizeSvg: boolean;
    calloutFallback?: boolean;
    firstHeading?: (title: string) => void;
    svgAsImage?: boolean;
    inlineImages?: { notePath: string; read: (path: string) => Promise<Uint8Array> };
    citations?: { result: import("./citations/csl-json").LibraryResult; style: import("./citations/csl-json").CitationStyle; references: boolean };
};

/** A standalone page around rendered notes. */
export function exportPage(content: string): string {
  return (
    "<!doctype html><html><head><meta charset=\"utf-8\">" +
    `<style>${PRINT_CSS}</style></head><body>${content}</body></html>`
  );
}

export async function buildExportHtml(markdown: string, options: RenderOptions): Promise<string> {
  return exportPage((await renderExportArticle(markdown, options)).outerHTML);
}

/** The rendered note with diagrams, tasks, footnotes and callouts ready for export, detached from the page. */
export async function renderExportArticle(markdown: string, options: RenderOptions): Promise<HTMLElement> {
  const host = document.createElement("article");
  host.className = "doc";
  Object.assign(host.style, {
    position: "fixed",
    left: "-10000px",
    top: "0",
    width: "800px",
  });
  host.innerHTML = renderMarkdown(markdown);
  if (options.citations) await applyExportCitations(host, options.citations);
  if (options.firstHeading) {
    const heading = Array.from(host.children).find((child) => /^H[1-6]$/.test(child.tagName));
    options.firstHeading(heading?.textContent?.trim() ?? "");
    heading?.remove();
    // A "# Title" note with "##" sections: once the title moves to the title block, the sections
    // become the top level, so numbering reads "1 Summary" rather than "0.1 Summary".
    if (heading?.tagName === "H1" && !host.querySelector("h1")) promoteHeadings(host);
  }
  staticTaskMarks(host, options.svgAsImage);
  staticFootnotes(host);
  if (options.calloutFallback) plainCallouts(host);
  document.body.appendChild(host);
  try {
    // Exports are printed on a white page, whatever the app theme.
    await enhancePreview(host, { tone: "light" });
    if (options.inlineImages) {
      await inlineLocalImages(host, options.inlineImages.notePath, options.inlineImages.read);
    }
    if (options.svgAsImage) {
      // Pandoc re-serializes inline SVG as HTML (e.g. a bare `style`
      // attribute), which Typst rejects; an image of serialized XML survives.
      for (const svg of Array.from(host.querySelectorAll("svg"))) {
        const image = document.createElement("img");
        image.src = svgToDataUri(svg);
        image.alt = "Rendered diagram";
        svg.replaceWith(image);
      }
    }
    if (options.rasterizeSvg) {
      for (const svg of Array.from(host.querySelectorAll("svg"))) {
        try {
          const image = document.createElement("img");
          image.src = await svgToPngDataUri(svg);
          image.alt = "Rendered diagram";
          svg.replaceWith(image);
        } catch {
          // Keep the original SVG. Pandoc may still preserve it.
        }
      }
    }
    // The off-screen placement above is for rendering only; left in the
    // output it would put image captures of the page outside their frame.
    host.removeAttribute?.("style");
    return host;
  } finally {
    host.remove();
  }
}
