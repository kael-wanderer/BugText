import { dirOf, isRelativeImageSrc } from "../image-insert";
import { renderMarkdown } from "../preview";
import type { ExportFormat, ExportPreset } from "./presets";

/** The file a picture's relative `src` names, with `../` followed; null for web, embedded and absolute sources. */
export function picturePath(src: string, notePath: string): string | null {
  if (!isRelativeImageSrc(src)) return null;
  let relative: string;
  try { relative = decodeURIComponent(src.split(/[?#]/)[0]); } catch { return null; }
  if (!relative) return null;
  const parts: string[] = [];
  for (const part of `${dirOf(notePath)}/${relative}`.split("/")) {
    if (part === "..") parts.pop(); else if (part && part !== ".") parts.push(part);
  }
  return `/${parts.join("/")}`;
}

/** Check the same relative image URLs that the preview resolves beside the note. */
export async function missingImages(markdown: string, notePath: string | null, stat: (path: string) => Promise<unknown>): Promise<string[]> {
  if (!notePath) return [];
  // Inert parse: listing images must not start loading them.
  return missingPictures(new DOMParser().parseFromString(renderMarkdown(markdown), "text/html").body, notePath, stat);
}
/** The same for a rendered note; a picture outside `folder` counts as missing. */
export async function missingPictures(root: ParentNode, notePath: string, stat: (path: string) => Promise<unknown>, folder?: string): Promise<string[]> {
  const missing: string[] = [];
  for (const image of Array.from(root.querySelectorAll("img"))) {
    const src = image.getAttribute("src") ?? "", path = picturePath(src, notePath);
    if (!path) continue;
    const name = decodeURIComponent(src.split(/[?#]/)[0]).replace(/^(\.\/)+/, "");
    if (folder !== undefined && !path.startsWith(`${folder}/`)) { missing.push(name); continue; }
    try { if (!(await stat(path))) missing.push(name); } catch { missing.push(name); }
  }
  return missing;
}
export function fontAvailable(font: string | null, fonts: string[]): boolean {
  return font === null || fonts.includes(font);
}
export function exportTitle(mode: "none" | "first-heading" | "file-name", heading: string, path: string | null): string {
  if (mode === "first-heading") return heading;
  if (mode === "file-name") return (path?.split(/[\\/]/).pop() ?? "").replace(/\.[^.]+$/, "");
  return "";
}
export function exportDate(mode: "none" | "export", date = new Date()): string {
  return mode === "export" ? date.toLocaleDateString() : "";
}
/** The preset to send: none for Standard, and no font Typst cannot find. */
export function presetToSend(preset: ExportPreset, format: ExportFormat, fonts: string[]): ExportPreset | null {
  if (preset.id === "standard") return null;
  return format === "pdf" && !fontAvailable(preset.type.font, fonts) ? { ...preset, type: { ...preset.type, font: null } } : preset;
}
