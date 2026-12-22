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

/** BugText's own files that can be open in a tab. */
export type OwnFile = "settings" | "agent" | "actions" | "workspaces";

/** Saves one of BugText's own files by name; Rust knows where they are. */
export function writeSettingsFile(file: OwnFile, contents: string): Promise<void> {
  return invoke("write_settings_file", { file, contents });
}

export function writeFile(path: string, contents: string): Promise<void> {
  return invoke("save_file", { path, contents });
}

/** Saves an open tab. Rust refuses its settings folder as a path, so BugText's own files (`own`,
 *  by path) are saved by name. */
export function saveDocument(path: string, contents: string, own: ReadonlyMap<string, OwnFile>): Promise<void> {
  const file = own.get(path);
  return file ? writeSettingsFile(file, contents) : writeFile(path, contents);
}

/** What Rust answers when the owner did not allow a change (the same text as in path_grants.rs). */
export const NOT_ALLOWED = "Not allowed. This is outside the files and folders you opened in BugText.";

/** The message for a save the owner just refused; null for any other failure. */
export function saveFailure(error: unknown, name: string): string | null {
  const text = error instanceof Error ? error.message : String(error);
  return text === NOT_ALLOWED ? `Not saved. ${name} still has unsaved changes.` : null;
}
