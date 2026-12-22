use regex::RegexBuilder;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Serialize)]
pub struct Entry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
}

#[derive(Serialize)]
pub struct SettingsFile {
    pub path: String,
    pub contents: String,
}

pub fn read_entries(path: &str) -> Result<Vec<Entry>, String> {
    let mut entries: Vec<Entry> = fs::read_dir(path)
        .map_err(|e| e.to_string())?
        .filter_map(Result::ok)
        .map(|entry| {
            // fs::metadata follows symlinks, so a link to a directory is treated
            // as a directory (expandable). entry.file_type() would not follow it.
            // Broken links error here and fall back to the non-following type.
            let is_dir = fs::metadata(entry.path())
                .map(|meta| meta.is_dir())
                .or_else(|_| entry.file_type().map(|kind| kind.is_dir()))
                .unwrap_or(false);
            Entry {
                name: entry.file_name().to_string_lossy().into_owned(),
                path: entry.path().to_string_lossy().into_owned(),
                is_dir,
            }
        })
        .collect();

    entries.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then(a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(entries)
}

const WALK_CAP: usize = 5000;

pub fn should_skip(name: &str) -> bool {
    name == ".git" || name == "node_modules" || name.starts_with('.')
}

pub fn walk_files(dir: &Path, root: &Path, out: &mut Vec<String>) {
    walk_files_capped(dir, root, out, &|| true);
}

pub fn walk_files_counted(root: &Path) -> (Vec<String>, bool) {
    let mut out = Vec::new();
    let capped = walk_files_capped(root, root, &mut out, &|| true);
    (out, capped)
}

fn walk_files_capped(dir: &Path, root: &Path, out: &mut Vec<String>, is_current: &impl Fn() -> bool) -> bool {
    if out.len() >= WALK_CAP {
        return true;
    }
    let read = match fs::read_dir(dir) {
        Ok(read) => read,
        Err(_) => return false,
    };
    let mut items: Vec<_> = read.filter_map(Result::ok).collect();
    items.sort_by_key(|entry| entry.file_name());
    for entry in items {
        if !is_current() { return false; }
        if out.len() >= WALK_CAP {
            return true;
        }
        let name = entry.file_name().to_string_lossy().into_owned();
        if should_skip(&name) {
            continue;
        }
        let path = entry.path();
        let is_dir = entry.file_type().map(|kind| kind.is_dir()).unwrap_or(false);
        if is_dir {
            if walk_files_capped(&path, root, out, is_current) {
                return true;
            }
        } else if let Ok(relative) = path.strip_prefix(root) {
            out.push(relative.to_string_lossy().into_owned());
        }
    }
    false
}

/// Folders that are never worth searching, even without a `.gitignore` saying so.
fn is_noise_dir(name: &str) -> bool {
    name == "node_modules" || name == "__pycache__"
}

/// Files for search and the palette: like `walk_files_capped`, but honouring `.gitignore`,
/// `.git/info/exclude` and `.ignore` the way git does (only inside a git repository, so a
/// stray `.gitignore` above an unrelated folder hides nothing). Sorted, capped at `WALK_CAP`.
pub(crate) fn walk_search_files(root: &Path, is_current: &impl Fn() -> bool) -> (Vec<String>, bool) {
    let mut out = Vec::new();
    let walker = ignore::WalkBuilder::new(root)
        .hidden(true)
        .git_ignore(true)
        .git_exclude(true)
        .git_global(false)
        .ignore(true)
        .parents(true)
        .require_git(true)
        .follow_links(false)
        .sort_by_file_name(|a, b| a.cmp(b))
        .filter_entry(|entry| entry.depth() == 0 || !(should_skip(&entry.file_name().to_string_lossy()) || is_noise_dir(&entry.file_name().to_string_lossy())))
        .build();
    for entry in walker.flatten() {
        if !is_current() {
            return (out, false);
        }
        if entry.depth() == 0 || entry.file_type().is_some_and(|kind| kind.is_dir()) {
            continue;
        }
        if out.len() >= WALK_CAP {
            return (out, true);
        }
        if let Ok(relative) = entry.path().strip_prefix(root) {
            out.push(relative.to_string_lossy().into_owned());
        }
    }
    (out, false)
}

#[tauri::command]
pub async fn list_dir(path: String) -> Result<Vec<Entry>, String> {
    tauri::async_runtime::spawn_blocking(move || read_entries(&path)).await.map_err(|_| "File read failed")?
}

#[tauri::command]
pub async fn list_files_recursive(folder: String) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || walk_search_files(Path::new(&folder), &|| true).0).await.map_err(|_| "File read failed".into())
}

#[derive(Serialize)]
pub struct SearchHit {
    pub path: String,
    pub relative: String,
    pub line: u32,
    pub snippet: String,
    pub match_start: usize,
    pub match_end: usize,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchOptions {
    pub case_sensitive: bool,
    pub whole_word: bool,
    pub regex: bool,
}

const SEARCH_HIT_CAP: usize = 500;
pub(crate) const SEARCH_FILE_BYTES: u64 = 2_000_000;

pub(crate) fn search_pattern(query: &str, options: &SearchOptions) -> Result<regex::Regex, String> {
    let source = if options.regex {
        query.to_string()
    } else {
        regex::escape(query)
    };
    let source = if options.whole_word {
        format!(r"\b(?:{source})\b")
    } else {
        source
    };
    RegexBuilder::new(&source)
        .case_insensitive(!options.case_sensitive)
        .build()
        .map_err(|error| {
            let message = error.to_string();
            message.lines().last().unwrap_or("Invalid pattern").trim_start_matches("error: ").to_string()
        })
}

#[cfg(test)]
mod search_tests {
    use super::{search_pattern, SearchOptions};

    #[test]
    fn binary_read_preserves_bytes() {
        let path = std::env::temp_dir().join(format!("bugtext-bytes-{}", std::process::id()));
        std::fs::write(&path, [0u8, 1, 255]).unwrap();
        assert_eq!(super::read_file_bytes_inner(path.to_string_lossy().into_owned()).unwrap(), vec![0, 1, 255]);
        std::fs::remove_file(path).unwrap();
    }
    #[test]
    fn binary_read_refuses_a_file_over_the_limit_and_allows_one_at_it() {
        let path = std::env::temp_dir().join(format!("bugtext-bytes-cap-{}.pdf", std::process::id()));
        std::fs::write(&path, [7u8; 10]).unwrap();
        let p = path.to_string_lossy().into_owned();
        assert_eq!(super::read_file_bytes_limited(&p, 10).unwrap().len(), 10);
        let error = super::read_file_bytes_limited(&p, 9).unwrap_err();
        assert!(error.contains("too large to open") && error.contains("bugtext-bytes-cap-"), "{error}");
        assert!(!error.contains(&std::env::temp_dir().to_string_lossy().into_owned()), "{error}");
        std::fs::remove_file(path).unwrap();
    }
    #[test]
    fn search_options_control_case_word_and_regex_matching() {
        let whole = search_pattern(
            "cat",
            &SearchOptions {
                case_sensitive: false,
                whole_word: true,
                regex: false,
            },
        )
        .unwrap();
        assert!(whole.is_match("CAT"));
        assert!(!whole.is_match("catalog"));

        let regex = search_pattern(
            r"v\d+",
            &SearchOptions {
                case_sensitive: true,
                whole_word: false,
                regex: true,
            },
        )
        .unwrap();
        assert!(regex.is_match("v123"));
        assert!(!regex.is_match("V123"));
    }
    #[test]
    fn cancellation_and_invalid_pattern_are_reported() {
        let options = SearchOptions { case_sensitive: false, whole_word: false, regex: true };
        assert!(search_pattern("foo(", &options).is_err());
        let dir = std::env::temp_dir().join(format!("bugtext-search-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("a.md"), "hello").unwrap();
        let result = super::search_folder_at(&dir, &search_pattern("hello", &options).unwrap(), || false);
        assert!(result.cancelled);
        assert!(result.hits.is_empty());
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn limits_and_skipped_files_are_reported() {
        use std::fs;
        let dir = std::env::temp_dir().join(format!("bugtext-search-limits-{}", std::process::id()));
        fs::create_dir_all(dir.join("node_modules")).unwrap();
        fs::write(dir.join("large.md"), vec![b'x'; 2_000_001]).unwrap();
        fs::write(dir.join("binary.dat"), [0xff]).unwrap();
        fs::write(dir.join("photo.png"), [0xff]).unwrap();
        fs::write(dir.join(".hidden"), [0xff]).unwrap();
        fs::write(dir.join("node_modules/hidden"), [0xff]).unwrap();
        #[cfg(unix)] std::os::unix::fs::symlink(dir.join("missing"), dir.join("broken")).unwrap();
        let pattern = regex::Regex::new("hello").unwrap();
        let result = super::search_folder_at(&dir, &pattern, || true);
        assert!(result.skipped.iter().any(|s| s.reason == "too_large"));
        assert!(result.skipped.iter().any(|s| s.reason == "not_text"));
        #[cfg(unix)] assert!(result.skipped.iter().any(|s| s.reason == "unreadable"));
        assert!(!result.skipped.iter().any(|s| s.relative.contains("hidden")));
        assert!(!result.skipped.iter().any(|s| s.relative == "photo.png"));
        fs::write(dir.join("hits.md"), "hello\n".repeat(501)).unwrap();
        assert!(super::search_folder_at(&dir, &pattern, || true).hit_limit);
        for i in 0..5001 { fs::write(dir.join(format!("file{i:04}")), "").unwrap(); }
        assert!(super::search_folder_at(&dir, &pattern, || true).walk_limit);
        fs::remove_dir_all(dir).unwrap();
    }

}

#[derive(Default)]
pub struct SearchRequests(pub Arc<Mutex<HashMap<String, u64>>>);

// Search results use snake_case, matching SearchHit.
#[derive(Default, Serialize)]
pub struct SearchResult {
    hits: Vec<SearchHit>,
    files_searched: usize,
    skipped: Vec<SkippedFile>,
    walk_limit: bool,
    hit_limit: bool,
    cancelled: bool,
}

#[derive(Serialize)]
pub struct SkippedFile {
    relative: String,
    reason: &'static str,
}

pub(crate) fn is_known_binary(extension: &str) -> bool {
    const BINARY: &[&str] = &[
        "png", "jpg", "jpeg", "gif", "webp", "heic", "heif", "bmp", "tif", "tiff", "ico", "icns",
        "mp3", "m4a", "wav", "aac", "flac", "ogg", "mp4", "mov", "m4v", "webm", "avi", "mkv",
        "zip", "gz", "tgz", "bz2", "xz", "7z", "rar", "dmg", "pkg",
        "ttf", "otf", "woff", "woff2", "docx", "xlsx", "pptx", "key", "numbers", "pages",
        "sqlite", "db", "exe", "dll", "dylib", "so", "o", "a", "class", "jar", "wasm",
        "pyc", "pyo", "pyd", "bin", "iso", "psd",
    ];
    BINARY.iter().any(|known| extension.eq_ignore_ascii_case(known))
}

fn search_folder_at(
    root: &Path,
    pattern: &regex::Regex,
    is_current: impl Fn() -> bool,
) -> SearchResult {
    let mut result = SearchResult::default();
    let (files, walk_limit) = walk_search_files(root, &is_current);
    result.walk_limit = walk_limit;
    if !is_current() { result.cancelled = true; return result; }
    for relative in files {
        if !is_current() {
            result.cancelled = true;
            break;
        }
        if result.hits.len() >= SEARCH_HIT_CAP {
            result.hit_limit = true;
            break;
        }
        let path = root.join(&relative);
        // PDFs are searched by the webview; media and archives are never text, so they
        // are left out instead of being reported as skipped.
        if path
            .extension()
            .and_then(|v| v.to_str())
            .is_some_and(|v| v.eq_ignore_ascii_case("pdf") || is_known_binary(v))
        {
            continue;
        }
        let reason = match fs::metadata(&path) {
            Ok(meta) if meta.len() > SEARCH_FILE_BYTES => Some("too_large"),
            Err(_) => Some("unreadable"),
            _ => None,
        };
        if let Some(reason) = reason {
            result.skipped.push(SkippedFile { relative, reason });
            continue;
        }
        let text = match fs::read_to_string(&path) {
            Ok(text) if !text.contains('\0') => text,
            Ok(_) => {
                result.skipped.push(SkippedFile {
                    relative,
                    reason: "not_text",
                });
                continue;
            }
            Err(e) => {
                let reason = if e.kind() == std::io::ErrorKind::InvalidData {
                    "not_text"
                } else {
                    "unreadable"
                };
                result.skipped.push(SkippedFile { relative, reason });
                continue;
            }
        };
        result.files_searched += 1;
        for (index, line) in text.lines().enumerate() {
            if result.hits.len() >= SEARCH_HIT_CAP {
                break;
            }
            if let Some(found) = pattern.find(line) {
                let trimmed_start = line.len() - line.trim_start().len();
                let snippet: String = line.trim().chars().take(200).collect();
                let match_start = found
                    .start()
                    .saturating_sub(trimmed_start)
                    .min(snippet.len());
                let match_end = found.end().saturating_sub(trimmed_start).min(snippet.len());
                result.hits.push(SearchHit {
                    path: path.to_string_lossy().into_owned(),
                    relative: relative.clone(),
                    line: (index + 1) as u32,
                    snippet,
                    match_start,
                    match_end,
                });
            }
        }
    }
    result.hit_limit |= result.hits.len() >= SEARCH_HIT_CAP;
    result
}

#[tauri::command]
pub async fn search_in_folder(
    window: tauri::Window,
    state: tauri::State<'_, SearchRequests>,
    folder: String,
    query: String,
    options: SearchOptions,
    request: u64,
    channel: Option<String>,
) -> Result<SearchResult, String> {
    let pattern = search_pattern(query.trim(), &options)?;
    let label = search_key(window.label(), channel.as_deref());
    let requests = state.0.clone();
    requests
        .lock()
        .map_err(|_| "Search unavailable")?
        .insert(label.clone(), request);
    tauri::async_runtime::spawn_blocking(move || {
        search_folder_at(Path::new(&folder), &pattern, || {
            requests
                .lock()
                .map(|map| map.get(&label) == Some(&request))
                .unwrap_or(false)
        })
    })
    .await
    .map_err(|_| "Search failed".to_string())
}

#[tauri::command]
pub fn search_cancel(
    window: tauri::Window,
    state: tauri::State<'_, SearchRequests>,
    channel: Option<String>,
) {
    if let Ok(mut map) = state.0.lock() {
        map.remove(&search_key(window.label(), channel.as_deref()));
    }
}

/// One running search per window and channel: the palette's quick lookup
/// ("palette") never cancels the Search panel's run (no channel), or the reverse.
fn search_key(label: &str, channel: Option<&str>) -> String {
    match channel {
        Some(name) if !name.is_empty() => format!("{label}\u{1f}{name}"),
        _ => label.to_owned(),
    }
}

#[tauri::command]
pub fn get_settings(app: tauri::AppHandle, default: String) -> Result<SettingsFile, String> {
    use tauri::Manager;

    let dir: PathBuf = app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?;
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    let file = dir.join("settings.json");
    if !file.exists() {
        fs::write(&file, &default).map_err(|error| error.to_string())?;
    }
    let contents = fs::read_to_string(&file).map_err(|error| error.to_string())?;
    Ok(SettingsFile {
        path: file.to_string_lossy().into_owned(),
        contents,
    })
}

#[derive(serde::Deserialize, Clone, Copy)]
#[serde(rename_all = "lowercase")]
pub enum OwnFile { Settings, Agent }

/// Saves settings.json or agent.json. The window names which one, never a path.
#[tauri::command]
pub fn write_settings_file(app: tauri::AppHandle, file: OwnFile, contents: String) -> Result<(), String> {
    use tauri::Manager;
    let dir = app.path().app_config_dir().map_err(|error| error.to_string())?;
    let name = match file { OwnFile::Settings => "settings.json", OwnFile::Agent => "agent.json" };
    write_atomic(&dir.join(name).to_string_lossy(), contents.as_bytes())
}

#[tauri::command]
pub fn read_ai_actions(app: tauri::AppHandle) -> Result<Option<String>, String> {
    use tauri::Manager;
    let dir = app.path().app_config_dir().map_err(|_| "Cannot read actions")?;
    match fs::read_to_string(dir.join("ai-actions.json")) {
        Ok(contents) => Ok(Some(contents)),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(_) => Err("Cannot read actions".into()),
    }
}

#[tauri::command]
pub fn write_ai_actions(app: tauri::AppHandle, contents: String) -> Result<(), String> {
    use tauri::Manager;
    let dir = app.path().app_config_dir().map_err(|_| "Cannot save actions")?;
    fs::create_dir_all(&dir).map_err(|_| "Cannot save actions")?;
    let path = dir.join("ai-actions.json");
    write_atomic(&path.to_string_lossy(), contents.as_bytes()).map_err(|_| "Cannot save actions".into())
}

const RECIPE_RUNS_LIMIT: usize = 2 * 1024 * 1024;

/// Recipe run digests (`recipe-runs.json` in the app config folder). `"{}"` when missing.
#[tauri::command]
pub fn recipe_runs_read(app: tauri::AppHandle) -> Result<String, String> {
    use tauri::Manager;
    let dir = app.path().app_config_dir().map_err(|_| "Cannot read recipe runs")?;
    read_recipe_runs_at(&dir)
}

#[tauri::command]
pub fn recipe_runs_write(app: tauri::AppHandle, contents: String) -> Result<(), String> {
    use tauri::Manager;
    let dir = app.path().app_config_dir().map_err(|_| "Cannot save recipe runs")?;
    write_recipe_runs_at(&dir, &contents)
}

fn read_recipe_runs_at(dir: &Path) -> Result<String, String> {
    match fs::read_to_string(dir.join("recipe-runs.json")) {
        Ok(contents) => Ok(contents),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok("{}".into()),
        Err(_) => Err("Cannot read recipe runs".into()),
    }
}

fn write_recipe_runs_at(dir: &Path, contents: &str) -> Result<(), String> {
    if contents.len() > RECIPE_RUNS_LIMIT || serde_json::from_str::<serde_json::Value>(contents).is_err() {
        return Err("Cannot save recipe runs".into());
    }
    write_atomic_raw(&dir.join("recipe-runs.json"), contents.as_bytes()).map_err(|_| "Cannot save recipe runs".into())
}

#[tauri::command]
pub fn get_ai_settings(app: tauri::AppHandle, default: String) -> Result<SettingsFile, String> {
    use tauri::Manager;

    let dir: PathBuf = app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?;
    resolve_ai_settings_at(&dir, &default)
}

// Resolve the agent.json settings file, migrating the legacy ai.json name on
// first run. Pure (dir + default in, file out) so the migration is unit-testable.
pub fn resolve_ai_settings_at(dir: &Path, default: &str) -> Result<SettingsFile, String> {
    fs::create_dir_all(dir).map_err(|error| error.to_string())?;
    let file = dir.join("agent.json");
    // Migrate the legacy ai.json name to agent.json on first run.
    let legacy = dir.join("ai.json");
    if !file.exists() && legacy.exists() {
        let _ = fs::rename(&legacy, &file);
    }
    if !file.exists() {
        fs::write(&file, default).map_err(|error| error.to_string())?;
    }
    let backup = dir.join("agent.v1.json");
    if !backup.exists() {
        let contents = fs::read_to_string(&file).map_err(|error| error.to_string())?;
        let is_v2 = serde_json::from_str::<serde_json::Value>(&contents)
            .ok()
            .and_then(|value| value.get("version").and_then(serde_json::Value::as_u64))
            == Some(2);
        if !is_v2 {
            if let Some(backup_contents) = strip_key_fields(&contents) {
                fs::write(backup, backup_contents).map_err(|error| error.to_string())?;
            }
        }
    }
    let contents = fs::read_to_string(&file).map_err(|error| error.to_string())?;
    Ok(SettingsFile {
        path: file.to_string_lossy().into_owned(),
        contents,
    })
}

fn strip_key_fields(contents: &str) -> Option<String> {
    fn strip(value: &mut serde_json::Value) -> bool {
        match value {
            serde_json::Value::Object(object) => {
                let mut changed = object.remove("key").is_some();
                for value in object.values_mut() {
                    changed |= strip(value);
                }
                changed
            }
            serde_json::Value::Array(values) => values
                .iter_mut()
                .fold(false, |changed, value| strip(value) | changed),
            _ => false,
        }
    }
    let mut value: serde_json::Value = serde_json::from_str(contents).ok()?;
    if strip(&mut value) {
        serde_json::to_string_pretty(&value).ok()
    } else {
        Some(contents.to_owned())
    }
}

pub fn create_file_at(path: &str) -> Result<(), String> {
    if Path::new(path).exists() {
        return Err("A file or folder with that name already exists.".into());
    }
    let ticket = crate::review_store::before_write(Path::new(path));
    fs::write(path, "").map_err(|error| error.to_string())?;
    crate::review_store::after_write(ticket, b"");
    Ok(())
}

pub fn create_dir_at(path: &str) -> Result<(), String> {
    if Path::new(path).exists() {
        return Err("A file or folder with that name already exists.".into());
    }
    fs::create_dir(path).map_err(|error| error.to_string())
}

pub fn rename_at(from: &str, to: &str) -> Result<(), String> {
    if Path::new(to).exists() {
        return Err("A file or folder with that name already exists.".into());
    }
    fs::rename(from, to).map_err(|error| error.to_string())
}

pub fn duplicate_target(dir: &str, stem: &str, ext: &str, exists: &dyn Fn(&str) -> bool) -> String {
    let suffix = if ext.is_empty() {
        String::new()
    } else {
        format!(".{ext}")
    };

    let candidate = Path::new(dir).join(format!("{stem} copy{suffix}"));
    let candidate = candidate.to_string_lossy().into_owned();
    if !exists(&candidate) {
        return candidate;
    }

    let mut index = 2;
    loop {
        let candidate = Path::new(dir).join(format!("{stem} copy {index}{suffix}"));
        let candidate = candidate.to_string_lossy().into_owned();
        if !exists(&candidate) {
            return candidate;
        }
        index += 1;
    }
}

fn copy_dir_recursive(from: &Path, to: &Path) -> std::io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let destination = to.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_dir_recursive(&entry.path(), &destination)?;
        } else {
            fs::copy(entry.path(), destination)?;
        }
    }
    Ok(())
}

pub fn copy_into_directory(source: &Path, destination_dir: &Path) -> Result<PathBuf, String> {
    if !source.exists() {
        return Err("The dropped file no longer exists.".into());
    }
    if !destination_dir.is_dir() {
        return Err("The drop destination is not a folder.".into());
    }
    let name = source.file_name().ok_or("Invalid source path")?;
    let target = destination_dir.join(name);
    if target.exists() {
        return Err(format!(
            "\"{}\" already exists in this folder.",
            name.to_string_lossy()
        ));
    }

    if source.is_dir() {
        copy_dir_recursive(source, &target).map_err(|error| error.to_string())?;
    } else {
        fs::copy(source, &target).map_err(|error| error.to_string())?;
    }
    Ok(target)
}

#[tauri::command]
pub async fn read_file(path: String, folder: Option<String>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || read_file_inner(path, folder)).await.map_err(|_| "File read failed")?
}
fn read_file_inner(path: String, folder: Option<String>) -> Result<String, String> {
    if let Some(folder) = folder {
        let root = Path::new(&folder).canonicalize().map_err(|_| "Note unavailable")?;
        let target = Path::new(&path).canonicalize().map_err(|_| "Note unavailable")?;
        if !target.starts_with(&root) { return Err("Note unavailable".into()); }
        return fs::read_to_string(target).map_err(|_| "Note unavailable".into());
    }
    fs::read_to_string(&path).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn read_file_bytes(path: String) -> Result<tauri::ipc::Response, String> {
    let bytes = tauri::async_runtime::spawn_blocking(move || read_file_bytes_inner(path))
        .await.map_err(|_| "File read failed")??;
    Ok(tauri::ipc::Response::new(bytes))
}
/// Largest file `read_file_bytes` hands to the webview. A guard against accidents,
/// not a tight budget: scanned PDFs can run to hundreds of megabytes.
const MAX_READ_BYTES: u64 = 500 * 1024 * 1024;

fn read_file_bytes_inner(path: String) -> Result<Vec<u8>, String> {
    read_file_bytes_limited(&path, MAX_READ_BYTES)
}

fn read_file_bytes_limited(path: &str, limit: u64) -> Result<Vec<u8>, String> {
    use std::io::Read;

    let too_large = || {
        let name = Path::new(path).file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| "File".into());
        format!("{name} is too large to open (limit {} MB)", limit / (1024 * 1024))
    };
    let file = fs::File::open(path).map_err(|error| error.to_string())?;
    let size = file.metadata().map_err(|error| error.to_string())?.len();
    if size > limit { return Err(too_large()); }
    // The file may grow after the size check; never read past the limit.
    let mut bytes = Vec::with_capacity(size as usize);
    file.take(limit.saturating_add(1)).read_to_end(&mut bytes).map_err(|error| error.to_string())?;
    if bytes.len() as u64 > limit { return Err(too_large()); }
    Ok(bytes)
}

/// Write through a temporary sibling, then rename over the target. A symlink is
/// followed so the link stays a link, and an existing file keeps its permissions.
pub(crate) fn write_atomic(path: &str, bytes: &[u8]) -> Result<(), String> {
    let requested = Path::new(path);
    let target = match requested.canonicalize() {
        Ok(real) => real,
        Err(_) => requested.to_path_buf(),
    };
    write_atomic_at(&target, bytes)
}

/// Writes to `target` exactly as given, without resolving it again. Callers that
/// have already checked a canonical path use this so the check and the write
/// refer to the same file.
pub(crate) fn write_atomic_at(target: &Path, bytes: &[u8]) -> Result<(), String> {
    let ticket = crate::review_store::before_write(target);
    write_atomic_raw(target, bytes)?;
    crate::review_store::after_write(ticket, bytes);
    Ok(())
}

/// The atomic write itself, with no review bookkeeping. The review store writes
/// its own files through this so it never re-enters its own write hook.
pub(crate) fn write_atomic_raw(target: &Path, bytes: &[u8]) -> Result<(), String> {
    let permissions = fs::metadata(target).ok().map(|meta| meta.permissions());
    let temporary = write_temporary_sibling(target, bytes, permissions)?;
    let result = fs::rename(&temporary, target).map_err(|error| error.to_string());
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result
}

/// Creates `target` with `bytes` only if nothing is there, a dangling symlink
/// included. The file appears complete or not at all: a full temporary sibling
/// is hard-linked into place, which fails if the name is taken. Ok(false) then.
pub(crate) fn create_atomic_at(target: &Path, bytes: &[u8]) -> Result<bool, String> {
    create_atomic_with(target, bytes, |from, to| fs::hard_link(from, to))
}

/// `create_atomic_at` with the linking step given, so the fallback can be tested.
/// A disk without hard links (exFAT, some network volumes) claims the name with an
/// exclusive create instead, then renames the full temporary file over that claim:
/// still only one creator wins, though the file is briefly empty.
fn create_atomic_with(
    target: &Path,
    bytes: &[u8],
    link: impl Fn(&Path, &Path) -> std::io::Result<()>,
) -> Result<bool, String> {
    let ticket = crate::review_store::before_write(target);
    let temporary = write_temporary_sibling(target, bytes, None)?;
    let created = match link(&temporary, target) {
        Ok(()) => Ok(true),
        Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => Ok(false),
        Err(_) => match fs::OpenOptions::new().write(true).create_new(true).open(target) {
            Ok(_claim) => fs::rename(&temporary, target).map(|()| true).map_err(|error| {
                let _ = fs::remove_file(target);
                error.to_string()
            }),
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => Ok(false),
            Err(error) => Err(error.to_string()),
        },
    };
    let _ = fs::remove_file(&temporary);
    if created == Ok(true) {
        crate::review_store::after_write(ticket, bytes);
    }
    created
}

/// Writes and syncs a uniquely named hidden sibling of `target`, returning its path.
fn write_temporary_sibling(target: &Path, bytes: &[u8], permissions: Option<fs::Permissions>) -> Result<PathBuf, String> {
    use std::io::Write;

    let parent = target
        .parent()
        .ok_or_else(|| "Invalid file path".to_string())?;
    fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    let name = target
        .file_name()
        .ok_or_else(|| "Invalid file path".to_string())?;
    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let unique = TEMPORARY_COUNTER.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let temporary = parent.join(format!(
        ".{}.bugtext-tmp-{}-{nonce}-{unique}",
        name.to_string_lossy(),
        std::process::id()
    ));

    let result = (|| {
        let mut file = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)
            .map_err(|error| error.to_string())?;
        file.write_all(bytes).map_err(|error| error.to_string())?;
        file.sync_all().map_err(|error| error.to_string())?;
        if let Some(permissions) = permissions {
            fs::set_permissions(&temporary, permissions).map_err(|error| error.to_string())?;
        }
        Ok(())
    })();
    match result {
        Ok(()) => Ok(temporary),
        Err(error) => {
            let _ = fs::remove_file(&temporary);
            Err(error)
        }
    }
}

static TEMPORARY_COUNTER: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

#[tauri::command]
pub fn save_file(path: String, contents: String) -> Result<(), String> {
    crate::path_grants::check("save_file", &path);
    write_atomic(&path, contents.as_bytes())
}

#[tauri::command]
pub fn write_file_atomic(path: String, contents: String, folder: Option<String>, expected: Option<String>) -> Result<(), String> {
    crate::path_grants::check("write_file_atomic", &path);
    if let Some(folder) = folder {
        let root = Path::new(&folder).canonicalize().map_err(|_| "Folder unavailable")?;
        let target = Path::new(&path).canonicalize().map_err(|_| "Note unavailable")?;
        if !target.starts_with(root) { return Err("Note outside folder".into()); }
        if let Some(expected) = expected {
            if fs::read_to_string(&target).map_err(|_| "Note unavailable")? != expected { return Err("Note changed on disk".into()); }
        }
        // Write the path that was checked, not the one that was passed in.
        return write_atomic_at(&target, contents.as_bytes());
    }
    write_atomic(&path, contents.as_bytes())
}

#[tauri::command]
pub fn save_bytes(path: String, bytes: Vec<u8>) -> Result<(), String> {
    crate::path_grants::check("save_bytes", &path);
    write_atomic(&path, &bytes)
}

/// True when both paths name the same existing file, through symlinks and
/// aliases. A missing path is never the same file.
#[tauri::command]
pub fn same_file(a: String, b: String) -> bool {
    match (Path::new(&a).canonicalize(), Path::new(&b).canonicalize()) {
        (Ok(a), Ok(b)) => a == b,
        _ => false,
    }
}

pub fn backup_path_for(path: &Path, timestamp_ms: u128) -> Result<PathBuf, String> {
    let parent = path
        .parent()
        .ok_or_else(|| "Invalid backup path".to_string())?;
    let stem = path
        .file_stem()
        .and_then(|value| value.to_str())
        .filter(|value| !value.is_empty())
        .unwrap_or("document");
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("");
    let backup_name = if extension.is_empty() {
        format!("{stem}.{timestamp_ms}.bak")
    } else {
        format!("{stem}.{timestamp_ms}.{extension}")
    };
    Ok(parent.join(".bugtext-pdf-backups").join(backup_name))
}

pub fn backup_file_at(path: &Path, timestamp_ms: u128) -> Result<PathBuf, String> {
    let backup = backup_path_for(path, timestamp_ms)?;
    let parent = backup
        .parent()
        .ok_or_else(|| "Invalid backup path".to_string())?;
    fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    fs::copy(path, &backup).map_err(|error| error.to_string())?;
    Ok(backup)
}

#[tauri::command]
pub fn backup_file(path: String) -> Result<String, String> {
    crate::path_grants::check("backup_file", &path);
    let timestamp_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| error.to_string())?
        .as_millis();
    backup_file_at(Path::new(&path), timestamp_ms).map(|path| path.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn create_file(path: String) -> Result<(), String> {
    crate::path_grants::check("create_file", &path);
    create_file_at(&path)
}

#[tauri::command]
pub fn create_dir(path: String) -> Result<(), String> {
    crate::path_grants::check("create_dir", &path);
    create_dir_at(&path)
}

#[tauri::command]
pub fn rename_path(from: String, to: String) -> Result<(), String> {
    crate::path_grants::check_entry("rename_path", &from);
    // A new name in the same folder needs nothing more; another folder does.
    if Path::new(&from).parent() != Path::new(&to).parent() {
        crate::path_grants::check_entry("rename_path", &to);
    }
    rename_at(&from, &to)?;
    crate::path_grants::moved(&from, &to);
    Ok(())
}

/// Runs blocking file work on the blocking pool so the window stays responsive.
async fn off_main<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|_| "File operation failed")?
}

#[tauri::command]
pub async fn delete_to_trash(path: String) -> Result<(), String> {
    crate::path_grants::check_entry("delete_to_trash", &path);
    off_main(move || delete_to_trash_inner(&path)).await
}
fn delete_to_trash_inner(path: &str) -> Result<(), String> {
    trash::delete(path).map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn duplicate_path(path: String) -> Result<String, String> {
    crate::path_grants::check_entry("duplicate_path", &path);
    let source = path.clone();
    let copy = off_main(move || duplicate_path_inner(path)).await?;
    crate::path_grants::copied(&source, &copy);
    Ok(copy)
}
fn duplicate_path_inner(path: String) -> Result<String, String> {
    let source = Path::new(&path);
    let directory = source
        .parent()
        .and_then(Path::to_str)
        .ok_or("Invalid path")?;
    let is_directory = source.is_dir();
    let stem = if is_directory {
        source.file_name()
    } else {
        source.file_stem()
    }
    .and_then(|value| value.to_str())
    .unwrap_or("copy");
    let extension = if is_directory {
        ""
    } else {
        source
            .extension()
            .and_then(|value| value.to_str())
            .unwrap_or("")
    };
    let target = duplicate_target(directory, stem, extension, &|candidate| {
        Path::new(candidate).exists()
    });

    if is_directory {
        copy_dir_recursive(source, Path::new(&target)).map_err(|error| error.to_string())?;
    } else {
        fs::copy(source, &target).map_err(|error| error.to_string())?;
    }
    Ok(target)
}

#[tauri::command]
pub async fn copy_into_folder(source: String, destination_dir: String) -> Result<String, String> {
    crate::path_grants::check("copy_into_folder", &destination_dir);
    off_main(move || copy_into_folder_inner(source, destination_dir)).await
}
fn copy_into_folder_inner(source: String, destination_dir: String) -> Result<String, String> {
    copy_into_directory(Path::new(&source), Path::new(&destination_dir))
        .map(|path| path.to_string_lossy().into_owned())
}

#[cfg(test)]
mod atomic_write_tests {
    use super::{save_bytes, save_file, write_file_atomic};
    use std::fs;

    #[test]
    fn create_without_hard_links_still_creates_once() {
        use std::path::Path;
        let dir = std::env::temp_dir().join(format!("bugtext-nolink-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let target = dir.join("note.md");
        let no_links = |_: &Path, _: &Path| Err(std::io::Error::new(std::io::ErrorKind::Unsupported, "no hard links"));
        assert_eq!(super::create_atomic_with(&target, b"first", no_links), Ok(true));
        assert_eq!(fs::read_to_string(&target).unwrap(), "first");
        assert_eq!(super::create_atomic_with(&target, b"second", no_links), Ok(false));
        assert_eq!(fs::read_to_string(&target).unwrap(), "first");
        let leftovers = fs::read_dir(&dir).unwrap().filter(|entry| entry.as_ref().unwrap().file_name() != "note.md").count();
        assert_eq!(leftovers, 0, "no temporary file left behind");
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn atomic_write_replaces_and_leaves_no_temp() {
        let dir = std::env::temp_dir().join(format!(
            "bugtext-atomic-write-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("note.md");
        fs::write(&path, "old").unwrap();
        write_file_atomic(path.to_string_lossy().into_owned(), "new".to_string(), None, None).unwrap();
        assert!(write_file_atomic(path.to_string_lossy().into_owned(), "unsafe".into(), Some(dir.to_string_lossy().into_owned()), Some("old".into())).is_err());
        let elsewhere = std::env::temp_dir().join(format!("bugtext-outside-{}", std::process::id()));
        fs::create_dir_all(&elsewhere).unwrap();
        assert!(write_file_atomic(path.to_string_lossy().into_owned(), "unsafe".into(), Some(elsewhere.to_string_lossy().into_owned()), Some("new".into())).is_err());
        // A link inside the folder that points outside it is refused, and the
        // outside file is left alone.
        let outside = elsewhere.join("outside.md");
        fs::write(&outside, "keep").unwrap();
        let link = dir.join("link.md");
        std::os::unix::fs::symlink(&outside, &link).unwrap();
        assert!(write_file_atomic(link.to_string_lossy().into_owned(), "unsafe".into(), Some(dir.to_string_lossy().into_owned()), None).is_err());
        assert_eq!(fs::read_to_string(&outside).unwrap(), "keep");
        fs::remove_file(&link).unwrap();
        fs::remove_dir_all(elsewhere).unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "new");
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 1);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn save_bytes_replaces_and_leaves_no_temp() {
        let dir = std::env::temp_dir().join(format!(
            "bugtext-save-bytes-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("note.md");
        fs::write(&path, "old").unwrap();
        save_bytes(path.to_string_lossy().into_owned(), b"new".to_vec()).unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "new");
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 1);
        fs::remove_dir_all(dir).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn save_file_keeps_symlink() {
        use std::os::unix::fs::symlink;
        let dir = std::env::temp_dir().join(format!(
            "bugtext-save-link-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        let real = dir.join("real.md");
        let link = dir.join("link.md");
        fs::write(&real, "old").unwrap();
        symlink("real.md", &link).unwrap();
        save_file(link.to_string_lossy().into_owned(), "new".to_string()).unwrap();
        assert!(fs::symlink_metadata(&link)
            .unwrap()
            .file_type()
            .is_symlink());
        assert_eq!(fs::read_to_string(&real).unwrap(), "new");
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 2);
        fs::remove_dir_all(dir).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn save_file_keeps_permissions() {
        use std::os::unix::fs::PermissionsExt;
        let dir = std::env::temp_dir().join(format!(
            "bugtext-save-mode-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("note.md");
        fs::write(&path, "old").unwrap();
        fs::set_permissions(&path, fs::Permissions::from_mode(0o600)).unwrap();
        save_file(path.to_string_lossy().into_owned(), "new".to_string()).unwrap();
        assert_eq!(
            fs::metadata(&path).unwrap().permissions().mode() & 0o777,
            0o600
        );
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn save_file_creates_new_file() {
        let dir = std::env::temp_dir().join(format!(
            "bugtext-save-new-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("note.md");
        save_file(path.to_string_lossy().into_owned(), "new".to_string()).unwrap();
        assert_eq!(fs::read_to_string(path).unwrap(), "new");
        fs::remove_dir_all(dir).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn save_file_failure_keeps_original() {
        use std::os::unix::fs::PermissionsExt;
        if std::env::var("USER") == Ok("root".into()) {
            return;
        }
        let dir = std::env::temp_dir().join(format!(
            "bugtext-save-fail-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("note.md");
        fs::write(&path, "old").unwrap();
        fs::set_permissions(&dir, fs::Permissions::from_mode(0o555)).unwrap();
        assert!(save_file(path.to_string_lossy().into_owned(), "new".to_string()).is_err());
        fs::set_permissions(&dir, fs::Permissions::from_mode(0o755)).unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "old");
        assert!(!fs::read_dir(&dir).unwrap().any(|entry| entry
            .unwrap()
            .file_name()
            .to_string_lossy()
            .contains(".bugtext-tmp-")));
        fs::remove_dir_all(dir).unwrap();
    }
}

#[cfg(test)]
mod list_dir_tests {
    use super::{read_entries, Entry};
    use std::fs;

    #[test]
    fn lists_dirs_first_then_files_sorted() {
        let tmp = std::env::temp_dir().join("bugtext_listdir_test");
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("zeta")).unwrap();
        fs::create_dir_all(tmp.join("alpha")).unwrap();
        fs::write(tmp.join("b.md"), "x").unwrap();
        fs::write(tmp.join("A.txt"), "x").unwrap();

        let got: Vec<(String, bool)> = read_entries(tmp.to_str().unwrap())
            .unwrap()
            .into_iter()
            .map(|e: Entry| (e.name, e.is_dir))
            .collect();

        assert_eq!(
            got,
            vec![
                ("alpha".into(), true),
                ("zeta".into(), true),
                ("A.txt".into(), false),
                ("b.md".into(), false),
            ]
        );
        let _ = fs::remove_dir_all(&tmp);
    }

    #[cfg(unix)]
    #[test]
    fn symlink_to_dir_is_listed_as_dir() {
        use std::os::unix::fs::symlink;
        let tmp = std::env::temp_dir().join("bugtext_symlink_test");
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("real")).unwrap();
        fs::write(tmp.join("real/f.md"), "x").unwrap();
        symlink(tmp.join("real"), tmp.join("link-dir")).unwrap();
        symlink(tmp.join("real/f.md"), tmp.join("link-file")).unwrap();
        symlink(tmp.join("nope"), tmp.join("broken")).unwrap();

        let got: std::collections::HashMap<String, bool> = read_entries(tmp.to_str().unwrap())
            .unwrap()
            .into_iter()
            .map(|e: Entry| (e.name, e.is_dir))
            .collect();

        assert_eq!(got.get("link-dir"), Some(&true)); // followed to a dir
        assert_eq!(got.get("link-file"), Some(&false));
        assert_eq!(got.get("broken"), Some(&false)); // broken link still shown
        let _ = fs::remove_dir_all(&tmp);
    }
}

#[cfg(test)]
mod crud_tests {
    use super::{create_dir_at, create_file_at, rename_at};
    use std::fs;

    #[test]
    fn create_and_rename_reject_existing() {
        let tmp = std::env::temp_dir().join("bugtext_crud_test");
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();
        let file = tmp.join("a.md");
        let file_str = file.to_str().unwrap();

        create_file_at(file_str).unwrap();
        assert!(file.exists());
        assert!(create_file_at(file_str).is_err());

        let directory = tmp.join("sub");
        create_dir_at(directory.to_str().unwrap()).unwrap();
        assert!(directory.is_dir());

        let renamed = tmp.join("b.md");
        rename_at(file_str, renamed.to_str().unwrap()).unwrap();
        assert!(renamed.exists() && !file.exists());
        assert!(rename_at(renamed.to_str().unwrap(), directory.to_str().unwrap()).is_err());

        let _ = fs::remove_dir_all(&tmp);
    }
}

#[cfg(test)]
mod duplicate_tests {
    use super::{duplicate_path as duplicate_path_async, duplicate_target};
    use std::collections::HashSet;
    use std::fs;
    use std::path::Path;

    fn duplicate_path(path: String) -> Result<String, String> {
        tauri::async_runtime::block_on(duplicate_path_async(path))
    }

    #[test]
    fn picks_first_free_copy_name() {
        let mut taken: HashSet<String> = HashSet::new();

        assert_eq!(
            duplicate_target("/d", "a", "md", &|path| taken.contains(path)),
            "/d/a copy.md"
        );

        taken.insert("/d/a copy.md".into());
        assert_eq!(
            duplicate_target("/d", "a", "md", &|path| taken.contains(path)),
            "/d/a copy 2.md"
        );

        taken.insert("/d/a copy 2.md".into());
        assert_eq!(
            duplicate_target("/d", "a", "md", &|path| taken.contains(path)),
            "/d/a copy 3.md"
        );

        assert_eq!(
            duplicate_target("/d", "notes", "", &|path| taken.contains(path)),
            "/d/notes copy"
        );
    }

    #[test]
    fn duplicates_files_and_dotted_directories() {
        let tmp = std::env::temp_dir().join("bugtext_duplicate_test");
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();

        let file = tmp.join("note.md");
        fs::write(&file, "hello").unwrap();
        let file_copy = duplicate_path(file.to_string_lossy().into_owned()).unwrap();
        assert!(file_copy.ends_with("note copy.md"));
        assert_eq!(fs::read_to_string(file_copy).unwrap(), "hello");

        let directory = tmp.join("docs.v1");
        fs::create_dir_all(&directory).unwrap();
        fs::write(directory.join("inside.txt"), "inside").unwrap();
        let directory_copy = duplicate_path(directory.to_string_lossy().into_owned()).unwrap();
        assert!(directory_copy.ends_with("docs.v1 copy"));
        assert_eq!(
            fs::read_to_string(Path::new(&directory_copy).join("inside.txt")).unwrap(),
            "inside"
        );

        let _ = fs::remove_dir_all(&tmp);
    }
}

#[cfg(test)]
mod backup_tests {
    use super::{backup_file_at, backup_path_for};
    use std::fs;

    #[test]
    fn builds_hidden_pdf_backup_path() {
        let path = std::path::Path::new("/tmp/report.final.pdf");
        let backup = backup_path_for(path, 12345).unwrap();
        assert_eq!(
            backup.to_string_lossy(),
            "/tmp/.bugtext-pdf-backups/report.final.12345.pdf"
        );
    }

    #[test]
    fn copies_file_to_backup_directory() {
        let tmp = std::env::temp_dir().join("bugtext_pdf_backup_test");
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();
        let source = tmp.join("invoice.pdf");
        fs::write(&source, b"%PDF original").unwrap();

        let backup = backup_file_at(&source, 98765).unwrap();
        assert_eq!(fs::read(&backup).unwrap(), b"%PDF original");
        assert!(backup.ends_with(".bugtext-pdf-backups/invoice.98765.pdf"));

        let _ = fs::remove_dir_all(&tmp);
    }
}

#[cfg(test)]
mod drop_copy_tests {
    use super::copy_into_directory;
    use std::fs;

    #[test]
    fn copies_files_and_rejects_name_collisions() {
        let tmp = std::env::temp_dir().join("bugtext_drop_copy_test");
        let _ = fs::remove_dir_all(&tmp);
        let source_dir = tmp.join("source");
        let destination_dir = tmp.join("destination");
        fs::create_dir_all(&source_dir).unwrap();
        fs::create_dir_all(&destination_dir).unwrap();
        let source = source_dir.join("notes.md");
        fs::write(&source, "hello").unwrap();

        let copied = copy_into_directory(&source, &destination_dir).unwrap();
        assert_eq!(fs::read_to_string(&copied).unwrap(), "hello");
        assert!(copy_into_directory(&source, &destination_dir).is_err());

        let _ = fs::remove_dir_all(&tmp);
    }
}

#[cfg(test)]
mod walk_tests {
    use super::{should_skip, walk_files, walk_search_files};
    use std::fs;

    #[test]
    fn should_skip_hidden_and_known_dirs() {
        assert!(should_skip(".git"));
        assert!(should_skip("node_modules"));
        assert!(should_skip(".DS_Store"));
        assert!(!should_skip("notes.md"));
        assert!(!should_skip("src"));
    }

    #[test]
    fn search_walk_honours_gitignore_inside_a_repository() {
        let tmp = std::env::temp_dir().join("bugtext_search_walk_test");
        let _ = fs::remove_dir_all(&tmp);
        for dir in [".git", "build", "docs", "src/__pycache__", "node_modules/pkg"] {
            fs::create_dir_all(tmp.join(dir)).unwrap();
        }
        fs::write(tmp.join(".gitignore"), "build/\n*.log\n").unwrap();
        for file in ["build/report.md", "docs/a.md", "docs/run.log", "src/app.py", "src/__pycache__/app.pyc", "node_modules/pkg/index.js", ".env"] {
            fs::write(tmp.join(file), "x").unwrap();
        }

        let (out, capped) = walk_search_files(&tmp, &|| true);

        assert!(!capped);
        assert_eq!(out, vec!["docs/a.md".to_string(), "src/app.py".to_string()]);
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn search_walk_ignores_gitignore_outside_a_repository() {
        let tmp = std::env::temp_dir().join("bugtext_search_walk_nogit_test");
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("build")).unwrap();
        fs::write(tmp.join(".gitignore"), "build/\n").unwrap();
        fs::write(tmp.join("build/notes.md"), "x").unwrap();

        let (out, _) = walk_search_files(&tmp, &|| true);

        assert_eq!(out, vec!["build/notes.md".to_string()]);
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn walk_returns_relative_files_skipping_noise() {
        let tmp = std::env::temp_dir().join("bugtext_walk_test");
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("src")).unwrap();
        fs::create_dir_all(tmp.join(".git")).unwrap();
        fs::create_dir_all(tmp.join("node_modules/pkg")).unwrap();
        fs::write(tmp.join("readme.md"), "x").unwrap();
        fs::write(tmp.join("src/main.ts"), "x").unwrap();
        fs::write(tmp.join(".hidden"), "x").unwrap();
        fs::write(tmp.join(".git/config"), "x").unwrap();
        fs::write(tmp.join("node_modules/pkg/index.js"), "x").unwrap();

        let mut out: Vec<String> = Vec::new();
        walk_files(&tmp, &tmp, &mut out);
        out.sort();

        assert_eq!(
            out,
            vec!["readme.md".to_string(), "src/main.ts".to_string()]
        );
        let _ = fs::remove_dir_all(&tmp);
    }
}

#[cfg(test)]
mod ai_settings_tests {
    use super::resolve_ai_settings_at;
    use std::fs;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::time::{SystemTime, UNIX_EPOCH};

    static TMP_COUNTER: AtomicUsize = AtomicUsize::new(0);

    fn tmp() -> std::path::PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let counter = TMP_COUNTER.fetch_add(1, Ordering::Relaxed);
        let dir = std::env::temp_dir().join(format!(
            "bugtext_ai_settings_{}_{}_{}",
            std::process::id(),
            nanos,
            counter,
        ));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn creates_agent_json_with_default_when_none_exist() {
        let dir = tmp();
        let got = resolve_ai_settings_at(&dir, "{\"default\":true}").unwrap();
        assert_eq!(got.contents, "{\"default\":true}");
        assert!(dir.join("agent.json").exists());
        assert!(!dir.join("ai.json").exists());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn migrates_legacy_ai_json_to_agent_json() {
        let dir = tmp();
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("ai.json"), "{\"legacy\":1}").unwrap();
        let got = resolve_ai_settings_at(&dir, "{\"default\":true}").unwrap();
        // Legacy contents are preserved, not overwritten by the default.
        assert_eq!(got.contents, "{\"legacy\":1}");
        assert!(dir.join("agent.json").exists());
        assert!(!dir.join("ai.json").exists());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn keeps_agent_json_and_ignores_stale_ai_json() {
        let dir = tmp();
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("agent.json"), "{\"current\":1}").unwrap();
        fs::write(dir.join("ai.json"), "{\"legacy\":1}").unwrap();
        let got = resolve_ai_settings_at(&dir, "{\"default\":true}").unwrap();
        // agent.json wins; the stale legacy file is left untouched (no migration).
        assert_eq!(got.contents, "{\"current\":1}");
        assert_eq!(
            fs::read_to_string(dir.join("ai.json")).unwrap(),
            "{\"legacy\":1}"
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn strips_plaintext_provider_keys_from_v1_backup() {
        let dir = tmp();
        fs::create_dir_all(&dir).unwrap();
        fs::write(
            dir.join("agent.json"),
            r#"{"providers":[{"id":"OpenAI","type":"http","key":"plaintext"}]}"#,
        )
        .unwrap();
        resolve_ai_settings_at(&dir, "{}").unwrap();
        let backup = fs::read_to_string(dir.join("agent.v1.json")).unwrap();
        assert!(!backup.contains("plaintext"));
        assert!(backup.contains("providers"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn backs_up_v1_agent_json_once_before_upgrade() {
        let dir = tmp();
        fs::create_dir_all(&dir).unwrap();
        let original = r#"{"providers":[],"defaultProvider":"ollama"}"#;
        fs::write(dir.join("agent.json"), original).unwrap();
        resolve_ai_settings_at(&dir, "{\"version\":2}").unwrap();
        assert_eq!(
            fs::read_to_string(dir.join("agent.v1.json")).unwrap(),
            original
        );

        fs::write(dir.join("agent.v1.json"), "preserve this backup").unwrap();
        resolve_ai_settings_at(&dir, "{\"version\":2}").unwrap();
        assert_eq!(
            fs::read_to_string(dir.join("agent.v1.json")).unwrap(),
            "preserve this backup"
        );
        let _ = fs::remove_dir_all(&dir);
    }
}

#[tauri::command]
pub fn ai_models_cache_read(app: tauri::AppHandle) -> Result<String, String> {
    use tauri::Manager;
    let path = app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?
        .join("ai-models-cache.json");
    match fs::read_to_string(path) {
        Ok(contents) => Ok(contents),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok("{}".to_string()),
        Err(error) => Err(error.to_string()),
    }
}

#[tauri::command]
pub fn ai_models_cache_write(app: tauri::AppHandle, contents: String) -> Result<(), String> {
    use tauri::Manager;
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?;
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    fs::write(dir.join("ai-models-cache.json"), contents).map_err(|error| error.to_string())
}

#[cfg(test)]
mod same_file_tests {
    use super::same_file;
    use std::fs;

    #[test]
    fn matches_same_path_and_symlink_but_not_other_or_missing() {
        let dir = std::env::temp_dir().join(format!("bugtext_same_file_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("a.pdf");
        let other = dir.join("b.pdf");
        fs::write(&file, b"a").unwrap();
        fs::write(&other, b"b").unwrap();
        let text = |p: &std::path::Path| p.to_string_lossy().into_owned();
        assert!(same_file(text(&file), text(&dir.join(".").join("a.pdf"))));
        assert!(!same_file(text(&file), text(&other)));
        assert!(!same_file(text(&file), text(&dir.join("missing.pdf"))));
        #[cfg(unix)]
        {
            let link = dir.join("link.pdf");
            std::os::unix::fs::symlink(&file, &link).unwrap();
            assert!(same_file(text(&file), text(&link)));
        }
        let _ = fs::remove_dir_all(&dir);
    }
}

#[cfg(test)]
mod graph_read_tests {
    use super::*;
    #[test]
    fn graph_read_confines_resolved_paths_and_hides_errors() {
        let dir = std::env::temp_dir().join(format!("bugtext-graph-read-{}", std::process::id()));
        let root = dir.join("notes");
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("ok.md"), "safe").unwrap();
        fs::write(dir.join("outside.md"), "outside").unwrap();
        let folder = Some(root.to_string_lossy().into_owned());
        assert_eq!(read_file_inner(root.join("ok.md").to_string_lossy().into_owned(), folder.clone()).unwrap(), "safe");
        assert_eq!(read_file_inner(root.join("../outside.md").to_string_lossy().into_owned(), folder.clone()).unwrap_err(), "Note unavailable");
        assert_eq!(read_file_inner(root.join("missing.md").to_string_lossy().into_owned(), folder.clone()).unwrap_err(), "Note unavailable");
        #[cfg(unix)] {
            std::os::unix::fs::symlink(dir.join("outside.md"), root.join("escape.md")).unwrap();
            assert_eq!(read_file_inner(root.join("escape.md").to_string_lossy().into_owned(), folder).unwrap_err(), "Note unavailable");
        }
        fs::remove_dir_all(dir).unwrap();
    }
}

#[cfg(test)]
mod async_file_command_tests {
    use super::{copy_into_folder, delete_to_trash, duplicate_path};
    use std::fs;

    fn scratch(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("bugtext-async-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn duplicate_path_runs_through_async_entry_and_fails_safely() {
        let dir = scratch("dup");
        fs::create_dir_all(dir.join("folder/sub")).unwrap();
        fs::write(dir.join("folder/sub/a.txt"), "a").unwrap();
        let copy = tauri::async_runtime::block_on(duplicate_path(dir.join("folder").to_string_lossy().into_owned())).unwrap();
        assert!(copy.ends_with("folder copy"));
        assert_eq!(fs::read_to_string(std::path::Path::new(&copy).join("sub/a.txt")).unwrap(), "a");
        assert!(tauri::async_runtime::block_on(duplicate_path(dir.join("missing.md").to_string_lossy().into_owned())).is_err());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn copy_into_folder_runs_through_async_entry_and_fails_safely() {
        let dir = scratch("copy");
        let dest = dir.join("dest");
        fs::create_dir_all(&dest).unwrap();
        fs::write(dir.join("n.md"), "note").unwrap();
        let copied = tauri::async_runtime::block_on(copy_into_folder(
            dir.join("n.md").to_string_lossy().into_owned(),
            dest.to_string_lossy().into_owned(),
        ))
        .unwrap();
        assert_eq!(fs::read_to_string(copied).unwrap(), "note");
        assert!(tauri::async_runtime::block_on(copy_into_folder(
            dir.join("nope.md").to_string_lossy().into_owned(),
            dest.to_string_lossy().into_owned(),
        ))
        .is_err());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn delete_to_trash_fails_safely_through_async_entry() {
        let dir = scratch("trash-missing");
        let missing = dir.join("does-not-exist.txt");
        assert!(tauri::async_runtime::block_on(delete_to_trash(missing.to_string_lossy().into_owned())).is_err());
        let _ = fs::remove_dir_all(dir);
    }

    /// Moves a real file to the user's Trash, so it only runs on request:
    /// `cargo test -- --ignored delete_to_trash`.
    #[test]
    #[ignore]
    fn delete_to_trash_runs_through_async_entry_and_fails_safely() {
        let dir = scratch("trash");
        let file = dir.join("bugtext-async-trash-test.txt");
        fs::write(&file, "x").unwrap();
        tauri::async_runtime::block_on(delete_to_trash(file.to_string_lossy().into_owned())).unwrap();
        assert!(!file.exists());
        assert!(tauri::async_runtime::block_on(delete_to_trash(file.to_string_lossy().into_owned())).is_err());
        let _ = fs::remove_dir_all(dir);
    }
}

#[cfg(test)]
mod recipe_runs_tests {
    use super::{read_recipe_runs_at, write_recipe_runs_at};
    use std::fs;

    #[test]
    fn recipe_runs_roundtrip_and_refusals() {
        let dir = std::env::temp_dir().join(format!("bugtext-recipe-runs-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        assert_eq!(read_recipe_runs_at(&dir).unwrap(), "{}");
        write_recipe_runs_at(&dir, r#"{"version":1,"runs":{}}"#).unwrap();
        assert_eq!(read_recipe_runs_at(&dir).unwrap(), r#"{"version":1,"runs":{}}"#);
        assert!(write_recipe_runs_at(&dir, "not json").is_err());
        let big = format!("\"{}\"", "x".repeat(2 * 1024 * 1024 - 1));
        assert!(write_recipe_runs_at(&dir, &big).is_err());
        assert_eq!(read_recipe_runs_at(&dir).unwrap(), r#"{"version":1,"runs":{}}"#);
        let _ = fs::remove_dir_all(dir);
    }
}

#[cfg(test)]
mod search_channel_tests {
    #[test]
    fn palette_search_channel_is_separate_from_panel() {
        assert_eq!(super::search_key("main", None), "main");
        assert_eq!(super::search_key("main", Some("")), "main");
        assert_ne!(super::search_key("main", Some("palette")), "main");
        assert_ne!(
            super::search_key("main", Some("palette")),
            super::search_key("window-2", Some("palette"))
        );
    }
}
