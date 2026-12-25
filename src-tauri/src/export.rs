use crate::export_presets::{preset_args, ExportMeta, ExportPreset};
use std::io::Write;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::time::Duration;

const PANDOC_MISSING: &str = "Pandoc is required for export. Install it with: brew install pandoc";
const TYPST_MISSING: &str = "Typst is required for PDF export. Install it with: brew install typst";
const MD_FORMAT: &str = "markdown+task_lists+pipe_tables+grid_tables+multiline_tables+simple_tables+strikeout+footnotes";

fn find_bin(name: &str, known_paths: &[&str]) -> Option<PathBuf> {
    for candidate in known_paths {
        let path = PathBuf::from(candidate);
        if path.exists() {
            return Some(path);
        }
    }
    std::env::var_os("PATH").and_then(|paths| {
        std::env::split_paths(&paths)
            .map(|dir| dir.join(name))
            .find(|path| path.is_file())
    })
}

pub(crate) fn find_pandoc() -> Option<PathBuf> {
    find_bin(
        "pandoc",
        &["/opt/homebrew/bin/pandoc", "/usr/local/bin/pandoc"],
    )
}

fn find_typst() -> Option<PathBuf> {
    find_bin(
        "typst",
        &["/opt/homebrew/bin/typst", "/usr/local/bin/typst"],
    )
}

/// Stops a combined export that hangs; a 60-page report takes about two seconds.
const COMBINED_LIMIT: Duration = Duration::from_secs(120);
const COMBINED_SLOW: &str = "The export took longer than two minutes and was stopped.";

fn run_pandoc(pandoc: &PathBuf, markdown: &str, args: &[String]) -> Result<(), String> {
    run_pandoc_within(pandoc, markdown, args, None)
}

fn run_pandoc_within(pandoc: &PathBuf, markdown: &str, args: &[String], limit: Option<Duration>) -> Result<(), String> {
    // Launched from a macOS .app the working directory is "/", which is
    // read-only; pandoc and the typst PDF engine create temp files in the CWD,
    // so run them from a writable temp directory.
    let mut command = Command::new(pandoc);
    command
        .args(args)
        .current_dir(std::env::temp_dir())
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped());
    // Its own group, so that stopping Pandoc also stops the Typst it started.
    #[cfg(unix)]
    std::os::unix::process::CommandExt::process_group(&mut command, 0);
    let mut child = command.spawn().map_err(|error| error.to_string())?;
    let watch = limit.map(|limit| Watch::start(child.id(), limit));
    child
        .stdin
        .take()
        .ok_or("Pandoc stdin unavailable")?
        .write_all(markdown.as_bytes())
        .map_err(|error| error.to_string())?;
    let output = child
        .wait_with_output()
        .map_err(|error| error.to_string())?;
    if watch.is_some_and(Watch::stopped) {
        return Err(COMBINED_SLOW.into());
    }
    if output.status.success() {
        Ok(())
    } else {
        let message = String::from_utf8_lossy(&output.stderr).trim().to_string();
        Err(if message.is_empty() {
            format!("Pandoc exited with {}", output.status)
        } else {
            message
        })
    }
}

/// Ends a process group once its time is up.
struct Watch {
    done: std::sync::mpsc::Sender<()>,
    thread: std::thread::JoinHandle<bool>,
}
impl Watch {
    fn start(pid: u32, limit: Duration) -> Self {
        let (done, finished) = std::sync::mpsc::channel();
        let thread = std::thread::spawn(move || {
            let late = finished.recv_timeout(limit) == Err(std::sync::mpsc::RecvTimeoutError::Timeout);
            if late {
                crate::ai::kill_group(pid);
            }
            late
        });
        Watch { done, thread }
    }
    /// Call after the process ended. True when it was ended for being late.
    fn stopped(self) -> bool {
        let _ = self.done.send(());
        self.thread.join().unwrap_or(false)
    }
}

/// Several notes as one document: its title and contents page, and a new page for each chapter.
#[derive(serde::Deserialize)]
pub struct CombinedArgs {
    pub title: String,
    pub contents: String,
}

/// A page break before every chapter. It runs after the citations, so the reference list gets one too.
/// `SKIP_FIRST` keeps a document without a title or contents page from starting with an empty page.
const CHAPTER_FILTER: &str = r#"
local skip = SKIP_FIRST
function Header(h)
  if h.level ~= 1 then return nil end
  if skip then skip = false; return nil end
  if FORMAT:match 'typst' then return { pandoc.RawBlock('typst', '#pagebreak(weak: true)'), h } end
  if FORMAT:match 'docx' then return { pandoc.RawBlock('openxml', '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'), h } end
end
"#;

struct TempFile(PathBuf);
impl Drop for TempFile {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

/// Pandoc's arguments for combined notes. The filter file is removed when the returned guard is dropped.
fn combined_args(c: &CombinedArgs) -> Result<(Vec<String>, TempFile), String> {
    use std::sync::atomic::{AtomicU64, Ordering};
    static NEXT: AtomicU64 = AtomicU64::new(0);
    let depth = match c.contents.as_str() {
        "none" => None,
        "chapters" => Some(1),
        "sections" => Some(2),
        _ => return Err("Invalid contents page".into()),
    };
    if c.title.chars().count() > 200 || c.title.contains('\0') {
        return Err("Invalid title".into());
    }
    let title = c.title.trim();
    let filter = CHAPTER_FILTER.replace("SKIP_FIRST", if title.is_empty() && depth.is_none() { "true" } else { "false" });
    let path = std::env::temp_dir().join(format!("bugtext-chapters-{}-{}.lua", std::process::id(), NEXT.fetch_add(1, Ordering::Relaxed)));
    let mut file = std::fs::OpenOptions::new().write(true).create_new(true).open(&path).map_err(|e| e.to_string())?;
    let file_guard = TempFile(path);
    file.write_all(filter.as_bytes()).map_err(|e| e.to_string())?;
    let mut args = vec!["--lua-filter".into(), file_guard.0.to_string_lossy().into_owned()];
    if !title.is_empty() {
        args.extend(["-M".into(), format!("title={title}")]);
    }
    if let Some(depth) = depth {
        args.extend(["--toc".into(), format!("--toc-depth={depth}")]);
    }
    Ok((args, file_guard))
}

/// The checked output file, as the argument Pandoc gets.
fn output_argument(target: PathBuf) -> Result<String, String> {
    target.into_os_string().into_string().map_err(|_| "Unsupported file name".into())
}

#[tauri::command]
pub async fn export_pdf(window: tauri::WebviewWindow, markdown: String, out: String) -> Result<(), String> {
    crate::files::off_main(move || {
        let out = output_argument(crate::path_grants::authorize(&window, crate::path_grants::Action::Export, &out)?)?;
        let pandoc = find_pandoc().ok_or(PANDOC_MISSING)?;
        let typst = find_typst().ok_or(TYPST_MISSING)?;
        let args = vec![
            "--from".into(),
            MD_FORMAT.into(),
            "--pdf-engine".into(),
            typst.to_string_lossy().into_owned(),
            "-o".into(),
            out,
        ];
        run_pandoc(&pandoc, &markdown, &args)
    }).await
}

#[tauri::command]
pub async fn export_docx(window: tauri::WebviewWindow, markdown: String, out: String) -> Result<(), String> {
    crate::files::off_main(move || {
        let out = output_argument(crate::path_grants::authorize(&window, crate::path_grants::Action::Export, &out)?)?;
        let pandoc = find_pandoc().ok_or(PANDOC_MISSING)?;
        let args = vec!["--from".into(), MD_FORMAT.into(), "-o".into(), out];
        run_pandoc(&pandoc, &markdown, &args)
    }).await
}

/// `--resource-path` so relative images resolve against the note's folder.
/// Pandoc otherwise looks in its working directory, a temporary folder.
fn resource_args(resource_dir: Option<String>) -> Vec<String> {
    resource_dir
        .and_then(|dir| std::fs::canonicalize(dir).ok())
        .filter(|dir| dir.is_dir())
        .map(|dir| vec![format!("--resource-path={}", dir.to_string_lossy())])
        .unwrap_or_default()
}

#[tauri::command]
pub async fn export_pdf_html(
    window: tauri::WebviewWindow,
    html: String,
    out: String,
    resource_dir: Option<String>,
    preset: Option<ExportPreset>,
    meta: Option<ExportMeta>,
    citations: Option<crate::citations::CitationArgs>,
    combined: Option<CombinedArgs>,
) -> Result<(), String> {
    crate::files::off_main(move || {
        let out = output_argument(crate::path_grants::authorize(&window, crate::path_grants::Action::Export, &out)?)?;
        let pandoc = find_pandoc().ok_or(PANDOC_MISSING)?;
        let typst = find_typst().ok_or(TYPST_MISSING)?;
        let media = std::env::temp_dir().join("bugtext-export-media");
        let mut args = resource_args(resource_dir);
        args.extend::<Vec<String>>(vec![
            "--from".into(),
            "html".into(),
            "--extract-media".into(),
            media.to_string_lossy().into_owned(),
            "--pdf-engine".into(),
            typst.to_string_lossy().into_owned(),
            // Pandoc hands Typst absolute paths to extracted images; Typst reads
            // absolute paths from its project root, so the root must be "/". Safe
            // here: Pandoc's HTML reader cannot emit raw Typst, so the document
            // itself never gets file access through Typst.
            "--pdf-engine-opt=--root=/".into(),
            "-o".into(),
            out,
        ]);
        let citation_files = citations.as_ref().map(crate::citations::citation_args).transpose()?;
        if let Some(files) = &citation_files { args.extend(files.args.clone()); }
        run_with_preset(
            &pandoc,
            &html,
            &mut args,
            "pdf",
            preset.as_ref(),
            meta.as_ref(),
            combined.as_ref(),
        )
    }).await
}

#[tauri::command]
pub async fn export_docx_html(
    window: tauri::WebviewWindow,
    html: String,
    out: String,
    resource_dir: Option<String>,
    preset: Option<ExportPreset>,
    meta: Option<ExportMeta>,
    citations: Option<crate::citations::CitationArgs>,
    combined: Option<CombinedArgs>,
) -> Result<(), String> {
    crate::files::off_main(move || {
        let out = output_argument(crate::path_grants::authorize(&window, crate::path_grants::Action::Export, &out)?)?;
        let pandoc = find_pandoc().ok_or(PANDOC_MISSING)?;
        let media = std::env::temp_dir().join("bugtext-export-media");
        let mut args = resource_args(resource_dir);
        args.extend::<Vec<String>>(vec![
            "--from".into(),
            "html".into(),
            "--extract-media".into(),
            media.to_string_lossy().into_owned(),
            "-o".into(),
            out,
        ]);
        let citation_files = citations.as_ref().map(crate::citations::citation_args).transpose()?;
        if let Some(files) = &citation_files { args.extend(files.args.clone()); }
        run_with_preset(
            &pandoc,
            &html,
            &mut args,
            "docx",
            preset.as_ref(),
            meta.as_ref(),
            combined.as_ref(),
        )
    }).await
}

fn run_with_preset(
    pandoc: &PathBuf,
    html: &str,
    args: &mut Vec<String>,
    format: &str,
    preset: Option<&ExportPreset>,
    meta: Option<&ExportMeta>,
    combined: Option<&CombinedArgs>,
) -> Result<(), String> {
    // Combined notes have their own title and contents page in place of the preset's.
    let own = combined.map(combined_args).transpose()?;
    let adjusted = own.as_ref().and(preset).map(|p| {
        let mut p = p.clone();
        p.contents.toc = false;
        p
    });
    let preset = adjusted.as_ref().or(preset);
    let untitled = own.as_ref().and(meta).map(|m| ExportMeta { title: String::new(), author: m.author.clone(), date: m.date.clone() });
    let meta = untitled.as_ref().or(meta);
    use std::sync::atomic::{AtomicU64, Ordering};
    static NEXT: AtomicU64 = AtomicU64::new(0);
    let path = std::env::temp_dir().join(format!(
        "bugtext-export-{}-{}.yaml",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::Relaxed)
    ));
    let extra = preset_args(format, preset, meta, &path)?;
    if format == "pdf" {
        if let Some(p) = preset {
            use std::io::Write as _;
            let mut file = std::fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&path)
                .map_err(|e| e.to_string())?;
            if let Err(e) = write!(
                file,
                "margin:\n  x: {}mm\n  y: {}mm\n",
                p.page.margin_mm, p.page.margin_mm
            ) {
                let _ = std::fs::remove_file(&path);
                return Err(e.to_string());
            }
        }
    }
    args.extend(extra);
    if let Some((own, _)) = &own {
        args.extend(own.iter().cloned());
    }
    let result = run_pandoc_within(pandoc, html, args, own.as_ref().map(|_| COMBINED_LIMIT));
    let _ = std::fs::remove_file(path);
    result
}

#[derive(serde::Serialize)]
pub struct ToolDiagnostic {
    found: bool,
    version: String,
    path: String,
}
#[derive(serde::Serialize)]
pub struct ExportDiagnostics {
    pandoc: ToolDiagnostic,
    typst: ToolDiagnostic,
    fonts: Vec<String>,
}

fn tool_output(path: &std::path::Path, arg: &str) -> Option<String> {
    use std::io::Read;
    use std::time::Instant;
    let mut child = Command::new(path)
        .arg(arg)
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let mut stdout = child.stdout.take()?;
    let reader = std::thread::spawn(move || {
        let mut bytes = Vec::new();
        let _ = stdout.read_to_end(&mut bytes);
        bytes
    });
    let start = Instant::now();
    let success = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status.success(),
            Ok(None) if start.elapsed() < Duration::from_secs(5) => {
                std::thread::sleep(Duration::from_millis(20))
            }
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                break false;
            }
        }
    };
    let bytes = reader.join().ok()?;
    if success {
        String::from_utf8(bytes).ok()
    } else {
        None
    }
}
fn diagnose(path: Option<&PathBuf>) -> ToolDiagnostic {
    let output = path.and_then(|p| tool_output(p, "--version"));
    ToolDiagnostic {
        found: output.is_some(),
        version: output
            .and_then(|s| s.lines().next().map(str::to_owned))
            .unwrap_or_default(),
        path: path
            .map(|p| p.to_string_lossy().into_owned())
            .unwrap_or_default(),
    }
}
#[tauri::command]
pub fn export_diagnostics(refresh: bool) -> ExportDiagnostics {
    use std::sync::{Mutex, OnceLock};
    static FONTS: OnceLock<Mutex<Option<Vec<String>>>> = OnceLock::new();
    let pandoc = find_pandoc();
    let typst = find_typst();
    let mut cache = FONTS
        .get_or_init(|| Mutex::new(None))
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    if refresh || cache.is_none() {
        *cache = Some(
            typst
                .as_ref()
                .and_then(|p| tool_output(p, "fonts"))
                .map(|s| s.lines().map(str::to_owned).collect())
                .unwrap_or_default(),
        );
    }
    ExportDiagnostics {
        pandoc: diagnose(pandoc.as_ref()),
        typst: diagnose(typst.as_ref()),
        fonts: cache.clone().unwrap_or_default(),
    }
}

#[cfg(test)]
mod combined_tests {
    use super::*;
    use std::path::Path;

    fn combined(title: &str, contents: &str) -> CombinedArgs {
        CombinedArgs { title: title.into(), contents: contents.into() }
    }
    fn report() -> ExportPreset {
        serde_json::from_str(r#"{"id":"report","name":"Report","builtIn":"report","page":{"size":"a4","marginMm":25,"numbers":"n-of-total"},"type":{"font":null,"sizePt":11,"lineSpacing":1.15},"title":{"mode":"first-heading","author":"","date":"export"},"contents":{"toc":true,"depth":2,"numbered":true}}"#).unwrap()
    }
    fn plain(html: &str, format: &str, combined: &CombinedArgs, extra: &[String]) -> String {
        let (args, _file) = combined_args(combined).unwrap();
        let mut child = Command::new(find_pandoc().unwrap())
            .args(["--from", "html", "--standalone", "--to", format]).args(extra).args(args)
            .stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().unwrap();
        child.stdin.take().unwrap().write_all(html.as_bytes()).unwrap();
        String::from_utf8(child.wait_with_output().unwrap().stdout).unwrap()
    }

    #[test]
    fn refuses_bad_values_and_removes_the_filter() {
        assert!(combined_args(&combined("T", "everything")).is_err());
        assert!(combined_args(&combined(&"x".repeat(201), "none")).is_err());
        assert!(combined_args(&combined("a\0b", "none")).is_err());
        let (args, file) = combined_args(&combined(" Guide ", "chapters")).unwrap();
        assert_eq!(args[2..], ["-M", "title=Guide", "--toc", "--toc-depth=1"]);
        let path = file.0.clone();
        assert!(path.exists());
        drop(file);
        assert!(!path.exists());
    }

    #[test]
    fn a_late_process_is_stopped_with_its_children() {
        let start = std::time::Instant::now();
        let error = run_pandoc_within(&"/bin/sh".into(), "", &["-c".into(), "sleep 30 & wait".into()], Some(Duration::from_millis(200))).unwrap_err();
        assert_eq!(error, COMBINED_SLOW);
        assert!(start.elapsed() < Duration::from_secs(5));
        assert!(run_pandoc_within(&"/bin/cat".into(), "x", &[], Some(Duration::from_secs(20))).is_ok());
    }

    #[test]
    #[ignore = "requires pandoc"]
    fn chapters_start_on_new_pages_and_the_title_stays_text() {
        let html = "<h1>One</h1><p>a</p><h2>Part</h2><h1>Two</h1>";
        let typst = plain(html, "typst", &combined("#read(\"/etc/hosts\")", "none"), &[]);
        assert_eq!(typst.matches("#pagebreak(weak: true)").count(), 2);
        assert!(typst.contains("\\#read(") && !typst.contains("[#read("));
        // Nothing comes before the first chapter, so it needs no new page.
        assert_eq!(plain(html, "typst", &combined("", "none"), &[]).matches("#pagebreak(weak: true)").count(), 1);
    }

    #[test]
    #[ignore = "requires pandoc"]
    fn one_reference_list_is_the_last_chapter() {
        let dir = std::env::temp_dir().join(format!("bugtext-combined-cite-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let bib = dir.join("references.bib");
        std::fs::write(&bib, "@book{lee2023, author={Lee, Ana}, title={Calm Notes}, year={2023}, publisher={Press}}\n@book{vu2024, author={Vu, Minh}, title={Loud Notes}, year={2024}, publisher={Press}}").unwrap();
        let citations = crate::citations::CitationArgs { bibliography: bib.to_string_lossy().into(), folder: dir.to_string_lossy().into(), style: "apa".into() };
        let files = crate::citations::citation_args(&citations).unwrap();
        let cite = |key: &str| format!("<p><span class=\"bugtext-cite\" data-source=\"[@{key}]\">x</span></p>");
        let html = format!("<h1>One</h1>{}<h1>Two</h1>{}", cite("lee2023"), cite("vu2024"));
        let typst = plain(&html, "typst", &combined("T", "none"), &files.args);
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(typst.matches("#pagebreak(weak: true)").count(), 3, "{typst}");
        let list = typst.rfind("[References]").unwrap();
        assert!(typst.find("= Two").unwrap() < list && typst[list..].contains("Calm notes") && typst[list..].contains("Loud notes"));
    }

    #[test]
    #[ignore = "requires pandoc and typst"]
    fn combined_choices_replace_the_presets_and_a_failure_keeps_the_old_file() {
        let dir = std::env::temp_dir().join(format!("bugtext-combined-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let out = dir.join("out.pdf");
        let typst = find_typst().unwrap();
        let run = |html: &str, out: &Path, format: &str| {
            let mut args = resource_args(Some(dir.to_string_lossy().into()));
            args.extend(["--from".into(), "html".into(), "-o".into(), out.to_string_lossy().into_owned()]);
            if format == "pdf" {
                args.extend(["--pdf-engine".into(), typst.to_string_lossy().into_owned(), "--pdf-engine-opt=--root=/".into()]);
            }
            let meta = ExportMeta { title: "Not this".into(), author: "A".into(), date: String::new() };
            let result = run_with_preset(&find_pandoc().unwrap(), html, &mut args, format, Some(&report()), Some(&meta), Some(&combined("Mine", "none")));
            (result, args)
        };
        let (result, args) = run("<h1>One</h1>", &out, "pdf");
        result.unwrap();
        assert!(args.contains(&"title=Mine".into()) && !args.iter().any(|a| a == "--toc" || a.contains("Not this")));
        assert!(std::fs::read(&out).unwrap().starts_with(b"%PDF"));
        std::fs::write(&out, "old").unwrap();
        std::fs::write(dir.join("bad.png"), "not a picture").unwrap();
        assert!(run("<h1>One</h1><img src=\"bad.png\">", &out, "pdf").0.is_err());
        let kept = std::fs::read_to_string(&out).unwrap();
        run("<h1>One</h1>", &dir.join("out.docx"), "docx").0.unwrap();
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(kept, "old");
    }
}
