/** Commands that only make sense with a project folder; Simple windows leave them out. */
const PROJECT_ONLY = new Set([
  "show_table_view",
  "view.project_overview",
  "file.new_typed_note",
  "export.combine",
  "file.import_web",
  "file.import_word",
  "file.import_csv",
  "file.apply_note_type",
  "file.mark_superseded",
  "edit.extract_note",
  "edit.show_tasks",
  "file.save_workspace",
  "file.close_workspace",
  "perf.diagnostics",
  "view.folder_graph",
  "sub",
  "explorer",
]);

export function withoutProjectCommands<T extends { id: string }>(items: T[]): T[] {
  return items.filter(item => !PROJECT_ONLY.has(item.id));
}
