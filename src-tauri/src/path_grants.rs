//! The files and folders the owner chose, kept in Rust so page content cannot add to them
//! (docs/specs/save-path-checks.html). Only native events add entries: the Open and Save
//! panels, Finder, drops, Allow in the question below and, once, the first launch after this
//! list was introduced.
//!
//! Every command that changes a file at a path from the window calls `authorize`, on a
//! blocking thread, and writes to the path it returns. A path off the list asks the owner in a
//! native dialog; an agent's write is refused instead. Misses are also logged on this Mac.
use crate::mcp_paths::canonical_for_create;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard};

const FILE: &str = "path-grants.json";
const LOG: &str = "path-grants-log.jsonl";
const LIMIT: usize = 2_000;
const LOG_LIMIT: u64 = 256 * 1024;
/// How stale a "last used" time may get before it is written again.
const TOUCH_MS: u64 = 24 * 60 * 60 * 1000;

/// The window shows its own text for this one (`NOT_ALLOWED` in src/files.ts).
pub const NOT_ALLOWED: &str = "Not allowed. This is outside the files and folders you opened in BugText.";
const OWN_FOLDER: &str = "BugText keeps its own settings there, so nothing else can be changed in that folder.";

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
struct Entry { path: PathBuf, folder: bool, used: u64 }

#[derive(Serialize, Deserialize, Default)]
struct Store { version: u8, seeded: bool, entries: Vec<Entry> }

/// What a command acts on when the path is a link: the file it leads to, or the link itself.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum On { Target, Entry }

/// What a command wants to do. It words the question and decides how long Allow lasts.
#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub enum Action {
    Save, Create, CreateFolder, Rename, MoveHere, Trash, Duplicate, AddImages, Export,
    /// Adds files to the folder.
    AddTo,
    /// Runs Git in the folder.
    Git,
}

impl Action {
    fn on(self) -> On {
        match self {
            Self::Rename | Self::MoveHere | Self::Trash | Self::Duplicate | Self::AddImages => On::Entry,
            _ => On::Target,
        }
    }
    /// Allow covers only this action in the folder, until quit.
    fn is_for_folder(self) -> bool { matches!(self, Self::AddTo | Self::Git) }

    fn title(self, folder: bool) -> String {
        let item = if folder { "folder" } else { "file" };
        match self {
            Self::Save => "Save changes to this file?".into(),
            Self::Create => "Create a file here?".into(),
            Self::CreateFolder => "Create a folder here?".into(),
            Self::Rename => format!("Rename or move this {item}?"),
            Self::MoveHere => "Move it here?".into(),
            Self::Trash => format!("Move this {item} to the Trash?"),
            Self::Duplicate => format!("Duplicate this {item}?"),
            Self::AddImages => "Add images beside this note?".into(),
            Self::Export => "Export to this file?".into(),
            Self::AddTo => "Add files to this folder?".into(),
            Self::Git => "Let Git change this folder?".into(),
        }
    }
}

/// The question about one path off the list. `path` is where the write lands.
pub struct Question { pub title: String, pub path: PathBuf, pub saving: bool, pub until_quit: bool }

/// The path as the question shows it: the home folder as `~`, and characters that could
/// break or reorder the text replaced.
pub fn shown(path: &Path, home: Option<&Path>) -> String {
    let text = match home.and_then(|home| path.strip_prefix(home).ok()) {
        Some(rest) => Path::new("~").join(rest),
        None => path.to_path_buf(),
    };
    let hidden = |c: char| c.is_control() || matches!(c, '\u{ad}' | '\u{61c}' | '\u{200b}'..='\u{200f}' | '\u{2028}'..='\u{202e}' | '\u{2060}'..='\u{206f}' | '\u{feff}');
    text.to_string_lossy().chars().map(|c| if hidden(c) { '\u{fffd}' } else { c }).collect()
}

pub struct Grants {
    config: PathBuf,
    store: Store,
    session: HashSet<PathBuf>,
    session_folders: HashSet<(Action, PathBuf)>,
    logged: HashSet<(String, PathBuf)>,
}

/// No folder on the way to `path` is a link, `path` itself left out.
fn folders_are_real(path: &Path) -> bool {
    path.ancestors().skip(1).all(|part| !is_link(part))
}
fn is_link(path: &Path) -> bool { fs::symlink_metadata(path).is_ok_and(|meta| meta.file_type().is_symlink()) }

/// Where a write to `path` lands: links followed; for a missing file, its nearest existing
/// folder followed. None for a relative path, or `..` in the missing part.
fn resolve(path: &Path, on: On) -> Option<PathBuf> {
    if !path.is_absolute() { return None; }
    match on {
        On::Target => path.canonicalize().ok().or_else(|| canonical_for_create(path).ok()),
        On::Entry => {
            let name = path.file_name()?;
            Some(resolve(path.parent()?, On::Target)?.join(name))
        }
    }
}

impl Grants {
    /// A list that is missing or damaged starts empty.
    pub fn open(config: &Path) -> Self {
        let store = fs::read(config.join(FILE)).ok()
            .and_then(|bytes| serde_json::from_slice::<Store>(&bytes).ok())
            .filter(|store| store.version == 1)
            .unwrap_or(Store { version: 1, seeded: false, entries: Vec::new() });
        Self { config: config.to_path_buf(), store, session: HashSet::new(), session_folders: HashSet::new(), logged: HashSet::new() }
    }

    fn save(&self) {
        // A failed write only means the owner is asked again after a restart.
        if let Ok(bytes) = serde_json::to_vec(&self.store) {
            let _ = crate::files::write_atomic_raw(&self.config.join(FILE), &bytes);
        }
    }

    fn insert(&mut self, path: PathBuf, folder: bool, now: u64) {
        self.store.entries.retain(|entry| entry.path != path);
        self.store.entries.push(Entry { path, folder, used: now });
        if self.store.entries.len() > LIMIT {
            self.store.entries.sort_by_key(|entry| entry.used);
            let extra = self.store.entries.len() - LIMIT;
            self.store.entries.drain(..extra);
        }
    }

    /// Adds files, and folders with everything in them, for good. One write for all of them.
    pub fn add_all(&mut self, paths: &[PathBuf], now: u64) {
        for path in paths.iter().filter_map(|path| resolve(path, On::Target)) {
            let folder = path.is_dir();
            self.insert(path, folder, now);
        }
        self.save();
    }

    pub fn add(&mut self, path: &Path, now: u64) { self.add_all(&[path.to_path_buf()], now); }

    /// Adds an export's output file until BugText quits.
    pub fn add_until_quit(&mut self, path: &Path) {
        if let Some(path) = resolve(path, On::Target) { self.session.insert(path); }
    }

    pub fn allows(&mut self, path: &Path, on: On, now: u64) -> bool {
        let Some(path) = resolve(path, on) else { return false };
        self.allows_resolved(&path, now)
    }

    fn allows_resolved(&mut self, path: &Path, now: u64) -> bool {
        if self.is_own(path, On::Target) { return false; }
        if path.starts_with(self.config.canonicalize().unwrap_or_else(|_| self.config.clone())) { return true; }
        if self.session.contains(path) { return true; }
        let Some(entry) = self.store.entries.iter_mut()
            .find(|entry| entry.path == path || (entry.folder && path.starts_with(&entry.path))) else { return false };
        if now.saturating_sub(entry.used) > TOUCH_MS {
            entry.used = now;
            self.save();
        }
        true
    }

    /// After a rename or move: what was allowed at `from` is allowed at `to` instead.
    pub fn moved(&mut self, from: &Path, to: &Path) {
        let (Some(from), Some(to)) = (resolve(from, On::Entry), resolve(to, On::Entry)) else { return };
        let mut changed = false;
        for entry in &mut self.store.entries {
            let Ok(rest) = entry.path.strip_prefix(&from) else { continue };
            // Joining an empty rest would add a trailing slash.
            entry.path = if rest.as_os_str().is_empty() { to.clone() } else { to.join(rest) };
            changed = true;
        }
        if changed { self.save(); }
    }

    /// After a copy made beside its source: the copy of an allowed file is allowed.
    pub fn copied(&mut self, from: &Path, to: &Path, now: u64) {
        if self.allows(from, On::Target, now) && !self.allows(to, On::Target, now) { self.add(to, now); }
    }

    /// Fills the list on the first launch that has one, from `paths` and from what earlier
    /// versions saved. Works once ever; false afterwards.
    pub fn seed(&mut self, paths: &[PathBuf], now: u64) -> bool {
        if self.store.seeded { return false; }
        let mut found = paths.to_vec();
        for name in ["window-sessions.json", "workspaces.json", "settings.json"] {
            let saved = fs::read(self.config.join(name)).ok().and_then(|bytes| serde_json::from_slice(&bytes).ok());
            if let Some(value) = saved { saved_paths(&value, &mut found); }
        }
        for path in found {
            if !path.is_absolute() { continue; }
            if let Ok(path) = path.canonicalize() { let folder = path.is_dir(); self.insert(path, folder, now); }
        }
        self.store.seeded = true;
        self.save();
        true
    }

    /// BugText's own folder, except its templates: written only by commands that take no path.
    /// Renaming or trashing a folder that holds it counts too.
    fn is_own(&self, path: &Path, on: On) -> bool {
        let config = self.config.canonicalize().unwrap_or_else(|_| self.config.clone());
        (path.starts_with(&config) && !path.starts_with(config.join("templates")))
            || (on == On::Entry && config.starts_with(path))
    }

    /// Keeps what Allow stands for: that one path, never what is inside it.
    fn allow(&mut self, action: Action, path: PathBuf, now: u64) {
        if action.is_for_folder() { self.session_folders.insert((action, path)); }
        else if action == Action::Export { self.session.insert(path); }
        else { self.insert(path, false, now); self.save(); }
    }

    /// Writes a path off the list to the local log, once per launch.
    fn log(&mut self, action: &str, path: &Path, now: u64) {
        if !self.logged.insert((action.to_string(), path.to_path_buf())) { return; }
        let log = self.config.join(LOG);
        if fs::metadata(&log).is_ok_and(|meta| meta.len() >= LOG_LIMIT) { return; }
        let line = serde_json::json!({ "at": now, "action": action, "path": path });
        if let Ok(mut file) = fs::OpenOptions::new().create(true).append(true).open(&log) {
            use std::io::Write;
            let _ = writeln!(file, "{line}");
        }
    }
}

/// Paths in saved windows, workspaces and settings: values named as paths, and the folders
/// that capture choices are remembered for.
fn saved_paths(value: &serde_json::Value, out: &mut Vec<PathBuf>) {
    match value {
        serde_json::Value::Array(items) => items.iter().for_each(|item| saved_paths(item, out)),
        serde_json::Value::Object(object) => for (key, item) in object {
            match (key.as_str(), item) {
                ("path" | "folder" | "anywhereFolder", serde_json::Value::String(path)) => out.push(PathBuf::from(path)),
                ("targets", serde_json::Value::Object(folders)) => out.extend(folders.keys().map(PathBuf::from)),
                _ => saved_paths(item, out),
            }
        },
        _ => {}
    }
}

fn now_ms() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64)
}

/// The list, or before `init` the choices waiting for it: when a file or folder starts
/// BugText, macOS hands its path over before the app is set up.
enum List { Waiting(Vec<PathBuf>), Ready(Grants) }
impl List {
    fn ready(&mut self) -> Option<&mut Grants> {
        match self { List::Ready(grants) => Some(grants), List::Waiting(_) => None }
    }
}

/// The list and the one question that may be open. Until `init` every path is refused.
struct Gate { grants: Mutex<List>, question: Mutex<()>, refusals: AtomicU64 }
impl Gate {
    const fn new() -> Self { Self { grants: Mutex::new(List::Waiting(Vec::new())), question: Mutex::new(()), refusals: AtomicU64::new(0) } }
}
static GATE: Gate = Gate::new();
static WRITING: Mutex<()> = Mutex::new(());

fn with(run: impl FnOnce(&mut Grants, u64)) {
    if let Ok(mut grants) = GATE.grants.lock() {
        if let Some(grants) = grants.ready() { run(grants, now_ms()); }
    }
}

fn init_in(gate: &Gate, config: &Path, now: u64) {
    let _ = fs::create_dir_all(config);
    let Ok(mut list) = gate.grants.lock() else { return };
    let mut grants = Grants::open(config);
    if let List::Waiting(paths) = &*list { if !paths.is_empty() { grants.add_all(paths, now); } }
    *list = List::Ready(grants);
}

fn chosen_in(gate: &Gate, paths: &[PathBuf], now: u64) {
    if paths.is_empty() { return; }
    let Ok(mut list) = gate.grants.lock() else { return };
    match &mut *list {
        List::Ready(grants) => grants.add_all(paths, now),
        List::Waiting(waiting) => waiting.extend_from_slice(paths),
    }
}

pub fn init(config: &Path) { init_in(&GATE, config, now_ms()); }

/// The owner chose these: a panel, Finder or a drop. Never call it with paths the window sent.
pub fn chosen(paths: &[PathBuf]) { chosen_in(&GATE, paths, now_ms()); }
pub fn chosen_until_quit(path: &Path) { with(|g, _| g.add_until_quit(path)); }
pub fn moved(from: &Path, to: &Path) { with(|g, _| g.moved(from, to)); }
pub fn copied(from: &Path, to: &Path) { with(|g, now| g.copied(from, to, now)); }

enum Found { Listed(PathBuf), Missing(PathBuf), Refused(&'static str) }

fn look(gate: &Gate, action: Action, path: &Path) -> Found {
    let Ok(mut grants) = gate.grants.lock() else { return Found::Refused(NOT_ALLOWED) };
    let Some(grants) = grants.ready() else { return Found::Refused(NOT_ALLOWED) };
    let on = action.on();
    let Some(target) = resolve(path, on) else { return Found::Refused(NOT_ALLOWED) };
    // A link still left in the path leads nowhere yet; writing would follow it once it does.
    if !folders_are_real(&target) || (on == On::Target && is_link(&target)) { return Found::Refused(NOT_ALLOWED); }
    if grants.is_own(&target, on) { return Found::Refused(OWN_FOLDER); }
    if grants.allows_resolved(&target, now_ms()) || grants.session_folders.contains(&(action, target.clone())) {
        return Found::Listed(target);
    }
    Found::Missing(target)
}

fn authorize_in(gate: &Gate, action: Action, path: &str, ask: impl Fn(&Question) -> bool) -> Result<PathBuf, String> {
    let path = Path::new(path);
    match look(gate, action, path) {
        Found::Listed(target) => return Ok(target),
        Found::Refused(why) => return Err(why.into()),
        Found::Missing(_) => {}
    }
    let refusals = gate.refusals.load(Ordering::SeqCst);
    let _only_one = gate.question.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    // An earlier question may have settled this path.
    let target = match look(gate, action, path) {
        Found::Listed(target) => return Ok(target),
        Found::Refused(why) => return Err(why.into()),
        Found::Missing(target) => target,
    };
    // One refusal answers everything that was waiting behind it, so a burst asks once.
    if gate.refusals.load(Ordering::SeqCst) != refusals { return Err(NOT_ALLOWED.into()); }
    if let Ok(mut grants) = gate.grants.lock() {
        if let Some(grants) = grants.ready() { grants.log(&format!("{action:?}"), &target, now_ms()); }
    }
    let folder = fs::symlink_metadata(&target).is_ok_and(|meta| meta.is_dir());
    let question = Question {
        title: action.title(folder), path: target.clone(),
        saving: matches!(action, Action::Save | Action::Export),
        until_quit: action.is_for_folder() || action == Action::Export,
    };
    if !ask(&question) {
        gate.refusals.fetch_add(1, Ordering::SeqCst);
        return Err(NOT_ALLOWED.into());
    }
    // The answer is for the path that was shown, not for what it leads to by now.
    match look(gate, action, path) {
        Found::Listed(now) | Found::Missing(now) if now == target => {}
        _ => return Err(NOT_ALLOWED.into()),
    }
    if let Ok(mut grants) = gate.grants.lock() {
        if let Some(grants) = grants.ready() { grants.allow(action, target.clone(), now_ms()); }
    }
    Ok(target)
}

fn authorize_agent_in(gate: &Gate, tool: &str, path: &str) -> Result<PathBuf, String> {
    match look(gate, Action::Save, Path::new(path)) {
        Found::Listed(target) => Ok(target),
        Found::Missing(target) => {
            if let Ok(mut grants) = gate.grants.lock() {
                if let Some(grants) = grants.ready() { grants.log(tool, &target, now_ms()); }
            }
            Err(crate::mcp_error::OUTSIDE.into())
        }
        Found::Refused(_) => Err(crate::mcp_error::OUTSIDE.into()),
    }
}

/// Clears a change at a path the window sent, asking the owner when it is off the list. The
/// change must use the returned path. Waits for the answer: never call it on the main thread.
pub fn authorize(window: &tauri::WebviewWindow, action: Action, path: &str) -> Result<PathBuf, String> {
    authorize_in(&GATE, action, path, |question| crate::path_question::ask(window, question))
}

/// `authorize` for an agent's write: a path off the list is refused, never asked about.
pub fn authorize_agent(tool: &str, path: &str) -> Result<PathBuf, String> { authorize_agent_in(&GATE, tool, path) }

/// Clears adding files to `<folder>/<relative>` and returns the folder, links followed.
pub fn authorize_folder(window: &tauri::WebviewWindow, folder: &str, relative: &str) -> Result<PathBuf, String> {
    let (root, inside) = inside_folder(folder, relative)?;
    authorize(window, Action::AddTo, &inside)?;
    Ok(root)
}

/// The folder with links followed, and `<folder>/<relative>` read as the write will read it.
pub fn inside_folder(folder: &str, relative: &str) -> Result<(PathBuf, String), String> {
    let root = Path::new(folder).canonicalize().map_err(|_| "The open folder is not available.")?;
    let mut inside = root.clone();
    inside.extend(crate::templates::plain_parts(relative)?);
    Ok((root, inside.to_string_lossy().into_owned()))
}

/// Held while a file is written: one write at a time, so a change based on what was read
/// cannot overlap another. Refuses a cleared path when a folder in it became a link since.
pub fn begin_write(target: &Path) -> Result<MutexGuard<'static, ()>, String> {
    let turn = WRITING.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    if folders_are_real(target) { Ok(turn) } else { Err(NOT_ALLOWED.into()) }
}

/// Hands over Recents, which only the window knows, on the first launch with a list.
#[tauri::command]
pub async fn path_grants_seed(paths: Vec<PathBuf>) {
    let _ = tauri::async_runtime::spawn_blocking(move || with(|g, now| { g.seed(&paths, now); })).await;
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Env { root: PathBuf, config: PathBuf }
    impl Drop for Env { fn drop(&mut self) { let _ = fs::remove_dir_all(&self.root); } }
    impl Env {
        fn new() -> Self {
            static N: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
            let n = N.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
            let root = std::env::temp_dir().join(format!("bugtext-grants-{}-{n}", std::process::id()));
            let _ = fs::remove_dir_all(&root);
            for dir in ["config/templates", "notes/sub", "notes-old", "other"] { fs::create_dir_all(root.join(dir)).unwrap(); }
            let root = root.canonicalize().unwrap();
            for file in ["notes/a.md", "notes-old/a.md", "other/b.md", "other/c.md"] { fs::write(root.join(file), "x").unwrap(); }
            Self { config: root.join("config"), root }
        }
        fn p(&self, name: &str) -> PathBuf { self.root.join(name) }
        fn grants(&self) -> Grants { Grants::open(&self.config) }
        fn log(&self) -> String { fs::read_to_string(self.config.join(LOG)).unwrap_or_default() }
    }
    fn ok(g: &mut Grants, path: PathBuf) -> bool { g.allows(&path, On::Target, 1) }

    #[test] fn a_folder_allows_what_is_inside_it_and_nothing_beside_it() {
        let e = Env::new(); let mut g = e.grants();
        g.add(&e.p("notes"), 1);
        assert!(ok(&mut g, e.p("notes/a.md")));
        assert!(ok(&mut g, e.p("notes/new/deep/file.md")), "a new file in new folders");
        assert!(ok(&mut g, e.p("notes")));
        assert!(!ok(&mut g, e.p("notes-old/a.md")), "a name that only starts the same");
        assert!(!ok(&mut g, e.p("other/b.md")));
    }
    #[test] fn a_file_allows_only_itself() {
        let e = Env::new(); let mut g = e.grants();
        g.add(&e.p("other/b.md"), 1);
        g.add(&e.p("other/new.md"), 1); // Save As: not there yet
        assert!(ok(&mut g, e.p("other/b.md")));
        assert!(ok(&mut g, e.p("other/new.md")));
        assert!(!ok(&mut g, e.p("other/c.md")));
    }
    #[test] fn dots_and_relative_paths_do_not_get_out() {
        let e = Env::new(); let mut g = e.grants();
        g.add(&e.p("notes"), 1);
        assert!(!ok(&mut g, e.p("notes/../other/b.md")));
        assert!(!ok(&mut g, e.p("notes/missing/../../other/b.md")));
        assert!(!ok(&mut g, PathBuf::from("notes/a.md")));
        assert!(!ok(&mut g, PathBuf::new()));
    }
    #[cfg(unix)]
    #[test] fn a_link_out_of_the_folder_is_outside_but_the_link_itself_is_inside() {
        let e = Env::new(); let mut g = e.grants();
        g.add(&e.p("notes"), 1);
        std::os::unix::fs::symlink(e.p("other/b.md"), e.p("notes/link.md")).unwrap();
        std::os::unix::fs::symlink(e.p("other"), e.p("notes/dir")).unwrap();
        assert!(!ok(&mut g, e.p("notes/link.md")));
        assert!(!ok(&mut g, e.p("notes/dir/new.md")));
        assert!(g.allows(&e.p("notes/link.md"), On::Entry, 1), "moving the link to the Trash");
        assert!(!g.allows(&e.p("notes/dir/c.md"), On::Entry, 1));
    }
    #[test] fn the_settings_folder_is_never_allowed_except_templates() {
        let e = Env::new(); let mut g = e.grants();
        g.add(&e.root, 1);
        assert!(!ok(&mut g, e.p("config/settings.json")));
        assert!(!ok(&mut g, e.p("config/path-grants.json")));
        assert!(!g.allows(&e.p("config"), On::Entry, 1));
        assert!(ok(&mut g, e.p("config/templates/Meeting.md")));
        assert!(ok(&mut e.grants(), e.p("config/templates/Meeting.md")), "with an empty list too");
    }
    #[test] fn the_list_is_kept_and_an_export_lasts_until_quit() {
        let e = Env::new(); let mut g = e.grants();
        g.add(&e.p("notes"), 1);
        g.add_until_quit(&e.p("other/out.pdf"));
        assert!(ok(&mut g, e.p("other/out.pdf")));
        let mut next = e.grants();
        assert!(ok(&mut next, e.p("notes/a.md")));
        assert!(!ok(&mut next, e.p("other/out.pdf")));
    }
    #[test] fn a_rename_takes_the_entry_along() {
        let e = Env::new(); let mut g = e.grants();
        g.add(&e.p("other/b.md"), 1);
        g.add(&e.p("notes/sub"), 1);
        fs::rename(e.p("other/b.md"), e.p("other/z.md")).unwrap();
        g.moved(&e.p("other/b.md"), &e.p("other/z.md"));
        assert!(ok(&mut g, e.p("other/z.md")));
        assert!(!ok(&mut g, e.p("other/b.md")));
        fs::rename(e.p("notes"), e.p("moved")).unwrap();
        g.moved(&e.p("notes"), &e.p("moved"));
        assert!(ok(&mut g, e.p("moved/sub/x.md")));
        assert!(!ok(&mut g, e.p("moved/a.md")), "the parent was not on the list");
    }
    #[test] fn a_copy_of_an_allowed_file_is_allowed() {
        let e = Env::new(); let mut g = e.grants();
        g.add(&e.p("other/b.md"), 1);
        g.copied(&e.p("other/b.md"), &e.p("other/b copy.md"), 1);
        g.copied(&e.p("other/c.md"), &e.p("other/c copy.md"), 1);
        assert!(ok(&mut g, e.p("other/b copy.md")));
        assert!(!ok(&mut g, e.p("other/c copy.md")));
    }
    #[test] fn the_first_launch_fills_the_list_once() {
        let e = Env::new(); let mut g = e.grants();
        assert!(g.seed(&[e.p("notes"), e.p("other/b.md"), e.p("gone.md"), PathBuf::from("relative")], 1));
        assert!(ok(&mut g, e.p("notes/a.md")) && ok(&mut g, e.p("other/b.md")));
        assert!(!ok(&mut g, e.p("gone.md")), "only what exists");
        assert!(!g.seed(&[e.p("other")], 2), "sealed");
        assert!(!e.grants().seed(&[e.p("other")], 3), "sealed after a restart too");
        assert!(!ok(&mut g, e.p("other/c.md")));
    }
    #[test] fn the_first_launch_also_reads_what_earlier_versions_saved() {
        let e = Env::new();
        let quote = |p: PathBuf| serde_json::to_string(&p).unwrap();
        fs::write(e.config.join("window-sessions.json"), format!(r#"{{"windows":{{"a":{{"ui":{{"folder":{},"windows":[{{"files":[{{"path":{}}}]}}]}}}}}}}}"#, quote(e.p("notes")), quote(e.p("other/b.md")))).unwrap();
        fs::write(e.config.join("settings.json"), format!(r#"{{"capture":{{"targets":{{{}:{{}}}}}},"templates":{{"folder":""}}}}"#, quote(e.p("notes-old")))).unwrap();
        fs::write(e.config.join("workspaces.json"), "not json").unwrap();
        let mut g = e.grants();
        g.seed(&[], 1);
        assert!(ok(&mut g, e.p("notes/a.md")));
        assert!(ok(&mut g, e.p("other/b.md")));
        assert!(ok(&mut g, e.p("notes-old/a.md")));
        assert!(!ok(&mut g, e.p("other/c.md")));
    }
    #[test] fn the_oldest_unused_entries_go_first() {
        let e = Env::new(); let mut g = e.grants();
        g.add(&e.p("other/b.md"), 1);
        g.add(&e.p("other/c.md"), 2);
        assert!(g.allows(&e.p("other/b.md"), On::Target, 3 + TOUCH_MS));
        for n in 0..LIMIT - 1 { g.store.entries.push(Entry { path: e.p(&format!("other/{n}")), folder: false, used: 10 }); }
        g.add(&e.p("other/last.md"), 11);
        assert_eq!(g.store.entries.len(), LIMIT);
        assert!(ok(&mut g, e.p("other/b.md")), "used lately");
        assert!(!ok(&mut g, e.p("other/c.md")));
    }
    #[test] fn a_damaged_list_starts_empty() {
        let e = Env::new();
        fs::write(e.config.join(FILE), "{").unwrap();
        let mut g = e.grants();
        assert!(!ok(&mut g, e.p("notes/a.md")));
        g.add(&e.p("notes"), 1);
        assert!(ok(&mut e.grants(), e.p("notes/a.md")));
    }
    #[test] fn a_miss_is_logged_once_for_each_action() {
        let e = Env::new(); let mut g = e.grants();
        g.log("save_file", &e.p("other/b.md"), 5);
        g.log("save_file", &e.p("other/b.md"), 6);
        g.log("delete_to_trash", &e.p("other/b.md"), 7);
        let lines: Vec<serde_json::Value> = e.log().lines().map(|l| serde_json::from_str(l).unwrap()).collect();
        assert_eq!(lines.len(), 2);
        assert_eq!(lines[0], serde_json::json!({ "at": 5, "action": "save_file", "path": e.p("other/b.md") }));
    }
    #[test] fn the_log_stops_growing() {
        let e = Env::new(); let mut g = e.grants();
        fs::write(e.config.join(LOG), vec![b'x'; LOG_LIMIT as usize]).unwrap();
        g.log("save_file", &e.p("other/b.md"), 5);
        assert_eq!(e.log().len() as u64, LOG_LIMIT);
    }

    // Step 2: a miss asks, once.
    fn shared(g: Grants) -> Gate { let gate = Gate::new(); *gate.grants.lock().unwrap() = List::Ready(g); gate }
    fn text(path: PathBuf) -> String { path.to_string_lossy().into_owned() }
    fn never(_: &Question) -> bool { panic!("asked") }

    #[test] fn a_path_that_starts_the_app_is_on_the_list_once_it_loads() {
        let e = Env::new(); let g = Gate::new();
        chosen_in(&g, &[e.p("notes")], 1);
        assert!(authorize_in(&g, Action::Save, &text(e.p("notes/a.md")), never).is_err(), "refused until the list loads");
        init_in(&g, &e.config, 2);
        assert!(authorize_in(&g, Action::Save, &text(e.p("notes/a.md")), never).is_ok());
        assert!(authorize_in(&g, Action::Save, &text(e.p("other/b.md")), |_| false).is_err(), "nothing else");
        assert!(ok(&mut e.grants(), e.p("notes/a.md")), "after a restart too");
    }
    #[test] fn a_path_that_starts_the_app_joins_the_saved_list() {
        let e = Env::new(); e.grants().add(&e.p("other/b.md"), 1);
        let g = Gate::new();
        chosen_in(&g, &[e.p("notes")], 2);
        init_in(&g, &e.config, 2);
        assert!(authorize_in(&g, Action::Save, &text(e.p("other/b.md")), never).is_ok());
        assert!(authorize_in(&g, Action::Save, &text(e.p("notes/a.md")), never).is_ok());
        assert!(g.grants.lock().unwrap().ready().unwrap().seed(&[], 3), "the first-launch fill still runs");
    }
    #[test] fn a_path_on_the_list_is_cleared_without_a_question() {
        let e = Env::new(); let mut g = e.grants();
        g.add(&e.p("notes"), 1);
        let g = shared(g);
        assert_eq!(authorize_in(&g, Action::Save, &text(e.p("notes/a.md")), never), Ok(e.p("notes/a.md")));
        assert_eq!(e.log(), "");
    }
    #[test] fn a_miss_asks_with_the_real_path_and_allow_is_kept_for_that_file_only() {
        let e = Env::new(); let g = shared(e.grants());
        std::os::unix::fs::symlink(e.p("other/b.md"), e.p("notes/link.md")).unwrap();
        let asked = std::cell::RefCell::new(Vec::new());
        let yes = |q: &Question| { asked.borrow_mut().push((q.title.clone(), q.path.clone())); true };
        assert_eq!(authorize_in(&g, Action::Save, &text(e.p("notes/link.md")), yes), Ok(e.p("other/b.md")));
        assert_eq!(*asked.borrow(), [("Save changes to this file?".to_string(), e.p("other/b.md"))]);
        assert_eq!(authorize_in(&g, Action::Save, &text(e.p("other/b.md")), never), Ok(e.p("other/b.md")));
        assert!(ok(&mut e.grants(), e.p("other/b.md")), "after a restart too");
        assert!(!ok(&mut e.grants(), e.p("other/c.md")));
        assert_eq!(e.log().lines().count(), 1, "the miss is logged");
    }
    #[test] fn a_refusal_changes_nothing_and_asks_again_next_time() {
        let e = Env::new(); let g = shared(e.grants());
        let asked = std::cell::Cell::new(0);
        let no = |_: &Question| { asked.set(asked.get() + 1); false };
        for _ in 0..2 { assert_eq!(authorize_in(&g, Action::Save, &text(e.p("other/b.md")), no), Err(NOT_ALLOWED.to_string())); }
        assert_eq!(asked.get(), 2);
        assert!(!ok(&mut e.grants(), e.p("other/b.md")));
    }
    #[test] fn allowing_a_folder_as_a_file_does_not_open_what_is_inside() {
        let e = Env::new(); let g = shared(e.grants());
        assert!(authorize_in(&g, Action::Save, &text(e.p("other")), |_| true).is_ok());
        assert!(!ok(g.grants.lock().unwrap().ready().unwrap(), e.p("other/b.md")));
        assert!(authorize_in(&g, Action::Trash, &text(e.p("notes")), |q| { assert_eq!(q.title, "Move this folder to the Trash?"); true }).is_ok());
        assert!(!ok(g.grants.lock().unwrap().ready().unwrap(), e.p("notes/a.md")));
    }
    #[test] fn allowing_a_folder_covers_that_action_until_quit() {
        let e = Env::new(); let g = shared(e.grants());
        let folder = text(e.p("other"));
        assert!(authorize_in(&g, Action::AddTo, &folder, |_| true).is_ok());
        assert!(authorize_in(&g, Action::AddTo, &folder, never).is_ok());
        for other in [Action::Git, Action::Trash, Action::Save] {
            assert_eq!(authorize_in(&g, other, &folder, |_| false), Err(NOT_ALLOWED.to_string()), "{other:?}");
        }
        assert!(!ok(g.grants.lock().unwrap().ready().unwrap(), e.p("other/b.md")));
        assert!(authorize_in(&shared(e.grants()), Action::AddTo, &folder, |_| false).is_err(), "not kept");
    }
    #[test] fn an_allowed_export_lasts_until_quit() {
        let e = Env::new(); let g = shared(e.grants());
        let out = text(e.p("other/out.pdf"));
        assert!(authorize_in(&g, Action::Export, &out, |_| true).is_ok());
        assert!(authorize_in(&g, Action::Export, &out, never).is_ok());
        assert!(!ok(&mut e.grants(), e.p("other/out.pdf")));
    }
    #[test] fn the_settings_folder_is_refused_without_a_question() {
        let e = Env::new(); let mut g = e.grants();
        g.add(&e.root, 1);
        let g = shared(g);
        for path in ["config/settings.json", "config/path-grants.json", "config"] {
            assert_eq!(authorize_in(&g, Action::Save, &text(e.p(path)), never), Err(OWN_FOLDER.to_string()), "{path}");
        }
        assert_eq!(authorize_in(&g, Action::Rename, &text(e.root.clone()), never), Err(OWN_FOLDER.to_string()), "a folder that holds it");
        assert!(authorize_in(&g, Action::Save, &text(e.p("config/templates/Meeting.md")), never).is_ok());
    }
    #[test] fn unusable_paths_and_a_missing_list_are_refused_without_a_question() {
        let e = Env::new(); let g = shared(e.grants());
        std::os::unix::fs::symlink(e.p("gone.md"), e.p("notes/dangling.md")).unwrap();
        for path in ["notes/a.md".to_string(), String::new(), text(e.p("notes/missing/../../other/b.md")), text(e.p("notes/dangling.md"))] {
            assert_eq!(authorize_in(&g, Action::Create, &path, never), Err(NOT_ALLOWED.to_string()), "{path}");
        }
        assert_eq!(authorize_in(&Gate::new(), Action::Save, &text(e.p("notes/a.md")), never), Err(NOT_ALLOWED.to_string()));
    }
    #[test] fn a_path_that_changes_while_the_question_is_open_is_refused() {
        let e = Env::new(); let g = shared(e.grants());
        let swap = |_: &Question| {
            fs::rename(e.p("notes/sub"), e.p("notes/was")).unwrap();
            std::os::unix::fs::symlink(e.p("other"), e.p("notes/sub")).unwrap();
            true
        };
        assert_eq!(authorize_in(&g, Action::Save, &text(e.p("notes/sub/b.md")), swap), Err(NOT_ALLOWED.to_string()));
        assert!(!ok(g.grants.lock().unwrap().ready().unwrap(), e.p("other/b.md")));
    }
    #[test] fn a_folder_swapped_for_a_link_after_the_check_does_not_redirect_the_write() {
        let e = Env::new(); let mut g = e.grants();
        g.add(&e.p("notes"), 1);
        let target = authorize_in(&shared(g), Action::Save, &text(e.p("notes/sub/b.md")), never).unwrap();
        assert!(begin_write(&target).is_ok());
        fs::rename(e.p("notes/sub"), e.p("notes/was")).unwrap();
        std::os::unix::fs::symlink(e.p("other"), e.p("notes/sub")).unwrap();
        assert_eq!(begin_write(&target).err(), Some(NOT_ALLOWED.to_string()));
    }
    #[test] fn questions_waiting_behind_a_refused_one_are_refused_with_it() {
        let e = Env::new(); let g = shared(e.grants());
        let asked = std::sync::atomic::AtomicU32::new(0);
        let (open, opened) = std::sync::mpsc::channel();
        std::thread::scope(|scope| {
            let first = scope.spawn(|| authorize_in(&g, Action::Save, &text(e.p("other/b.md")), |_| {
                asked.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
                open.send(()).unwrap();
                std::thread::sleep(std::time::Duration::from_millis(200));
                false
            }));
            opened.recv().unwrap();
            let second = scope.spawn(|| authorize_in(&g, Action::Save, &text(e.p("other/c.md")), |_| { asked.fetch_add(1, std::sync::atomic::Ordering::SeqCst); true }));
            assert!(first.join().unwrap().is_err());
            assert!(second.join().unwrap().is_err());
        });
        assert_eq!(asked.load(std::sync::atomic::Ordering::SeqCst), 1);
    }
    #[test] fn an_agent_is_refused_without_a_question() {
        let e = Env::new(); let mut g = e.grants();
        g.add(&e.p("notes"), 1);
        let g = shared(g);
        assert_eq!(authorize_agent_in(&g, "mcp_write_note", &text(e.p("notes/a.md"))), Ok(e.p("notes/a.md")));
        assert_eq!(authorize_agent_in(&g, "mcp_write_note", &text(e.p("other/b.md"))), Err(crate::mcp_error::OUTSIDE.to_string()));
        assert_eq!(e.log().lines().count(), 1);
    }
    #[test] fn a_question_shows_a_name_as_plain_text() {
        let home = PathBuf::from("/Users/me");
        assert_eq!(shown(Path::new("/Users/me/a/b.md"), Some(&home)), "~/a/b.md");
        assert_eq!(shown(Path::new("/Users/meg/b.md"), Some(&home)), "/Users/meg/b.md");
        assert_eq!(shown(Path::new("/x/a\n\nSafe\u{202e}b\u{2028}.md"), None), "/x/a\u{fffd}\u{fffd}Safe\u{fffd}b\u{fffd}.md");
    }
    #[test] fn a_relative_path_is_read_as_the_write_reads_it() {
        let e = Env::new();
        let (root, inside) = inside_folder(&text(e.root.clone()), "config\\settings.json").unwrap();
        assert_eq!((root, inside), (e.root.clone(), text(e.p("config/settings.json"))));
        assert!(inside_folder(&text(e.p("notes")), "../other").is_err());
        assert!(inside_folder(&text(e.p("notes")), "/other").is_err());
    }

    /// Commands that change a file or folder at a path the window sends.
    const CHECKED: &[&str] = &[
        "save_file", "save_bytes", "write_file_atomic", "backup_file",
        "create_file", "create_dir", "rename_path", "delete_to_trash", "duplicate_path", "copy_into_folder",
        "export_pdf", "export_docx", "export_pdf_html", "export_docx_html",
        "create_template", "create_from_template", "append_note", "create_link_note", "import_copy_original", "import_word",
        "save_note_image", "copy_note_image", "copy_note_images",
        "mcp_write_note", "mcp_create_note", "git_action",
    ];
    /// Everything else: reads, window state, and writes to BugText's own fixed files.
    const NO_CHECK: &[&str] = &[
        "open_presenter_window", "close_presenter_window", "present_escape_capture", "present_refocus", "spell_check",
        "spell_suggest", "spell_ignore", "spell_learn", "git_repo", "git_status", "git_diff", "git_diagnostics",
        "git_cancel", "read_workflow_store", "review_scan", "review_mark", "review_expect", "review_unexpect",
        "review_base", "review_reset", "review_close", "review_open", "write_workflow_store",
        "import_html_to_markdown", "import_probe", "import_read_csv", "import_fetch_page", "update_feed_fetch",
        "app_build", "mcp_set_enabled", "mcp_report_window", "mcp_reply", "quick_note_global_configure",
        "quick_note_close", "quick_note_target", "quick_note_relay", "quick_note_reply", "quick_note_open_bugtext",
        "mcp_status", "mcp_client_status", "mcp_register", "mcp_unregister", "ai_models_cache_read",
        "ai_models_cache_write", "pdf_annotations_read", "pdf_annotations_write", "pdf_annotations_move",
        "pdf_annotations_find_by_digest", "pdf_annotations_forget", "pdf_draft_read", "pdf_draft_write", "ai_run",
        "cli_scan", "set_dock_icon", "ai_cancel", "export_diagnostics", "set_default_handler",
        "open_default_apps_settings", "set_secret", "get_secret", "has_secret", "delete_secret", "read_file",
        "read_file_bytes", "same_file", "list_dir", "templates_folder", "list_templates", "read_template",
        "list_files_recursive", "scan_note_links", "scan_note_links_for", "search_in_folder",
        "search_cancel", "replace_preview", "replace_check_groups", "get_settings", "conversations_list",
        "conversation_read", "conversation_write", "conversation_delete", "conversation_restore", "get_ai_settings",
        "read_ai_actions", "write_ai_actions", "recipe_runs_read", "recipe_runs_write", "recovery_write_draft",
        "recovery_clear_draft", "recovery_set_aside_draft", "recovery_list_drafts", "recovery_discard_draft",
        "recovery_list_discarded", "recovery_restore_discarded", "file_stat", "recovery_save_snapshot",
        "recovery_save_snapshot_labeled", "recovery_save_snapshot_bytes_labeled", "recovery_list_snapshots",
        "recovery_read_snapshot", "recovery_read_snapshot_bytes", "recovery_delete_snapshots", "preview_allow",
        "preview_set_doc", "window_launch", "window_sessions_read", "window_session_save", "window_session_remove",
        "window_session_migrate", "transfer_offer", "transfer_windows", "transfer_new_simple",
        "transfer_destination_ready", "transfer_inspect", "transfer_prepare", "transfer_commit", "transfer_take",
        "transfer_installed", "transfer_state", "window_quit_ack", "finish_document_close", "open_session_window",
        "take_window_session", "window_ready", "window_start", "window_claim_document", "document_owned_elsewhere",
        "window_finish_document", "window_next_open", "window_ack_open", "window_report_paths",
        "window_open_preference", "route_open_paths", "route_dropped_folders", "sync_view_menu", "set_accelerators",
        "window_fullscreen_toggle", "window_tile", "new_window", "set_pinned_workspaces", "set_recent_folders",
        "take_window_folder", "finish_window_folder", "read_workspaces", "write_workspaces", "workspace_claim",
        "workspace_release", "workspace_owner", "workspace_folder_owner", "workspace_focus", "workspace_open_window",
        "take_window_workspace", "path_grants_seed", "pick_open", "pick_folder", "pick_save", "write_settings_file",
    ];

    #[test] fn every_command_is_either_checked_or_known_to_need_no_check() {
        let lib = include_str!("lib.rs");
        let list = lib.split("generate_handler![").nth(1).unwrap().split("])").next().unwrap();
        let names: Vec<&str> = list.split(',').map(|item| item.trim().rsplit("::").next().unwrap()).filter(|name| !name.is_empty()).collect();
        assert!(names.len() > 100);
        for name in &names {
            assert!(CHECKED.contains(name) != NO_CHECK.contains(name), "{name}: does it change a file at a path the window sends? Add path_grants::authorize and list it in CHECKED, or list it in NO_CHECK");
        }
        for name in CHECKED.iter().chain(NO_CHECK) { assert!(names.contains(name), "{name} is not a command any more"); }
    }
    #[test] fn the_checked_commands_do_check() {
        let src = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
        let sources: Vec<String> = fs::read_dir(src).unwrap().filter_map(|entry| fs::read_to_string(entry.unwrap().path()).ok()).collect();
        for name in CHECKED {
            let body = sources.iter().find_map(|text| {
                let start = [format!("#[tauri::command]\npub fn {name}("), format!("#[tauri::command]\npub async fn {name}(")].iter().find_map(|head| text.find(head.as_str()))?;
                text[start..].split("\n}").next()
            });
            assert!(body.is_some_and(|body| body.contains("pub async fn") && body.contains("path_grants::authorize")), "{name} does not check its path off the main thread");
        }
    }
}
