/** Machine-readable reasons an MCP tool call was refused. Agents branch on these. */
export type McpErrorCode =
  | "not_found"
  | "outside_folder"
  | "extension"
  | "too_large"
  | "invalid_args"
  | "out_of_range"
  | "edit_failed"
  | "stale_revision"
  | "conflict"
  | "exists"
  | "snapshot_failed"
  | "timeout"
  | "failed";

export type McpFailure = { ok: false; error: string; code: McpErrorCode };

export const MESSAGES = {
  outside: "That path is outside the folders open in BugText.",
  extension: "Only .md, .markdown and .txt notes are supported.",
  markdownOnly: "Only .md and .markdown notes have properties and links.",
  tooLarge: "The note is larger than 1 MB.",
  snapshotFailed: "Could not save a recovery copy, so the note was not changed. Try again.",
  conflict: "The note changed while the edit was being applied, so it was not changed. Read it again.",
  diskConflict: "Another app changed the file while the note has unsaved edits in BugText, so it was not changed. Ask the person to save or reload it in BugText first.",
  exists: "Already exists — use update_note.",
  eitherEditsOrText: "Pass either edits or text.",
} as const;

export function failure(code: McpErrorCode, error: string): McpFailure {
  return { ok: false, error, code };
}
