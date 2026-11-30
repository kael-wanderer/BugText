import katex from "katex";
import { renderMarkdown } from "../preview";
import { enhancePreview } from "../render-extras";
import { sanitizeHtml } from "../sanitize";
import type { BlockRenderer } from "./blocks";

/** Draws a block with the preview's own pipeline: Markdown, then the sanitizer, then Mermaid. */
export const renderBlock: BlockRenderer = (host, block, done) => {
  // renderMarkdown sanitizes its output before it reaches innerHTML.
  host.innerHTML = renderMarkdown(block.source);
  if (block.kind !== "mermaid") { done(); return; }
  // Mermaid needs the host in the document; the editor attaches it right after toDOM.
  setTimeout(() => { void enhancePreview(host).finally(done); }, 0);
};

const mathCache = new Map<string, string>();
/** Inline `$…$` math as sanitized HTML; a render error falls back to the source text. */
export function renderInlineMath(tex: string): string {
  let html = mathCache.get(tex);
  if (html === undefined) {
    html = sanitizeHtml(katex.renderToString(tex, { displayMode: false, throwOnError: false }));
    if (mathCache.size > 500) mathCache.clear();
    mathCache.set(tex, html);
  }
  return html;
}
