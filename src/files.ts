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

export function pickExportPath(ext: string): Promise<string | null> {
  return save({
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
