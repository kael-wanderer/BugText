//! Quick Note from any app: a global shortcut shows a small panel over the app in
//! front. The panel never writes files; it relays the text to the BugText window
//! that owns the folder, which runs the ordinary Quick Note write. Closing the panel
//! gives focus back to the app that was in front.
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::mpsc::{self, Sender};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

pub const PANEL: &str = "quick-note";
const PANEL_SIZE: (f64, f64) = (560.0, 112.0);
const REPLY_TIMEOUT: Duration = Duration::from_secs(10);
const OPEN_TIMEOUT: Duration = Duration::from_secs(15);
pub const NO_FOLDER: &str = "Open a folder in BugText first.";
const PINNED_GONE: &str = "The Quick Note folder no longer exists.";

static REQUEST_ID: AtomicU64 = AtomicU64::new(1);

#[derive(Default)]
pub struct QuickNoteState {
    shortcut: Mutex<Option<Shortcut>>,
    pinned: Mutex<Option<PathBuf>>,
    /// Process id of the app that was in front when the panel opened.
    front_pid: Mutex<Option<i32>>,
    pending: Mutex<HashMap<String, Sender<Result<Value, String>>>>,
    /// An add is on its way. A pinned folder may open a window, which takes focus from
    /// the panel; that blur must not forget the app to give focus back to. A count, so
    /// the first of two overlapping adds to finish does not end the second one's.
    adding: AtomicUsize,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Target {
    /// Window that owns the folder, or None when the pinned folder has no window yet.
    pub label: Option<String>,
    pub folder: String,
    pub folder_name: String,
}

fn folder_name(folder: &Path) -> String {
    folder.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| folder.to_string_lossy().into_owned())
}

/// Picks where a note goes: the pinned folder (and the window showing it, if any), or
/// the folder of the window used last. `windows` lists each window's label and folder.
pub fn choose_target(
    pinned: Option<&Path>,
    last_focused: Option<&str>,
    windows: &[(String, Option<PathBuf>)],
    pinned_exists: bool,
) -> Result<Target, String> {
    if let Some(pinned) = pinned {
        if !pinned_exists {
            return Err(PINNED_GONE.to_string());
        }
        let label = windows.iter().find(|(_, folder)| folder.as_deref() == Some(pinned)).map(|(label, _)| label.clone());
        return Ok(Target { label, folder: pinned.to_string_lossy().into_owned(), folder_name: folder_name(pinned) });
    }
    let with_folder = |label: &str| windows.iter().find(|(l, f)| l == label && f.is_some());
    let chosen = last_focused.and_then(with_folder).or_else(|| windows.iter().find(|(_, f)| f.is_some()));
    match chosen {
        Some((label, Some(folder))) => Ok(Target { label: Some(label.clone()), folder: folder.to_string_lossy().into_owned(), folder_name: folder_name(folder) }),
        _ => Err(NO_FOLDER.to_string()),
    }
}

fn window_folders(app: &AppHandle) -> Vec<(String, Option<PathBuf>)> {
    let Some(state) = app.try_state::<crate::mcp_server::McpState>() else { return Vec::new() };
    let mut out = Vec::new();
    for label in app.webview_windows().keys() {
        if label == PANEL || label == "presenter" {
            continue;
        }
        let folder = crate::mcp_server::window_folder(&state, label);
        out.push((label.clone(), folder));
    }
    out
}

fn last_focused(app: &AppHandle) -> Option<String> {
    app.try_state::<crate::native_windows::FocusedWindowState>()?.0.lock().ok()?.clone()
}

fn current_target(app: &AppHandle) -> Result<Target, String> {
    let state = app.state::<QuickNoteState>();
    let pinned = state.pinned.lock().map_err(|e| e.to_string())?.clone();
    let exists = pinned.as_deref().is_some_and(Path::is_dir);
    choose_target(pinned.as_deref(), last_focused(app).as_deref(), &window_folders(app), exists)
}

// ---- shortcut ---------------------------------------------------------------

/// Turns the global shortcut on or off and sets the pinned folder ("" = last window).
#[tauri::command]
pub fn quick_note_global_configure(app: AppHandle, state: State<'_, QuickNoteState>, enabled: bool, shortcut: String, pinned: String) -> Result<(), String> {
    *state.pinned.lock().map_err(|e| e.to_string())? = if pinned.trim().is_empty() { None } else { Some(PathBuf::from(pinned.trim())) };
    let manager = app.global_shortcut();
    let mut current = state.shortcut.lock().map_err(|e| e.to_string())?;
    let wanted = if enabled { Some(shortcut.parse::<Shortcut>().map_err(|_| format!("{shortcut} is not a shortcut BugText can use."))?) } else { None };
    if *current == wanted {
        return Ok(());
    }
    if let Some(old) = current.take() {
        let _ = manager.unregister(old);
    }
    if let Some(new) = wanted {
        manager
            .on_shortcut(new, |app, _shortcut, event| {
                if event.state == ShortcutState::Pressed {
                    toggle_panel(app);
                }
            })
            .map_err(|_| "This shortcut is used by another app. Record a different one.".to_string())?;
        *current = Some(new);
    }
    Ok(())
}

// ---- panel window -------------------------------------------------------------

fn toggle_panel(app: &AppHandle) {
    if let Some(panel) = app.get_webview_window(PANEL) {
        if panel.is_visible().unwrap_or(false) {
            close_panel(app, true);
            return;
        }
    }
    remember_front_app(app);
    if let Err(error) = show_panel(app) {
        eprintln!("quick note panel: {error}");
    }
}

fn show_panel(app: &AppHandle) -> tauri::Result<()> {
    let panel = match app.get_webview_window(PANEL) {
        Some(panel) => panel,
        None => WebviewWindowBuilder::new(app, PANEL, WebviewUrl::App("quick-note.html".into()))
            .title("Quick Note")
            .inner_size(PANEL_SIZE.0, PANEL_SIZE.1)
            .resizable(false)
            .decorations(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .visible_on_all_workspaces(true)
            .visible(false)
            .build()?,
    };
    if let Some((x, y)) = panel_position(app) {
        panel.set_position(tauri::LogicalPosition::new(x, y))?;
    }
    panel.show()?;
    panel.set_focus()?;
    panel.emit_to(PANEL, "bugtext://quick-note-opened", ())?;
    Ok(())
}

/// Centre of the display under the pointer, a third of the way down.
fn panel_position(app: &AppHandle) -> Option<(f64, f64)> {
    let cursor = app.cursor_position().ok()?;
    let monitors = app.available_monitors().ok()?;
    let monitor = monitors
        .iter()
        .find(|m| {
            let (p, s) = (m.position(), m.size());
            cursor.x >= p.x as f64 && cursor.x < (p.x + s.width as i32) as f64 && cursor.y >= p.y as f64 && cursor.y < (p.y + s.height as i32) as f64
        })
        .or_else(|| monitors.first())?;
    let scale = monitor.scale_factor();
    let (p, s) = (monitor.position(), monitor.size());
    let (x, y, w, h) = (p.x as f64 / scale, p.y as f64 / scale, s.width as f64 / scale, s.height as f64 / scale);
    Some((x + (w - PANEL_SIZE.0) / 2.0, y + h / 3.0 - PANEL_SIZE.1 / 2.0))
}

/// Hides the panel. With `restore`, the app that was in front gets focus back.
pub fn close_panel(app: &AppHandle, restore: bool) {
    let state = app.state::<QuickNoteState>();
    if !restore && state.adding.load(Ordering::SeqCst) > 0 {
        if let Some(panel) = app.get_webview_window(PANEL) {
            let _ = panel.hide();
        }
        return;
    }
    let pid = state.front_pid.lock().ok().and_then(|mut pid| pid.take());
    if let Some(panel) = app.get_webview_window(PANEL) {
        let _ = panel.hide();
    }
    if !restore {
        return;
    }
    match pid {
        Some(pid) => activate_app(pid),
        None => {
            // BugText itself was in front: give focus back to the window used last.
            if let Some(window) = last_focused(app).and_then(|label| app.get_webview_window(&label)) {
                let _ = window.set_focus();
            }
        }
    }
}

#[tauri::command]
pub fn quick_note_close(app: AppHandle, restore: bool) {
    close_panel(&app, restore);
}

#[cfg(target_os = "macos")]
fn remember_front_app(app: &AppHandle) {
    use objc2_app_kit::NSWorkspace;
    let front = NSWorkspace::sharedWorkspace().frontmostApplication().map(|a| a.processIdentifier());
    let own = std::process::id() as i32;
    let pid = front.filter(|pid| *pid > 0 && *pid != own);
    if let Ok(mut slot) = app.state::<QuickNoteState>().front_pid.lock() {
        *slot = pid;
    }
}

#[cfg(not(target_os = "macos"))]
fn remember_front_app(_app: &AppHandle) {}

#[cfg(target_os = "macos")]
fn activate_app(pid: i32) {
    use objc2_app_kit::{NSApplicationActivationOptions, NSRunningApplication};
    if let Some(app) = NSRunningApplication::runningApplicationWithProcessIdentifier(pid) {
        app.activateWithOptions(NSApplicationActivationOptions::empty());
    }
}

#[cfg(not(target_os = "macos"))]
fn activate_app(_pid: i32) {}

// ---- relay ----------------------------------------------------------------------

#[tauri::command]
pub fn quick_note_target(app: AppHandle) -> Result<Target, String> {
    current_target(&app)
}

/// Sends `kind` ("resolve" or "add") to the window that owns the folder and returns its
/// answer. A pinned folder with no window is opened in a new window first.
#[tauri::command]
pub async fn quick_note_relay(app: AppHandle, kind: String, request_id: String, text: Option<String>) -> Result<Value, String> {
    if kind != "resolve" && kind != "add" {
        return Err("Unknown Quick Note request.".to_string());
    }
    tauri::async_runtime::spawn_blocking(move || relay_blocking(&app, &kind, &request_id, text))
        .await
        .map_err(|e| e.to_string())?
}

struct Adding<'a>(&'a AtomicUsize);
impl<'a> Adding<'a> {
    fn start(count: &'a AtomicUsize) -> Self {
        count.fetch_add(1, Ordering::SeqCst);
        Adding(count)
    }
}
impl Drop for Adding<'_> {
    fn drop(&mut self) { self.0.fetch_sub(1, Ordering::SeqCst); }
}

fn relay_blocking(app: &AppHandle, kind: &str, request_id: &str, text: Option<String>) -> Result<Value, String> {
    let state = app.state::<QuickNoteState>();
    let _adding = (kind == "add").then(|| Adding::start(&state.adding));
    let target = current_target(app)?;
    let label = match target.label {
        Some(label) => label,
        None if kind == "resolve" => return Ok(json!({ "relative": null, "folderName": target.folder_name })),
        None => open_and_wait(app, &target.folder)?,
    };
    let window = app.get_webview_window(&label).ok_or(NO_FOLDER)?;
    let id = format!("qn-{}", REQUEST_ID.fetch_add(1, Ordering::Relaxed));
    let (sender, receiver) = mpsc::channel();
    state.pending.lock().map_err(|e| e.to_string())?.insert(id.clone(), sender);
    let payload = json!({ "id": id, "kind": kind, "requestId": request_id, "text": text, "folder": target.folder });
    if let Err(error) = window.emit_to(label.as_str(), "bugtext://quick-note-request", payload) {
        state.pending.lock().map_err(|e| e.to_string())?.remove(&id);
        return Err(error.to_string());
    }
    let result = receiver.recv_timeout(REPLY_TIMEOUT);
    state.pending.lock().map_err(|e| e.to_string())?.remove(&id);
    let mut value = result.map_err(|_| "BugText did not answer. Try again.".to_string())??;
    if let Value::Object(map) = &mut value {
        map.insert("folderName".into(), Value::String(target.folder_name));
    }
    Ok(value)
}

fn open_and_wait(app: &AppHandle, folder: &str) -> Result<String, String> {
    crate::recent_folders::open_folder_window(app, folder.to_string());
    let wanted = Path::new(folder);
    let deadline = Instant::now() + OPEN_TIMEOUT;
    while Instant::now() < deadline {
        if let Some(label) = window_folders(app).into_iter().find(|(_, f)| f.as_deref() == Some(wanted)).map(|(l, _)| l) {
            return Ok(label);
        }
        std::thread::sleep(Duration::from_millis(150));
    }
    Err("BugText could not open the Quick Note folder.".to_string())
}

#[tauri::command]
pub fn quick_note_reply(state: State<'_, QuickNoteState>, id: String, ok: bool, result: Option<Value>, error: Option<String>) {
    if let Some(sender) = state.pending.lock().ok().and_then(|mut p| p.remove(&id)) {
        let _ = sender.send(if ok { Ok(result.unwrap_or(Value::Null)) } else { Err(error.unwrap_or_else(|| "Could not add the note.".to_string())) });
    }
}

/// Opens a BugText window so the person can choose a folder.
#[tauri::command]
pub fn quick_note_open_bugtext(app: AppHandle) -> Result<(), String> {
    close_panel(&app, false);
    let window = crate::native_windows::focused_window(&app).filter(|w| w.label() != PANEL);
    let window = match window {
        Some(window) => window,
        None => crate::native_windows::create(&app, None).map_err(|e| e.to_string())?,
    };
    window.set_focus().map_err(|e| e.to_string())?;
    let _ = window.emit_to(window.label(), "menu", "file.open_folder");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn overlapping_adds_stay_counted_until_the_last_one_ends() {
        let count = AtomicUsize::new(0);
        let first = Adding::start(&count);
        let second = Adding::start(&count);
        drop(first);
        assert_eq!(count.load(Ordering::SeqCst), 1);
        drop(second);
        assert_eq!(count.load(Ordering::SeqCst), 0);
    }

    fn windows() -> Vec<(String, Option<PathBuf>)> {
        vec![
            ("main".into(), Some(PathBuf::from("/notes/work"))),
            ("w2".into(), None),
            ("w3".into(), Some(PathBuf::from("/notes/home"))),
        ]
    }

    #[test]
    fn last_focused_window_with_a_folder_wins() {
        let t = choose_target(None, Some("w3"), &windows(), false).unwrap();
        assert_eq!((t.label.as_deref(), t.folder.as_str(), t.folder_name.as_str()), (Some("w3"), "/notes/home", "home"));
    }

    #[test]
    fn a_focused_window_without_folder_falls_back_to_one_with_a_folder() {
        let t = choose_target(None, Some("w2"), &windows(), false).unwrap();
        assert_eq!(t.label.as_deref(), Some("main"));
    }

    #[test]
    fn no_window_with_a_folder_is_an_error() {
        let only = vec![("w2".to_string(), None)];
        assert_eq!(choose_target(None, Some("w2"), &only, false), Err(NO_FOLDER.to_string()));
        assert_eq!(choose_target(None, None, &[], false), Err(NO_FOLDER.to_string()));
    }

    #[test]
    fn pinned_folder_uses_its_window_or_none() {
        let t = choose_target(Some(Path::new("/notes/home")), Some("main"), &windows(), true).unwrap();
        assert_eq!(t.label.as_deref(), Some("w3"));
        let t = choose_target(Some(Path::new("/notes/other")), Some("main"), &windows(), true).unwrap();
        assert_eq!((t.label, t.folder_name.as_str()), (None, "other"));
    }

    #[test]
    fn missing_pinned_folder_is_reported() {
        assert_eq!(choose_target(Some(Path::new("/gone")), None, &windows(), false), Err(PINNED_GONE.to_string()));
    }

    #[test]
    fn app_shortcut_strings_parse() {
        assert!("Ctrl+Alt+Cmd+N".parse::<Shortcut>().is_ok());
        assert!("Control+Alt+Super+KeyN".parse::<Shortcut>().is_ok());
        assert!("Ctrl+Alt+CmdOrCtrl+N".parse::<Shortcut>().is_ok());
        assert!("CmdOrCtrl+Ctrl+Alt+Shift+Space".parse::<Shortcut>().is_ok());
    }
}
