import { invoke } from "@tauri-apps/api/core";
import { pickFile, pickSave } from "./pickers";

const FILTERS = [
  {
    name: "Documents",
    extensions: [
      "md", "markdown", "txt", "html", "htm", "pdf",
      "json", "yaml", "yml", "toml", "xml", "csv", "tsv", "css", "js", "ts",
    ],
  },
];

export function pickOpenPath(): Promise<string | null> {
  return pickFile(FILTERS, "document");
}

export function pickSavePath(): Promise<string | null> {
  return pickSave(FILTERS, "document");
}

/** The name an export of `source` (a path, or an unsaved tab's name) starts with. */
export function exportPathFor(source: string, ext: string): string {
  return `${source.replace(/(?<=[^/])\.[^./]+$/, "")}.${ext}`;
}

/** Asks where to save an export; `source` suggests the note's own name and folder. */
export function pickExportPath(ext: string, source?: string): Promise<string | null> {
  return pickSave([{ name: ext.toUpperCase(), extensions: [ext] }], "export", source && exportPathFor(source, ext));
}

export function pickImagePath(): Promise<string | null> {
  return pickFile([{ name: "Images", extensions: ["png", "jpg", "jpeg"] }], "read");
}

/** Saves BugText's own settings.json or agent.json; Rust knows where they are. */
export function writeSettingsFile(file: "settings" | "agent", contents: string): Promise<void> {
  return invoke("write_settings_file", { file, contents });
}

export function writeFile(path: string, contents: string): Promise<void> {
  return invoke("save_file", { path, contents });
}
