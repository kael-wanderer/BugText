import { exportMarkdown, type Annotation, type ExportOptions } from "./model";
export type ExportDestination = "new" | "insert" | "copy";
export function showAnnotationExport(options: {
  /** The control that opened the sheet; focus returns to it on close. Defaults to the focused element. */
  returnFocus?: HTMLElement | null;
  items: Annotation[]; title: string; path: string; initialName: string; newDir: string; noteDir: string | null; folder: string | null;
  run(destination: ExportDestination, name: string, content: string): Promise<void>;
}): void {
  const overlay = document.createElement("div"); overlay.className = "workspace-sheet-overlay";
  const sheet = document.createElement("div"); sheet.className = "workspace-sheet pdf-annotation-export"; sheet.setAttribute("role", "dialog"); sheet.setAttribute("aria-label", "Export annotations");
  const title = document.createElement("h2"); title.textContent = "Export annotations";
  const destination = document.createElement("select"); destination.setAttribute("aria-label", "Destination");
  for (const [value, text] of [["new", "New note"], ["insert", "Insert into current note"], ["copy", "Copy to clipboard"]] as const) {
    const option = document.createElement("option"); option.value = value; option.textContent = text; option.disabled = value === "new" ? !options.folder : value === "insert" && !options.noteDir; destination.append(option);
  }
  if (!options.folder) destination.value = options.noteDir ? "insert" : "copy";
  const name = document.createElement("input"); name.value = options.initialName; name.setAttribute("aria-label", "Note name");
  const include = document.createElement("div"); include.className = "pdf-export-options";
  const switches: { key: keyof ExportOptions; label: string }[] = [{ key: "quotes", label: "Quotes" }, { key: "comments", label: "Comments" }, { key: "pageLinks", label: "Page links" }, { key: "groupByPage", label: "Group by page" }];
  const flags = {} as Record<keyof ExportOptions, HTMLInputElement>;
  for (const { key, label } of switches) { const wrapper = document.createElement("label"); const check = document.createElement("input"); check.type = "checkbox"; check.checked = true; flags[key] = check; wrapper.append(check, document.createTextNode(` ${label}`)); include.append(wrapper); check.addEventListener("change", update); }
  const preview = document.createElement("pre"); preview.className = "pdf-export-preview";
  const previewNote = document.createElement("p"); previewNote.className = "pdf-export-preview-note"; previewNote.hidden = true;
  const error = document.createElement("p"); error.setAttribute("role", "alert");
  const actions = document.createElement("div"); actions.className = "pdf-ins-actions";
  const cancel = document.createElement("button"); cancel.type = "button"; cancel.textContent = "Cancel";
  const submit = document.createElement("button"); submit.type = "button"; submit.textContent = "Export";
  actions.append(cancel, submit); sheet.append(title, destination, name, include, preview, previewNote, error, actions); overlay.append(sheet); document.body.append(overlay);
  function content(): string {
    const dest = destination.value as ExportDestination;
    const dir = dest === "new" ? options.newDir : dest === "insert" ? options.noteDir ?? options.newDir : options.folder ?? options.newDir;
    return exportMarkdown(options.items, { quotes: flags.quotes.checked, comments: flags.comments.checked, pageLinks: flags.pageLinks.checked, groupByPage: flags.groupByPage.checked }, options.title, options.path, dir);
  }
  function update(): void {
    name.hidden = destination.value !== "new";
    const lines = content().split("\n");
    preview.textContent = lines.slice(0, 20).join("\n");
    previewNote.hidden = lines.length <= 20; previewNote.textContent = lines.length > 20 ? `First 20 of ${lines.length} lines` : "";
  }
  const opener = options.returnFocus ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const close = (): void => { overlay.remove(); opener?.focus(); };
  destination.addEventListener("change", update); cancel.addEventListener("click", close);
  overlay.addEventListener("keydown", (event) => { if (event.key === "Escape") { event.stopPropagation(); close(); } });
  submit.addEventListener("click", () => { submit.disabled = true; void options.run(destination.value as ExportDestination, name.value, content()).then(close, (reason) => { error.textContent = String(reason); submit.disabled = false; }); });
  update(); destination.focus();
}
