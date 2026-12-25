/** Runs Combine Notes: opens the sheet with the app's services, then renders, joins and exports the notes. */
import { invoke } from "@tauri-apps/api/core";
import { libraryFor } from "../citations/library";
import { exportPage, renderExportArticle } from "../export-render";
import { readFileBytes } from "../file-bytes";
import { pickExportPath } from "../files";
import { copyText } from "../filesys";
import { basename, parentPath } from "../paths";
import type { Settings } from "../settings";
import { exportDate, presetToSend } from "./checks";
import { combineChapters, type Chapter } from "./combine";
import { readNote, type NoteDeps } from "./combine-check";
import { showCombineSheet, type CombineJob } from "./combine-sheet";

export type CombineDeps = {
  folder: string;
  /** The document's title at first. */
  title: string;
  /** Absolute paths, in order. */
  start: string[];
  /** The note in front, when it is in the folder. */
  active: string | null;
  notes(): string[];
  read(path: string): Promise<{ text: string; dirty: boolean }>;
  settings(): Settings;
  saveSettings(settings: Settings): void;
  openExportSettings(): void;
  toast(text: string): void;
};

export function combineNotes(host: HTMLElement, deps: CombineDeps): void {
  const { folder } = deps;
  const notes: NoteDeps = {
    folder, read: deps.read, stat: path => invoke("file_stat", { path }),
    library: (path, text) => libraryFor(path, text, folder, {
      stat: file => invoke<{ mtimeMs: number; size: number }>("file_stat", { path: file }).catch(() => null),
      read: (file, within) => invoke<string>("read_file", { path: file, folder: within }),
    }),
  };
  showCombineSheet(host, {
    ...notes, start: deps.start, title: deps.title, settings: deps.settings().export, notes: deps.notes,
    linksFor: deps.active ? parentPath(deps.active) : folder.replace(/\/$/, ""),
    diagnostics: refresh => invoke("export_diagnostics", { refresh }), copy: copyText, toast: deps.toast,
    pickOut: (format, title) => pickExportPath(format, `${folder.replace(/\/$/, "")}/${title.replace(/[/\\:]/g, "-").replace(/^\.+/, "") || basename(folder)}.md`),
    editPreset: preset => { void import("../settings-screen/page-export").then(({ selectExportPreset }) => { selectExportPreset(preset.id); deps.openExportSettings(); }); },
    run: job => exportCombined(job, notes, deps),
  });
}

/** One plain line from what Pandoc and Typst print, with the picture's name when one can't be drawn. */
async function exportReason(output: string, chapters: Chapter[], folder: string): Promise<string> {
  const lines = output.split("\n").map(line => line.trim()).filter(line => line && !line.startsWith("[WARNING]"));
  const reason = lines.find(line => /^error: /i.test(line))?.replace(/^error: /i, "") ?? lines[0] ?? "Pandoc could not make the file.";
  if (!/image/i.test(reason)) return reason;
  const pictures = new Set(chapters.flatMap(({ root }) => Array.from(root.querySelectorAll("img"), image => image.getAttribute("src") ?? "")));
  for (const src of pictures) {
    if (/^(https?|data):|\.svg$/i.test(src)) continue;
    const name = decodeURIComponent(src), bytes = await readFileBytes(`${folder.replace(/\/$/, "")}/${name}`).catch(() => null);
    if (bytes && !await createImageBitmap(new Blob([bytes as BlobPart])).then(() => true, () => false)) return `${name} is damaged or not a picture.`;
  }
  return "A picture could not be read.";
}

export async function exportCombined(job: CombineJob, notes: NoteDeps, deps: Pick<CombineDeps, "settings" | "saveSettings" | "toast">): Promise<void> {
  const { format, preset } = job, style = deps.settings().export.citationStyle ?? "chicago";
  const chapters: Chapter[] = [], cited = new Set<string>();
  for (const path of job.paths) {
    // Read again: the text may have changed since the sheet looked.
    const { text } = await notes.read(path).catch(() => { throw new Error(`${basename(path)} can't be read.`); });
    const info = await readNote(path, { ...notes, read: async () => ({ text, dirty: false }), stat: async () => true });
    if (!info.error && info.library) cited.add(info.library);
    if (cited.size > 1) throw new Error("The notes use different reference files.");
    const result = await notes.library(path, text);
    chapters.push({ path, text, root: await renderExportArticle(text, {
      calloutFallback: true, rasterizeSvg: format === "docx", svgAsImage: format === "pdf", citations: { result, style, references: false },
    }) });
  }
  const [bibliography] = cited, sent = presetToSend(preset, format, job.fonts);
  const html = combineChapters(chapters, notes.folder);
  await invoke(format === "pdf" ? "export_pdf_html" : "export_docx_html", {
    html: exportPage(`<article class="doc">${html}</article>`), out: job.out, resourceDir: notes.folder, preset: sent,
    meta: sent ? { title: "", author: preset.title.author, date: exportDate(preset.title.date) } : null,
    citations: bibliography ? { bibliography, folder: notes.folder, style } : null,
    combined: { title: job.title, contents: job.contents },
  }).catch(async error => { throw new Error(await exportReason(String(error), chapters, notes.folder)); });
  deps.toast(`Exported ${basename(job.out)}`);
  const settings = deps.settings();
  deps.saveSettings({ ...settings, export: { ...settings.export, last: { ...settings.export.last, combine: { format, preset: preset.id, contents: job.contents } } } });
}
