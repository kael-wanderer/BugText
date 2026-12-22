// The Open and Save panels. Rust shows them and records the choice (pickers.rs), so a
// path counts as chosen only when the owner picked it.
import { invoke } from "@tauri-apps/api/core";

export type PickerFilter = { name: string; extensions: string[] };

/** A file to open and edit ("document"), or only to read ("read"). Null when cancelled. */
export async function pickFile(filters: PickerFilter[], purpose: "document" | "read"): Promise<string | null> {
  return (await invoke<string[]>("pick_open", { filters, multiple: false, purpose }))[0] ?? null;
}

/** Files to read, such as attachments. Empty when cancelled. */
export function pickFiles(): Promise<string[]> {
  return invoke("pick_open", { filters: [], multiple: true, purpose: "read" });
}

export function pickFolder(): Promise<string | null> {
  return invoke("pick_folder");
}

/** Where to save a document, or an export ("export"). Null when cancelled. */
export function pickSave(filters: PickerFilter[], purpose: "document" | "export", defaultPath?: string): Promise<string | null> {
  return invoke("pick_save", { filters, purpose, defaultPath: defaultPath ?? null });
}
