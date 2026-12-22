import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";

const FILTERS = [
  {
    name: "Documents",
    extensions: [
      "md", "markdown", "txt", "html", "htm", "pdf",
      "json", "yaml", "yml", "toml", "xml", "csv", "tsv", "css", "js", "ts",
    ],
  },
];

export async function pickOpenPath(): Promise<string | null> {
  const path = await open({ multiple: false, filters: FILTERS });
  return typeof path === "string" ? path : null;
}

export async function pickSavePath(): Promise<string | null> {
  return save({ filters: FILTERS });
}

/** The name an export of `source` (a path, or an unsaved tab's name) starts with. */
export function exportPathFor(source: string, ext: string): string {
  return `${source.replace(/(?<=[^/])\.[^./]+$/, "")}.${ext}`;
}

/** Asks where to save an export; `source` suggests the note's own name and folder. */
export function pickExportPath(ext: string, source?: string): Promise<string | null> {
  return save({
    ...(source ? { defaultPath: exportPathFor(source, ext) } : {}),
    filters: [
      { name: ext.toUpperCase(), extensions: [ext] },
    ],
  }).then((path) => path ?? null);
}

export function pickImagePath(): Promise<string | null> {
  return open({
    multiple: false,
    filters: [
      { name: "Images", extensions: ["png", "jpg", "jpeg"] },
    ],
  }).then((path) => (typeof path === "string" ? path : null));
}

export function writeFile(path: string, contents: string): Promise<void> {
  return invoke("save_file", { path, contents });
}
