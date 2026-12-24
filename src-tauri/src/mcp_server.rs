use crate::mcp_bridge::{config_dir, socket_path};
use crate::mcp_error::{ToolError, BAD_CURSOR, DISABLED, OUTSIDE, TIMEOUT};
use crate::mcp_list::{decode_cursor, list_files_from_registry, PAGE};
use crate::mcp_paths::{check, Access, Roots};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs;
use std::io::{BufRead, BufReader, Write};
// The server listens on a Unix socket; on other platforms MCP stays unavailable.
#[cfg(unix)]
use std::os::unix::fs::PermissionsExt;
#[cfg(unix)]
use std::os::unix::io::AsRawFd;
#[cfg(unix)]
use std::os::unix::net::{SocketAddr, UnixListener, UnixStream};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{self, Sender};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{Emitter, Manager, State};

static REQUEST_ID: AtomicU64 = AtomicU64::new(1);

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TabReport {
    pub path: String,
    pub dirty: bool,
    pub active: bool,
}

#[derive(Clone, Debug, Default)]
pub struct WindowReport {
    pub folder: Option<PathBuf>,
    pub open_tabs: Vec<TabReport>,
}

#[derive(Default)]
pub struct McpCore {
    pub enabled: bool,
    pub windows: HashMap<String, WindowReport>,
    pub pending: HashMap<String, Sender<Result<Value, ToolError>>>,
    pub connected: u32,
}

impl McpCore {
    #[cfg(test)]
    fn dispatch_disabled(&self, _tool: &str, _args: Value) -> WireResponse {
        WireResponse::error(0, &ToolError::from_message(DISABLED))
    }
}

#[derive(Default)]
pub struct McpState {
    core: Mutex<McpCore>,
    listener_stop: Mutex<Option<(Arc<AtomicBool>, thread::JoinHandle<()>)>>,
}

#[derive(Clone, Debug, Deserialize)]
struct SocketRequest {
    id: u64,
    client: String,
    tool: String,
    args: Value,
}

#[derive(Clone, Debug, Serialize)]
struct WireResponse {
    id: u64,
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    result: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    code: Option<String>,
}

impl WireResponse {
    fn success(id: u64, result: Value) -> Self { Self { id, ok: true, result: Some(result), error: None, code: None } }
    fn error(id: u64, error: &ToolError) -> Self {
        Self { id, ok: false, result: None, error: Some(error.message.clone()), code: Some(error.code.clone()) }
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RootInfo {
    pub folder: String,
    pub window: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpStatus {
    pub enabled: bool,
    pub connected: u32,
    pub roots: Vec<RootInfo>,
}

pub fn accept_peer(peer_uid: u32, my_uid: u32) -> bool { peer_uid == my_uid }

/// Accept failures that pass on their own: an interrupted call, a client that
/// hung up first, or a full file or memory table. The listener waits and goes on.
#[cfg(unix)]
fn accept_error_is_transient(error: &std::io::Error) -> bool {
    use std::io::ErrorKind;
    if matches!(error.kind(), ErrorKind::Interrupted | ErrorKind::ConnectionAborted | ErrorKind::ConnectionReset) { return true; }
    // EMFILE, ENFILE, ENOMEM, ENOBUFS (55 on macOS, 105 on Linux).
    #[cfg(target_os = "macos")]
    const ENOBUFS: i32 = 55;
    #[cfg(not(target_os = "macos"))]
    const ENOBUFS: i32 = 105;
    matches!(error.raw_os_error(), Some(24) | Some(23) | Some(12)) || error.raw_os_error() == Some(ENOBUFS)
}

#[cfg(unix)]
fn accept_blocking(listener: &UnixListener) -> std::io::Result<(UnixStream, SocketAddr)> {
    let (stream, address) = listener.accept()?;
    stream.set_nonblocking(false)?;
    Ok((stream, address))
}

#[cfg(target_os = "macos")]
extern "C" {
    fn getpeereid(socket: i32, effective_uid: *mut u32, effective_gid: *mut u32) -> i32;
}

#[cfg(unix)]
fn peer_uid(stream: &UnixStream) -> Option<u32> {
    #[cfg(target_os = "macos")]
    unsafe {
        let mut uid = 0u32;
        let mut gid = 0u32;
        if getpeereid(stream.as_raw_fd(), &mut uid, &mut gid) == 0 { Some(uid) } else { None }
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = stream.as_raw_fd();
        Some(current_uid())
    }
}

#[cfg(unix)]
fn current_uid() -> u32 {
    extern "C" { fn getuid() -> u32; }
    unsafe { getuid() }
}

fn canonical(path: &Path) -> Option<PathBuf> { path.canonicalize().ok() }

fn canonical_even_if_missing(path: &Path) -> Option<PathBuf> {
    if let Ok(path) = path.canonicalize() { return Some(path); }
    let mut ancestor = path;
    let mut remaining = Vec::new();
    while !ancestor.exists() {
        remaining.push(ancestor.file_name()?.to_os_string());
        ancestor = ancestor.parent()?;
    }
    let mut result = ancestor.canonicalize().ok()?;
    for component in remaining.into_iter().rev() { result.push(component); }
    Some(result)
}

pub fn owner(path: &Path, windows: &[(String, WindowReport)], focused: Option<&str>) -> Option<String> {
    let path = canonical_even_if_missing(path)?;
    let mut candidates: Vec<(String, bool, usize)> = windows.iter().filter_map(|(label, report)| {
        let open = report.open_tabs.iter().any(|tab| canonical(Path::new(&tab.path)).as_ref() == Some(&path));
        let depth = report.folder.as_ref().and_then(|folder| canonical(folder)).filter(|root| path.starts_with(root)).map(|root| root.components().count());
        let depth = depth.or_else(|| open.then_some(0))?;
        Some((label.clone(), open, depth))
    }).collect();
    if candidates.is_empty() { return None; }
    let focused = focused.unwrap_or("");
    candidates.sort_by(|a, b| {
        b.1.cmp(&a.1)
            .then_with(|| b.2.cmp(&a.2))
            .then_with(|| (b.0.as_str() == focused).cmp(&(a.0.as_str() == focused)))
    });
    candidates.first().map(|candidate| candidate.0.clone())
}

/// The window a note request goes to, and the path its tab is open by. `holder` is the native
/// ownership record: window reports lag behind it while a tab moves, and a request sent to the
/// old window would change the file under the new one's editor.
fn route(path: &Path, windows: &[(String, WindowReport)], focused: Option<&str>, holder: Option<(String, String)>) -> Option<(String, Option<String>)> {
    let Some((label, tab_path)) = holder else {
        let label = owner(path, windows, focused)?;
        let tab_path = windows.iter().find(|(window, _)| *window == label).and_then(|(_, report)| reported_tab_path(path, report));
        return Some((label, tab_path));
    };
    let in_open_folder = windows.iter().any(|(_, report)| report.folder.as_ref().and_then(|folder| canonical(folder)).is_some_and(|root| path.starts_with(root)));
    let loose_in_simple = windows.iter().any(|(window, report)| *window == label && report.folder.is_none());
    (in_open_folder || loose_in_simple).then_some((label, Some(tab_path)))
}

/// What a tool that names a note does to it; `None` for tools that name none.
fn note_access(tool: &str) -> Option<Access> {
    match tool {
        "read_note" | "read_properties" | "get_backlinks" => Some(Access::Read),
        "update_note" | "update_properties" => Some(Access::Write),
        "create_note" => Some(Access::Create),
        _ => None,
    }
}

/// The window to ask for links to a note, and the note's path inside that window's folder. The
/// widest folder holds the most notes that may link to it, whichever window has the note open.
fn backlink_window(path: &Path, windows: &[(String, WindowReport)]) -> Option<(String, String)> {
    windows.iter().filter_map(|(label, report)| {
        let root = report.folder.as_ref().and_then(|folder| canonical(folder))?;
        let relative = path.strip_prefix(&root).ok()?.to_str()?.to_string();
        Some((root.components().count(), label.clone(), relative))
    }).min_by_key(|(depth, _, _)| *depth).map(|(_, label, relative)| (label, relative))
}

fn reported_tab_path(path: &Path, report: &WindowReport) -> Option<String> {
    let canonical_path = canonical_even_if_missing(path)?;
    report.open_tabs.iter().find_map(|tab| {
        (canonical(Path::new(&tab.path)).as_ref() == Some(&canonical_path)).then(|| tab.path.clone())
    })
}

fn empty_selection() -> Value { json!({"path":null,"selections":[],"revision":null}) }

fn activity_text(tool: &str, args: &Value, result: &Value) -> String {
    let path = args.get("path").and_then(Value::as_str).and_then(|path| Path::new(path).file_name()).and_then(|name| name.to_str()).unwrap_or("");
    match tool {
        "read_note" => format!("Read {path}"),
        "update_note" if result.get("snapshot").and_then(Value::as_bool) == Some(true) => format!("Updated {path} · snapshot saved"),
        "update_note" => format!("Updated {path}"),
        "create_note" => format!("Created {path}"),
        "update_properties" if result.get("snapshot").and_then(Value::as_bool) == Some(true) => format!("Updated properties of {path} · snapshot saved"),
        "update_properties" => format!("Updated properties of {path}"),
        "read_properties" => format!("Read properties of {path}"),
        "get_backlinks" => format!("Listed links to {path}"),
        "search" => "Searched · results returned".to_string(),
        "get_selection" => "Read current selection".to_string(),
        _ => "Listed files".to_string(),
    }
}

fn windows_snapshot(state: &McpState) -> Vec<(String, WindowReport)> {
    let core = state.core.lock().expect("MCP state poisoned");
    let mut windows: Vec<_> = core.windows.iter().map(|(label, report)| (label.clone(), report.clone())).collect();
    windows.sort_by(|a, b| a.0.cmp(&b.0));
    windows
}

fn checked_folder(path: &str, windows: &[(String, WindowReport)]) -> Result<PathBuf, String> {
    if !Path::new(path).is_absolute() { return Err(OUTSIDE.to_string()); }
    let candidate = canonical(Path::new(path)).ok_or_else(|| OUTSIDE.to_string())?;
    if windows.iter().any(|(_, report)| report.folder.as_ref().and_then(|root| canonical(root)).is_some_and(|root| candidate.starts_with(root))) {
        let relative_hidden = windows.iter().filter_map(|(_, report)| report.folder.as_ref().and_then(|root| canonical(root)))
            .filter_map(|root| candidate.strip_prefix(&root).ok().map(|relative| (root, relative.to_path_buf())))
            .any(|(_, relative)| relative.components().any(|part| part.as_os_str().to_str().is_some_and(crate::files::should_skip)));
        let config = canonical_even_if_missing(&config_dir());
        if !relative_hidden && !config.is_some_and(|config| candidate.starts_with(config)) { return Ok(candidate); }
    }
    Err(OUTSIDE.to_string())
}

fn checked_note_path(path: &str, roots: &Roots, access: Access) -> Result<PathBuf, String> {
    check(path, roots, access)
}

fn current_status(state: &McpState) -> McpStatus {
    let core = state.core.lock().expect("MCP state poisoned");
    let mut roots: Vec<_> = core.windows.iter().filter_map(|(window, report)| report.folder.as_ref().map(|folder| RootInfo { folder: folder.to_string_lossy().into_owned(), window: window.clone() })).collect();
    roots.sort_by(|a, b| a.window.cmp(&b.window));
    McpStatus { enabled: core.enabled, connected: core.connected, roots }
}

fn emit_status(app: &tauri::AppHandle, state: &McpState) {
    let _ = app.emit("bugtext://mcp-status", current_status(state));
}

#[tauri::command]
pub fn mcp_status(state: State<'_, McpState>) -> McpStatus { current_status(&state) }

/// A tab opened beside a project does not add its path to project automation scope.
fn scoped_window_report(folder: Option<PathBuf>, mut open_tabs: Vec<TabReport>) -> WindowReport {
    if let Some(folder) = &folder {
        let root = canonical(folder);
        open_tabs.retain(|tab| root.as_ref().is_some_and(|root|
            canonical(Path::new(&tab.path)).is_some_and(|path| path.starts_with(root))));
    }
    WindowReport { folder, open_tabs }
}

fn scoped_selection(result: Value, folder: Option<&Path>) -> Value {
    let Some(folder) = folder else { return result };
    let Some(path) = result.get("path").and_then(Value::as_str) else { return result };
    if canonical(folder).is_some_and(|root| canonical(Path::new(path)).is_some_and(|file| file.starts_with(root))) {
        result
    } else {
        empty_selection()
    }
}

#[tauri::command]
pub fn mcp_report_window(window: tauri::WebviewWindow, folder: Option<String>, open_tabs: Vec<TabReport>, state: State<'_, McpState>) {
    let report = scoped_window_report(folder.map(PathBuf::from), open_tabs);
    state.core.lock().expect("MCP state poisoned").windows.insert(window.label().to_string(), report);
}

/// The window whose open folder satisfies `matches`, from what each window last reported.
pub fn window_with_folder(state: &McpState, matches: impl Fn(&std::path::Path) -> bool) -> Option<String> {
    let core = state.core.lock().ok()?;
    core.windows
        .iter()
        .find(|(_, report)| report.folder.as_deref().is_some_and(&matches))
        .map(|(label, _)| label.clone())
}

/// The folder a window last reported, if any.
pub fn window_folder(state: &McpState, label: &str) -> Option<std::path::PathBuf> {
    state.core.lock().ok()?.windows.get(label)?.folder.clone()
}

pub fn drop_window(state: &McpState, label: &str) {
    state.core.lock().expect("MCP state poisoned").windows.remove(label);
}

#[tauri::command]
pub fn mcp_reply(request_id: String, ok: bool, result: Option<Value>, error: Option<String>, code: Option<String>, state: State<'_, McpState>) {
    if let Some(reply) = state.core.lock().expect("MCP state poisoned").pending.remove(&request_id) {
        let _ = reply.send(if ok {
            Ok(result.unwrap_or(Value::Null))
        } else {
            Err(ToolError::from_reply(code.as_deref(), error.as_deref().unwrap_or("MCP request failed.")))
        });
    }
}

#[tauri::command]
pub fn mcp_set_enabled(app: tauri::AppHandle, state: State<'_, McpState>, enabled: bool) -> Result<(), String> {
    let current = state.core.lock().expect("MCP state poisoned").enabled;
    if current == enabled {
        if !enabled {
            if let Ok(path) = socket_path(&config_dir()) { let _ = fs::remove_file(path); }
        }
        return Ok(());
    }
    if !enabled {
        state.core.lock().expect("MCP state poisoned").enabled = false;
        if let Some((stop, handle)) = state.listener_stop.lock().expect("MCP listener poisoned").take() {
            stop.store(true, Ordering::SeqCst);
            let _ = handle.join();
        }
        if let Ok(path) = socket_path(&config_dir()) { let _ = fs::remove_file(path); }
        emit_status(&app, &state);
        return Ok(());
    }
    start_listener(app, &state)
}

#[cfg(not(unix))]
fn start_listener(_app: tauri::AppHandle, _state: &McpState) -> Result<(), String> {
    Err("The MCP server is only available on macOS and Linux.".to_string())
}

#[cfg(unix)]
fn start_listener(app: tauri::AppHandle, state: &McpState) -> Result<(), String> {
    let path = socket_path(&config_dir())?;
    if let Some(parent) = path.parent() { fs::create_dir_all(parent).map_err(|error| error.to_string())?; }
    let _ = fs::remove_file(&path);
    let listener = UnixListener::bind(&path).map_err(|error| error.to_string())?;
    if let Err(error) = fs::set_permissions(&path, fs::Permissions::from_mode(0o600)) {
        drop(listener);
        let _ = fs::remove_file(&path);
        return Err(error.to_string());
    }
    listener.set_nonblocking(true).map_err(|error| error.to_string())?;
    let stop = Arc::new(AtomicBool::new(false));
    state.core.lock().expect("MCP state poisoned").enabled = true;
    emit_status(&app, state);
    let listener_stop = stop.clone();
    let handle = thread::spawn(move || loop {
        if listener_stop.load(Ordering::SeqCst) { break; }
        match accept_blocking(&listener) {
            Ok((stream, _)) => {
                let Some(uid) = peer_uid(&stream) else { continue };
                if !accept_peer(uid, current_uid()) { continue; }
                let app = app.clone();
                thread::spawn(move || serve_connection(app, stream));
            }
            Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => thread::sleep(Duration::from_millis(20)),
            Err(error) if accept_error_is_transient(&error) => thread::sleep(Duration::from_millis(200)),
            Err(_) => {
                // The listener is gone: say MCP is off instead of showing it on with
                // nothing listening, so turning it on again starts a new listener.
                // A stop already requested means Settings is turning it off itself.
                if !listener_stop.load(Ordering::SeqCst) {
                    let state = app.state::<McpState>();
                    state.core.lock().expect("MCP state poisoned").enabled = false;
                    if let Ok(path) = socket_path(&config_dir()) { let _ = fs::remove_file(path); }
                    emit_status(&app, &state);
                }
                break;
            }
        }
    });
    *state.listener_stop.lock().expect("MCP listener poisoned") = Some((stop, handle));
    Ok(())
}

/// Counts one open connection while alive. Dropped on every exit, a panic in a
/// request included, so the count of connected clients cannot drift upward.
struct Connected<'a>(&'a Mutex<McpCore>);
impl<'a> Connected<'a> {
    fn open(core: &'a Mutex<McpCore>) -> Self {
        core.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).connected += 1;
        Connected(core)
    }
}
impl Drop for Connected<'_> {
    fn drop(&mut self) {
        let mut core = self.0.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        core.connected = core.connected.saturating_sub(1);
    }
}

#[cfg(unix)]
fn serve_connection(app: tauri::AppHandle, stream: UnixStream) {
    let state = app.state::<McpState>();
    let connected = Connected::open(&state.core);
    emit_status(&app, &state);
    let mut reader = BufReader::new(stream);
    let mut line = String::new();
    while reader.read_line(&mut line).unwrap_or(0) > 0 {
        let response = match serde_json::from_str::<SocketRequest>(&line) {
            Ok(request) => dispatch(&app, &state, request),
            Err(_) => WireResponse::error(0, &ToolError::new("invalid_args", "Invalid MCP socket request.")),
        };
        let stream = reader.get_mut();
        if writeln!(stream, "{}", serde_json::to_string(&response).unwrap_or_else(|_| "{}".to_string())).is_err() { break; }
        line.clear();
    }
    drop(connected);
    emit_status(&app, &state);
}

fn dispatch(app: &tauri::AppHandle, state: &McpState, request: SocketRequest) -> WireResponse {
    let id = request.id;
    let activity_args = request.args.clone();
    let enabled = state.core.lock().expect("MCP state poisoned").enabled;
    if !enabled { return WireResponse::error(id, &ToolError::from_message(DISABLED)); }
    let windows = windows_snapshot(state);
    let focused = crate::native_windows::focused_window(app).map(|window| window.label().to_string());
    let result = match request.tool.as_str() {
        "list_files" => dispatch_list(&windows, &request.args),
        "get_selection" => match focused.as_deref() {
            Some(label) => {
                let folder = windows.iter().find(|(owner, _)| owner == label).and_then(|(_, report)| report.folder.as_deref());
                forward(app, state, label, &request.client, &request.tool, request.args.clone())
                    .map(|result| scoped_selection(result, folder))
            }
            None => Ok(empty_selection()),
        },
        "search" => dispatch_search(app, state, &windows, &request),
        tool => {
            let Some(access) = note_access(tool) else { return WireResponse::error(id, &ToolError::new("invalid_args", "Unknown tool.")); };
            let Some(path) = request.args.get("path").and_then(Value::as_str) else { return WireResponse::error(id, &ToolError::new("invalid_args", "A path is required.")); };
            if !Path::new(path).is_absolute() { return WireResponse::error(id, &ToolError::from_message(OUTSIDE)); }
            let roots = Roots {
                folders: windows.iter().filter_map(|(_, report)| report.folder.clone()).collect(),
                open_files: windows.iter().flat_map(|(_, report)| report.open_tabs.iter().map(|tab| PathBuf::from(&tab.path))).collect(),
                config_dir: config_dir(),
            };
            let cleared = checked_note_path(path, &roots, access).and_then(|canonical| {
                // Refused here, before the window changes an open tab it could not save.
                if access == Access::Write { crate::path_grants::authorize_agent(tool, &canonical.to_string_lossy())?; }
                Ok(canonical)
            });
            cleared.map_err(ToolError::from).and_then(|canonical| {
                if tool == "get_backlinks" {
                    let (label, relative) = backlink_window(&canonical, &windows)
                        .ok_or_else(|| ToolError::new("outside_folder", "Links are known only for notes in a folder open in BugText."))?;
                    let mut args = request.args.clone();
                    args["path"] = Value::String(canonical.to_string_lossy().into_owned());
                    args["relative"] = Value::String(relative);
                    return forward(app, state, &label, &request.client, tool, args);
                }
                let holder = crate::window_router::document_holder(app, &canonical);
                let (owner, tab_path) = route(&canonical, &windows, focused.as_deref(), holder).ok_or_else(|| ToolError::from_message(OUTSIDE))?;
                let mut args = request.args.clone();
                args["path"] = Value::String(canonical.to_string_lossy().into_owned());
                if let Some(tab_path) = tab_path { args["tabPath"] = Value::String(tab_path); }
                forward(app, state, &owner, &request.client, &request.tool, args)
            })
        }
    };
    match result {
        Ok(value) => {
            emit_activity(app, &request.client, &request.tool, &activity_args, &value);
            WireResponse::success(id, value)
        }
        Err(error) => WireResponse::error(id, &error),
    }
}

/// `cursor` (from a previous page) wins over `folder`; both go through the same folder check.
fn dispatch_list(windows: &[(String, WindowReport)], args: &Value) -> Result<Value, ToolError> {
    let (folder, offset) = match args.get("cursor").and_then(Value::as_str) {
        Some(cursor) => {
            let (root, offset) = decode_cursor(cursor).ok_or_else(|| ToolError::from_message(BAD_CURSOR))?;
            (Some(root), offset)
        }
        None => (args.get("folder").and_then(Value::as_str).map(str::to_string), 0),
    };
    let folder = folder.map(|folder| checked_folder(&folder, windows)).transpose().map_err(ToolError::from)?;
    let folder = folder.map(|folder| folder.to_string_lossy().into_owned());
    Ok(Value::Array(list_files_from_registry(windows, folder.as_deref(), offset, PAGE)))
}

fn dispatch_search(app: &tauri::AppHandle, state: &McpState, windows: &[(String, WindowReport)], request: &SocketRequest) -> Result<Value, ToolError> {
    let requested_folder = request.args.get("folder").and_then(Value::as_str).map(|path| checked_folder(path, windows)).transpose().map_err(ToolError::from)?;
    let mut hits = Vec::new();
    for (label, report) in windows {
        let Some(root) = report.folder.as_ref().and_then(|folder| canonical(folder)) else { continue };
        if requested_folder.as_ref().is_some_and(|folder| !folder.starts_with(&root)) { continue; }
        let mut args = request.args.clone();
        if let Some(folder) = requested_folder.as_ref() { args["folder"] = Value::String(folder.to_string_lossy().into_owned()); }
        if let Value::Array(mut values) = forward(app, state, label, &request.client, "search", args)? { hits.append(&mut values) }
    }
    hits.sort_by(|a, b| b.get("score").and_then(Value::as_f64).unwrap_or(0.0).total_cmp(&a.get("score").and_then(Value::as_f64).unwrap_or(0.0)));
    let limit = request.args.get("limit").and_then(Value::as_u64).unwrap_or(8).clamp(1, 20) as usize;
    hits.truncate(limit);
    Ok(Value::Array(hits))
}

fn forward(app: &tauri::AppHandle, state: &McpState, label: &str, client: &str, tool: &str, args: Value) -> Result<Value, ToolError> {
    let Some(window) = app.get_webview_window(label) else { return Err(ToolError::from_message(OUTSIDE)); };
    let request_id = REQUEST_ID.fetch_add(1, Ordering::Relaxed).to_string();
    let (sender, receiver) = mpsc::channel();
    state.core.lock().expect("MCP state poisoned").pending.insert(request_id.clone(), sender);
    let payload = json!({"requestId":request_id,"client":client,"tool":tool,"args":args});
    if let Err(error) = window.emit_to(label, "bugtext://mcp-request", payload) {
        state.core.lock().expect("MCP state poisoned").pending.remove(&request_id);
        return Err(ToolError::new("failed", &error.to_string()));
    }
    match receiver.recv_timeout(Duration::from_secs(10)) {
        Ok(result) => result,
        Err(_) => { state.core.lock().expect("MCP state poisoned").pending.remove(&request_id); Err(ToolError::from_message(TIMEOUT)) }
    }
}

fn emit_activity(app: &tauri::AppHandle, client: &str, tool: &str, args: &Value, result: &Value) {
    let text = activity_text(tool, args, result);
    let time = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64;
    let _ = app.emit("bugtext://mcp-activity", json!({"time":time,"client":client,"text":text}));
}

#[cfg(all(test, unix))]
mod tests {
    use super::{backlink_window, note_access, accept_blocking, accept_error_is_transient, accept_peer, Connected, activity_text, checked_note_path, empty_selection, owner, reported_tab_path, route, scoped_selection, scoped_window_report, Access, McpCore, Roots, TabReport, WindowReport};
    use serde_json::json;
    use std::fs;
    use std::path::PathBuf;

    #[test]
    fn a_panicking_connection_still_leaves_the_count() {
        let core = std::sync::Mutex::new(McpCore::default());
        let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let _connected = Connected::open(&core);
            assert_eq!(core.lock().unwrap().connected, 1);
            panic!("request handler failed");
        }));
        assert!(result.is_err());
        assert_eq!(core.lock().unwrap().connected, 0);
    }
    use std::io::{BufRead, BufReader, Read, Write};
    use std::os::unix::net::{UnixListener, UnixStream};
    use std::thread;
    use std::time::Duration;

    struct TempDir(PathBuf);
    impl TempDir {
        fn new(name: &str) -> Self {
            let path = std::env::temp_dir().join(format!("bugtext-mcp-server-{name}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&path);
            fs::create_dir_all(&path).unwrap();
            Self(path)
        }
    }
    impl Drop for TempDir { fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); } }

    fn report(folder: Option<PathBuf>, open_tabs: Vec<TabReport>) -> WindowReport { WindowReport { folder, open_tabs } }

    #[test]
    fn external_workspace_tabs_do_not_extend_automation_scope() {
        let dir = TempDir::new("workspace-external");
        let root = dir.0.join("workspace");
        fs::create_dir_all(&root).unwrap();
        let local = root.join("in.md");
        let external = dir.0.join("outside.md");
        fs::write(&local, "local").unwrap();
        fs::write(&external, "external").unwrap();
        let tabs = [&local, &external].map(|path| TabReport {
            path: path.to_string_lossy().into_owned(), dirty: false, active: true,
        }).to_vec();
        let report = scoped_window_report(Some(root.clone()), tabs.clone());
        assert_eq!(report.open_tabs.len(), 1);
        assert_eq!(scoped_window_report(None, tabs).open_tabs.len(), 2);
        let outside = json!({"path":external,"selections":["example"]});
        assert_eq!(scoped_selection(outside.clone(), Some(&root)), empty_selection());
        assert_eq!(scoped_selection(outside.clone(), None), outside);
    }

    #[test]
    fn requests_follow_a_moved_tab_before_the_windows_report_it() {
        let dir = TempDir::new("route-moved");
        let root = dir.0.join("root");
        fs::create_dir_all(&root).unwrap();
        let (inside, loose) = (root.join("in.md"), dir.0.join("loose.md"));
        fs::write(&inside, "in").unwrap();
        fs::write(&loose, "loose").unwrap();
        // Requests carry resolved paths; the temporary folder is behind a symlink on macOS.
        let (inside, loose) = (inside.canonicalize().unwrap(), loose.canonicalize().unwrap());
        let tab = |path: &std::path::Path| TabReport { path: path.to_string_lossy().into(), dirty: false, active: true };
        let holder = |label: &str, path: &std::path::Path| Some((label.to_string(), path.to_string_lossy().into_owned()));

        // The project note moved to Simple; the project still reports it.
        let windows = vec![("project".into(), report(Some(root.clone()), vec![tab(&inside)])), ("simple".into(), report(None, vec![]))];
        assert_eq!(route(&inside, &windows, Some("project"), holder("simple", &inside)), Some(("simple".into(), Some(inside.to_string_lossy().into_owned()))));
        // Neither window reports it: still the holder, never the folder's window.
        let silent = vec![("project".into(), report(Some(root.clone()), vec![])), ("simple".into(), report(None, vec![]))];
        assert_eq!(route(&inside, &silent, Some("project"), holder("simple", &inside)).unwrap().0, "simple");

        // A loose note moved into the project left the automation scope, whatever Simple still reports.
        let windows = vec![("project".into(), report(Some(root), vec![])), ("simple".into(), report(None, vec![tab(&loose)]))];
        assert_eq!(route(&loose, &windows, None, holder("project", &loose)), None);
        assert_eq!(route(&loose, &windows, None, holder("simple", &loose)).unwrap().0, "simple");
        // Not open anywhere: the folder's window, without a tab path.
        assert_eq!(route(&inside, &windows, None, None), Some(("project".into(), None)));
    }

    #[test]
    fn owner_prefers_open_tab() {
        let dir = TempDir::new("owner-tab");
        let root = dir.0.join("root");
        let deep = root.join("deep");
        fs::create_dir_all(&deep).unwrap();
        let path = deep.join("a.md");
        fs::write(&path, "note").unwrap();
        let windows = vec![
            ("wide".into(), report(Some(root), vec![])),
            ("tab".into(), report(Some(deep), vec![TabReport { path: path.to_string_lossy().into(), dirty: true, active: true }])),
        ];
        assert_eq!(owner(&path, &windows, Some("wide")).as_deref(), Some("tab"));
    }

    #[test]
    fn owner_prefers_deepest_root() {
        let dir = TempDir::new("owner-deep");
        let root = dir.0.join("root");
        let deep = root.join("deep");
        fs::create_dir_all(&deep).unwrap();
        let path = deep.join("a.md");
        fs::write(&path, "note").unwrap();
        let windows = vec![("wide".into(), report(Some(root), vec![])), ("deep".into(), report(Some(deep), vec![]))];
        assert_eq!(owner(&path, &windows, None).as_deref(), Some("deep"));
    }

    #[test]
    fn owner_falls_back_to_focused() {
        let dir = TempDir::new("owner-focus");
        fs::create_dir_all(&dir.0).unwrap();
        let path = dir.0.join("a.md");
        fs::write(&path, "note").unwrap();
        let windows = vec![("one".into(), report(Some(dir.0.clone()), vec![])), ("two".into(), report(Some(dir.0.clone()), vec![]))];
        assert_eq!(owner(&path, &windows, Some("two")).as_deref(), Some("two"));
    }

    #[test]
    fn owner_none_outside_all() {
        let dir = TempDir::new("owner-outside");
        let root = dir.0.join("root");
        fs::create_dir_all(&root).unwrap();
        let path = dir.0.join("other.md");
        let windows = vec![("one".into(), report(Some(root), vec![]))];
        assert_eq!(owner(&path, &windows, Some("one")), None);
    }

    #[cfg(unix)]
    #[test]
    fn owner_matches_noncanonical_tab_path() {
        let dir = TempDir::new("owner-canonical");
        let root = dir.0.join("x");
        fs::create_dir_all(&root).unwrap();
        let path = root.join("a.md");
        fs::write(&path, "note").unwrap();
        let noncanonical = path.to_string_lossy().replace("/private", "");
        let windows = vec![("tab".into(), report(Some(root), vec![TabReport { path: noncanonical, dirty: false, active: true }]))];
        assert_eq!(owner(&path, &windows, None).as_deref(), Some("tab"));
    }

    #[cfg(unix)]
    #[test]
    fn owner_reports_the_open_tab_path_for_a_symlinked_root() {
        let dir = TempDir::new("owner-symlink-tab");
        let real = dir.0.join("real");
        let alias = dir.0.join("notes");
        fs::create_dir_all(&real).unwrap();
        std::os::unix::fs::symlink(&real, &alias).unwrap();
        let reported = alias.join("a.md");
        let canonical = real.join("a.md");
        fs::write(&canonical, "note").unwrap();
        let windows = vec![("tab".into(), report(Some(alias.clone()), vec![TabReport {
            path: reported.to_string_lossy().into(), dirty: false, active: true,
        }]))];
        assert_eq!(owner(&canonical, &windows, None).as_deref(), Some("tab"));
        assert_eq!(reported_tab_path(&canonical, &windows[0].1).as_deref(), Some(reported.to_string_lossy().as_ref()));
    }

    #[test]
    fn checked_note_path_allows_hidden_ancestor_but_refuses_hidden_child() {
        let dir = TempDir::new("hidden-root");
        let root = dir.0.join(".parent").join("vault");
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("visible.md"), "ok").unwrap();
        fs::create_dir_all(root.join(".hidden")).unwrap();
        fs::write(root.join(".hidden/x.md"), "no").unwrap();
        let roots = Roots { folders: vec![root.clone()], open_files: vec![], config_dir: dir.0.join("config") };
        assert_eq!(checked_note_path(root.join("visible.md").to_str().unwrap(), &roots, Access::Read).unwrap(), root.join("visible.md").canonicalize().unwrap());
        assert_eq!(checked_note_path(root.join(".hidden/x.md").to_str().unwrap(), &roots, Access::Read).unwrap_err(), "That path is outside the folders open in BugText.");
    }

    #[test]
    fn activity_reports_snapshot_only_when_one_was_created() {
        let args = json!({"path":"/notes/a.md"});
        assert_eq!(activity_text("update_note", &args, &json!({"snapshot":true})), "Updated a.md · snapshot saved");
        assert_eq!(activity_text("update_note", &args, &json!({"snapshot":false})), "Updated a.md");
        assert_eq!(activity_text("update_properties", &args, &json!({"snapshot":true})), "Updated properties of a.md · snapshot saved");
        assert_eq!(activity_text("read_properties", &args, &json!({})), "Read properties of a.md");
        assert_eq!(activity_text("get_backlinks", &args, &json!({})), "Listed links to a.md");
    }

    #[test]
    fn every_note_tool_declares_its_access() {
        for tool in ["read_note", "read_properties", "get_backlinks"] { assert_eq!(note_access(tool), Some(Access::Read), "{tool}"); }
        for tool in ["update_note", "update_properties"] { assert_eq!(note_access(tool), Some(Access::Write), "{tool}"); }
        assert_eq!(note_access("create_note"), Some(Access::Create));
        for tool in ["search", "anything_new"] { assert_eq!(note_access(tool), None, "{tool}"); }
    }

    #[test]
    fn backlinks_come_from_the_widest_open_folder() {
        let dir = TempDir::new("backlinks-root");
        let root = dir.0.join("root");
        let deep = root.join("deep");
        fs::create_dir_all(&deep).unwrap();
        let path = deep.join("a.md");
        fs::write(&path, "note").unwrap();
        let path = path.canonicalize().unwrap();
        let windows = vec![("deep".into(), report(Some(deep), vec![])), ("wide".into(), report(Some(root), vec![])), ("simple".into(), report(None, vec![]))];
        assert_eq!(backlink_window(&path, &windows), Some(("wide".into(), "deep/a.md".into())));
        assert_eq!(backlink_window(&path, &windows[2..]), None);
    }

    #[test]
    fn empty_selection_has_null_path_and_revision() {
        assert_eq!(empty_selection(), json!({"path":null,"selections":[],"revision":null}));
    }

    #[test]
    fn peer_uid_mismatch_dropped() {
        assert!(accept_peer(501, 501));
        assert!(!accept_peer(502, 501));
    }

    #[cfg(unix)]
    #[test]
    fn accept_errors_that_pass_keep_the_listener() {
        use std::io::{Error, ErrorKind};
        assert!(accept_error_is_transient(&Error::from(ErrorKind::Interrupted)));
        assert!(accept_error_is_transient(&Error::from(ErrorKind::ConnectionAborted)));
        assert!(accept_error_is_transient(&Error::from_raw_os_error(24)));
        assert!(!accept_error_is_transient(&Error::from_raw_os_error(9)));
        assert!(!accept_error_is_transient(&Error::from(ErrorKind::InvalidInput)));
    }

    #[test]
    fn disabled_answers_turned_off() {
        let core = McpCore::default();
        let response = core.dispatch_disabled("read_note", json!({}));
        assert_eq!(response.error.as_deref(), Some("MCP is turned off in BugText Settings ▸ AI ▸ MCP server."));
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn accepted_socket_waits_for_request_and_reads_large_reply_completely() {
        let dir = TempDir::new("blocking-accept");
        let socket = dir.0.join("server.sock");
        let listener = UnixListener::bind(&socket).unwrap();
        listener.set_nonblocking(true).unwrap();
        let server = thread::spawn(move || {
            let (mut stream, _) = loop {
                match accept_blocking(&listener) {
                    Ok(pair) => break pair,
                    Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => thread::sleep(Duration::from_millis(2)),
                    Err(error) => panic!("accept failed: {error}"),
                }
            };
            let mut reader = BufReader::new(stream.try_clone().unwrap());
            let mut request = String::new();
            reader.read_line(&mut request).unwrap();
            assert_eq!(request, "delayed request\n");
            let reply = format!("{}\n", "x".repeat(600 * 1024));
            stream.write_all(reply.as_bytes()).unwrap();
            reply
        });

        let mut client = UnixStream::connect(&socket).unwrap();
        thread::sleep(Duration::from_millis(150));
        client.write_all(b"delayed request\n").unwrap();
        client.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
        let mut reply = String::new();
        client.read_to_string(&mut reply).unwrap();
        assert_eq!(reply, server.join().unwrap());
    }
}
