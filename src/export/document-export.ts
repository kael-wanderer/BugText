/** Exports the active document: PDF and Word through the export sheet, PNG and SVG as pictures. */
import { invoke } from "@tauri-apps/api/core";
import { message } from "@tauri-apps/plugin-dialog";
import { showContextMenu, type MenuItem } from "../contextmenu";
import { isHtmlFile, isPdfFile } from "../document-kind";
import { exportOptionsFor, type ExportFormat, type ExportItem } from "../export-options";
import { readFileBytes } from "../file-bytes";
import { pickExportPath } from "../files";
import { copyText } from "../filesys";
import { dirOf } from "../image-insert";
import { basename } from "../paths";
import type { Settings } from "../settings";
import { getState } from "../store";
import type { TabMeta } from "../tabops";
import type { WindowView } from "../windowview";
import { rememberLast } from "./presets";

type DocumentExportDeps = {
  activeTab(): TabMeta | undefined;
  activeView(): WindowView;
  settings(): Settings;
  saveSettings(settings: Settings): void;
  openExportSettings(): void;
  toast(text: string): void;
  /** Opens Combine Notes; null when no folder is open. */
  combine(): (() => void) | null;
};

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const encoded = dataUrl.split(",")[1];
  if (!encoded) throw new Error("Could not encode image");
  return Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
}

function captureImages(notePath: string | null) {
  if (!notePath) return undefined;
  return {
    notePath,
    read: async (path: string) => await readFileBytes(path),
  };
}

export function createDocumentExport(deps: DocumentExportDeps) {
  async function citationExportContext(tab: { path: string | null }, text: string) {
    const [{ libraryFor }, { applyExportCitations }, { renderMarkdown }] = await Promise.all([import("../citations/library"), import("../export-render"), import("../preview")]);
    const folder = getState().folder;
    const result = await libraryFor(tab.path, text, folder, {
      stat: path => invoke<{ mtimeMs: number; size: number }>("file_stat", { path }).catch(() => null),
      read: (path, folder) => invoke<string>("read_file", { path, folder }),
    });
    const style = deps.settings().export.citationStyle ?? "chicago";
    const host = document.createElement("article"); host.innerHTML = renderMarkdown(text);
    const hasCitations = !!host.querySelector(".bugtext-cite");
    const counts = await applyExportCitations(host, { result, style, references: false });
    return { result, style, folder, hasCitations, ...counts };
  }

  async function exportDocument(kind: "pdf" | "docx"): Promise<void> {
    const tab = deps.activeTab();
    if (!tab) return;
    try {
      const { showExportSheet } = await import("./export-sheet");
      const { missingImages, exportTitle, exportDate, presetToSend } = await import("./checks");
      const text = deps.activeView().editor.getText(tab.id);
      const missing = await missingImages(text, tab.path, path => invoke("file_stat", { path }));
      const citation = await citationExportContext(tab, text);
      const styleLabel = { chicago: "Chicago author-date", apa: "APA 7th", ieee: "IEEE" }[citation.style];
      const choice = await showExportSheet({ format: kind, settings: deps.settings().export, missing,
        citations: { status: citation.result.status, cited: citation.cited, missing: citation.missing, styleLabel, hasCitations: citation.hasCitations },
        diagnostics: refresh => invoke("export_diagnostics", { refresh }), copy: copyText });
      if (!choice) return;
      if (choice.action === "edit") { const { selectExportPreset } = await import("../settings-screen/page-export"); selectExportPreset(choice.preset.id); deps.openExportSettings(); return; }
      const out = await pickExportPath(kind, tab.path ?? tab.name);
      if (!out) return;
      const preset = choice.preset;
      let heading = "";
      const { buildExportHtml } = await import("../export-render");
      const html = await buildExportHtml(text, {
        calloutFallback: true,
        rasterizeSvg: kind === "docx", svgAsImage: kind === "pdf",
        citations: { result: citation.result, style: citation.style, references: false },
        firstHeading: preset.id !== "standard" && preset.title.mode === "first-heading" ? value => { heading = value; } : undefined,
      });
      const standard = preset.id === "standard";
      const meta = standard ? null : { title: exportTitle(preset.title.mode, heading, tab.path ?? tab.name), author: preset.title.author, date: exportDate(preset.title.date) };
      await invoke(kind === "pdf" ? "export_pdf_html" : "export_docx_html", {
        html, out, resourceDir: tab.path ? dirOf(tab.path) : null, preset: presetToSend(preset, kind, choice.fonts), meta,
        citations: citation.result.status === "ok" && citation.cited.length && citation.folder ? { bibliography: citation.result.library.path, folder: citation.folder, style: citation.style } : null,
      });
      deps.toast(`Exported ${basename(out)}`);
      deps.saveSettings({ ...deps.settings(), export: rememberLast(deps.settings().export, kind, preset.id) });
    } catch (error) {
      await message(errorText(error), { title: "Export", kind: "error" });
    }
  }

  async function captureActive(): Promise<HTMLCanvasElement> {
    const tab = deps.activeTab()!;
    const text = deps.activeView().editor.getText(tab.id);
    const capture = await import("../capture");
    if (isHtmlFile(tab.path ?? tab.name)) {
      return capture.htmlToCanvas(text);
    }
    const { buildExportHtml } = await import("../export-render");
    const citation = await citationExportContext(tab, text);
    return capture.htmlToCanvas(
      await buildExportHtml(text, { rasterizeSvg: false, inlineImages: captureImages(tab.path), citations: { result: citation.result, style: citation.style, references: true } }),
      { artboard: false },
    );
  }

  async function activeSvg(): Promise<string> {
    const tab = deps.activeTab();
    if (!tab) throw new Error("No document is active.");
    const name = tab.path ?? tab.name;
    const text = deps.activeView().editor.getText(tab.id);
    const capture = await import("../capture");
    if (isHtmlFile(name)) return capture.htmlToSvg(text);
    const { buildExportHtml } = await import("../export-render");
    const citation = await citationExportContext(tab, text);
    return capture.htmlToSvg(
      await buildExportHtml(text, { rasterizeSvg: false, inlineImages: captureImages(tab.path), citations: { result: citation.result, style: citation.style, references: true } }),
      { artboard: false },
    );
  }

  async function exportImage(kind: "png" | "svg"): Promise<void> {
    const tab = deps.activeTab();
    if (!tab) return;
    const out = await pickExportPath(kind, tab.path ?? tab.name);
    if (!out) return;
    try {
      if (kind === "svg") {
        await invoke("save_file", { path: out, contents: await activeSvg() });
      } else {
        const canvas = await captureActive();
        const bytes = dataUrlToBytes(canvas.toDataURL("image/png"));
        await invoke("save_bytes", { path: out, bytes: Array.from(bytes) });
      }
      deps.toast(`Exported ${basename(out)}`);
    } catch (error) {
      await message(errorText(error), { title: "Export", kind: "error" });
    }
  }

  function openMenu(x: number, y: number): void {
    const tab = deps.activeTab(), combine = deps.combine();
    const options = tab ? exportOptionsFor(tab.path ?? tab.name) : [];
    if (options.length === 0 && !combine) return;
    const toMenuItem = (item: ExportItem): MenuItem => {
      if ("children" in item) {
        return {
          label: item.label,
          children: item.children.map(toMenuItem),
        };
      }
      return {
        label: item.label,
        action: () => runExportFormat(item.format),
      };
    };
    const items: (MenuItem | "separator")[] = options.map(toMenuItem);
    if (combine) items.push(...(items.length ? ["separator" as const] : []), { label: "Combine Notes…", action: combine });
    showContextMenu(x, y, items);
  }

  function runExportFormat(format: ExportFormat): void {
    if (format === "pdf-copy") return void deps.activeView().savePdfAs();
    if (format === "doc-pdf") return void exportDocument("pdf");
    if (format === "doc-docx") return void exportDocument("docx");
    if (format === "img-png") return void exportImage("png");
    void exportImage("svg");
  }

  async function runFromMenu(format: ExportFormat): Promise<void> {
    const tab = deps.activeTab();
    // File ▸ Export ▸ PDF… on a PDF means a copy of it.
    if (format === "doc-pdf" && tab && isPdfFile(tab.path ?? tab.name)) format = "pdf-copy";
    const available = tab
      ? exportOptionsFor(tab.path ?? tab.name).flatMap((item) =>
          "children" in item ? item.children : [item],
        )
      : [];
    if (!available.some((item) => "format" in item && item.format === format)) {
      await message("That export format is not available for this document.", {
        title: "Export",
        kind: "info",
      });
      return;
    }
    runExportFormat(format);
  }

  return { openMenu, runFromMenu };
}
