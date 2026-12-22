//! Open requests belong to document windows, including windows still mounting.
use std::collections::{HashMap, VecDeque};

#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Simple,
    Workspace,
}

#[derive(Clone, serde::Serialize)]
pub struct OpenRequest {
    id: u64,
    path: String,
}

#[derive(Default)]
pub struct Router {
    windows: HashMap<String, DocumentWindow>,
    next_request: u64,
    focus_order: u64,
    recovery_presenter: Option<String>,
}

struct DocumentWindow {
    kind: Kind,
    focus_order: u64,
    ready: bool,
    paths: HashMap<String, String>,
    opening: std::collections::HashSet<String>,
    pending: VecDeque<OpenRequest>,
}

impl Router {
    pub fn register(&mut self, label: &str, kind: Kind) {
        self.windows
            .entry(label.into())
            .or_insert_with(|| DocumentWindow {
                kind,
                focus_order: 0,
                ready: false,
                paths: HashMap::new(),
                opening: Default::default(),
                pending: VecDeque::new(),
            });
    }

    pub fn focus(&mut self, label: &str) {
        if let Some(window) = self.windows.get_mut(label) {
            self.focus_order += 1;
            window.focus_order = self.focus_order;
        }
    }

    /// The window's page is starting again: it has no tabs open and takes no opens until it
    /// is ready. Opens it had not acknowledged stay queued, unless they may be what stopped it.
    fn restart(&mut self, label: &str, keep_pending: bool) {
        if let Some(window) = self.windows.get_mut(label) {
            window.ready = false;
            window.paths.clear();
            window.opening.clear();
            if !keep_pending {
                window.pending.clear();
            }
        }
    }

    /// Forgets a window and returns the opens it had not acknowledged yet.
    pub fn remove(&mut self, label: &str) -> Vec<String> {
        self.windows
            .remove(label)
            .map(|window| window.pending.into_iter().map(|request| request.path).collect())
            .unwrap_or_default()
    }

    /// Windows that installed their quit listener. A window that never became
    /// ready holds no edits, and waiting on it would block quitting.
    pub fn ready_labels(&self) -> Vec<String> {
        let mut labels: Vec<_> = self
            .windows
            .iter()
            .filter(|(_, window)| window.ready)
            .map(|(label, _)| label.clone())
            .collect();
        labels.sort();
        labels
    }

    fn elect_recovery_presenter(&mut self) -> Option<&str> {
        if self.recovery_presenter.as_ref().is_some_and(|label| self.windows.contains_key(label)) {
            return None;
        }
        self.recovery_presenter = self.windows.iter()
            .filter(|(_, window)| window.ready)
            .max_by_key(|(label, window)| (window.focus_order, std::cmp::Reverse(label.as_str())))
            .map(|(label, _)| label.clone());
        self.recovery_presenter.as_deref()
    }

    pub fn target(&self, path: &str, active: bool, focused: Option<&str>) -> Option<&str> {
        let best = |matches: &dyn Fn(&DocumentWindow) -> bool| {
            self.windows
                .iter()
                .filter(|(_, window)| matches(window))
                .max_by(|(a, left), (b, right)| {
                    left.focus_order
                        .cmp(&right.focus_order)
                        .then_with(|| b.cmp(a))
                })
                .map(|(label, _)| label.as_str())
        };
        best(&|window| window.paths.contains_key(path))
            .or_else(|| {
                best(&|window| {
                    window.opening.contains(path)
                        || window.pending.iter().any(|request| request.path == path)
                })
            })
            .or_else(|| {
                if active {
                    focused
                        .and_then(|label| {
                            self.windows
                                .get_key_value(label)
                                .map(|(key, _)| key.as_str())
                        })
                        .or_else(|| best(&|_| true))
                } else {
                    best(&|window| window.kind == Kind::Simple)
                }
            })
    }

    /// The window a document is open in, with the path that window opened it by.
    fn holder(&self, key: &str) -> Option<(String, String)> {
        self.windows
            .iter()
            .filter_map(|(label, window)| Some((window.focus_order, label, window.paths.get(key)?)))
            .max_by_key(|(focus_order, label, _)| (*focus_order, std::cmp::Reverse(label.as_str())))
            .map(|(_, label, path)| (label.clone(), path.clone()))
    }

    pub fn enqueue(&mut self, label: &str, path: String) {
        let Some(window) = self.windows.get_mut(label) else {
            return;
        };
        if !window.pending.iter().any(|request| request.path == path) {
            self.next_request += 1;
            window.pending.push_back(OpenRequest {
                id: self.next_request,
                path,
            });
        }
    }

    pub fn ready(&mut self, label: &str) {
        if let Some(window) = self.windows.get_mut(label) {
            window.ready = true;
        }
    }

    pub fn next(&self, label: &str) -> Option<OpenRequest> {
        let window = self.windows.get(label)?;
        if !window.ready {
            return None;
        }
        let mut request = window.pending.front()?.clone();
        if let Some(original) = window.paths.get(&request.path) {
            request.path = original.clone();
        }
        Some(request)
    }

    pub fn ack(&mut self, label: &str, id: u64, opened: bool) {
        let Some(window) = self.windows.get_mut(label) else {
            return;
        };
        if window
            .pending
            .front()
            .is_some_and(|request| request.id == id)
        {
            if let Some(request) = window.pending.pop_front() {
                if opened {
                    window
                        .paths
                        .entry(request.path.clone())
                        .or_insert(request.path);
                }
            }
        }
    }
}

use std::{
    path::{Path, PathBuf},
    sync::Mutex,
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

#[derive(Default)]
pub struct WindowRouting(Mutex<RoutingState>, std::sync::Condvar);

#[derive(Default)]
struct RoutingState {
    router: Router,
    launch: Option<Vec<PathBuf>>,
    claimed: bool,
    deferred: Vec<PathBuf>,
    initial_events_delivered: bool,
    active: bool,
    pages: HashMap<String, Page>,
}

/// The page running in a window. WebKit can stop it; Tauri then loads it again in the same window.
struct Page {
    session: String,
    reloaded_at: Option<Instant>,
}

/// A page that stops again this soon after a reload may be stopped by one of its own documents.
const RELOAD_LOOP: Duration = Duration::from_secs(60);

#[derive(Debug, PartialEq, serde::Serialize)]
pub struct SessionHandoff {
    id: String,
    reloaded: bool,
    repeated: bool,
}

impl RoutingState {
    fn page_started(&mut self, label: &str, session: String) {
        self.pages
            .entry(label.into())
            .and_modify(|page| page.session.clone_from(&session))
            .or_insert(Page { session, reloaded_at: None });
    }

    /// The session of a page that already ran in this window, or None the first time.
    fn page_restarted(&mut self, label: &str, now: Instant) -> Option<SessionHandoff> {
        let page = self.pages.get_mut(label)?;
        let repeated = page
            .reloaded_at
            .is_some_and(|last| now.duration_since(last) < RELOAD_LOOP);
        page.reloaded_at = Some(now);
        let id = page.session.clone();
        self.router.restart(label, !repeated);
        Some(SessionHandoff { id, reloaded: true, repeated })
    }
}

pub fn set_initial_paths(app: &AppHandle, paths: Vec<PathBuf>) {
    // Named on the command line, so chosen; made absolute as the list needs.
    crate::path_grants::chosen(&paths.iter().filter_map(|path| path.canonicalize().ok()).collect::<Vec<_>>());
    app.state::<WindowRouting>()
        .0
        .lock()
        .unwrap()
        .launch
        .get_or_insert_with(Vec::new)
        .extend(paths);
}

pub fn initial_events_delivered(app: &AppHandle) {
    let routing = app.state::<WindowRouting>();
    let mut state = routing.0.lock().unwrap();
    if !state.initial_events_delivered {
        state.initial_events_delivered = true;
        routing.1.notify_all();
    }
}

fn document(label: &str) -> bool {
    label == "main" || label.starts_with("window-")
}

#[derive(Default, serde::Serialize)]
pub struct Launch {
    items: Vec<LaunchItem>,
    errors: Vec<String>,
}

#[derive(serde::Serialize)]
struct LaunchItem {
    path: String,
    folder: bool,
}

#[tauri::command]
pub async fn window_launch(window: WebviewWindow, seal: bool) -> Result<Launch, String> {
    tauri::async_runtime::spawn_blocking(move || collect_launch(&window, seal))
        .await
        .map_err(|error| error.to_string())
}

fn collect_launch(window: &WebviewWindow, seal: bool) -> Launch {
    if window.label() != "main" {
        return Launch::default();
    }
    let routing = window.state::<WindowRouting>();
    let paths = {
        let mut state = routing
            .1
            .wait_while(routing.0.lock().unwrap(), |state| {
                !state.initial_events_delivered
            })
            .unwrap();
        if state.claimed {
            return Launch::default();
        }
        if seal {
            state.claimed = true;
            state.launch.take().unwrap_or_default()
        } else {
            state.launch.clone().unwrap_or_default()
        }
    };
    let mut launch = Launch::default();
    let mut seen = std::collections::HashSet::new();
    for path in paths {
        match canonical(&path.to_string_lossy()) {
            Ok(path) if seen.insert(path.clone()) => {
                let folder = Path::new(&path).is_dir();
                launch.items.push(LaunchItem { path, folder });
            }
            Ok(_) => {}
            Err(error) => launch.errors.push(error),
        }
    }
    launch
}

#[tauri::command]
pub async fn window_start(window: WebviewWindow, kind: Kind, session: String) {
    let label = window.label();
    if !document(label) {
        return;
    }
    let app = window.app_handle();
    let deferred = {
        let routing = app.state::<WindowRouting>();
        let mut state = routing.0.lock().unwrap();
        state.router.register(label, kind);
        state.page_started(label, session);
        if label == "main" {
            std::mem::take(&mut state.deferred)
        } else {
            Vec::new()
        }
    };
    dispatch(app, deferred);
}

#[derive(serde::Serialize)]
pub struct DocumentClaim {
    path: String,
    local: bool,
    owned: bool,
}

#[tauri::command]
pub async fn window_claim_document(
    window: WebviewWindow,
    path: String,
    redirect: bool,
) -> Result<DocumentClaim, String> {
    if !document(window.label()) {
        return Err("Document window required".into());
    }
    let label = window.label();
    let key = canonical(&path)?;
    let app = window.app_handle();
    let state = app.state::<WindowRouting>();
    let owner = {
        let mut state = state.0.lock().unwrap();
        let router = &mut state.router;
        let owner = router
            .windows
            .iter()
            .find(|(_, entry)| {
                entry.paths.contains_key(&key)
                    || entry.opening.contains(&key)
                    || entry.pending.iter().any(|request| request.path == key)
            })
            .map(|(label, _)| label.clone());
        if let Some(other) = owner.filter(|owner| owner != label) {
            if redirect {
                router.enqueue(&other, key.clone());
            }
            Some(other)
        } else if let Some(entry) = router.windows.get_mut(label) {
            if let Some(original) = entry.paths.get(&key) {
                return Ok(DocumentClaim {
                    path: original.clone(),
                    local: true,
                    owned: true,
                });
            }
            if !entry.opening.insert(key) {
                return Ok(DocumentClaim {
                    path,
                    local: false,
                    owned: false,
                });
            }
            None
        } else {
            return Err("Document window is starting".into());
        }
    };
    if redirect {
        if let Some(owner) = &owner {
            let _ = app.emit_to(owner.as_str(), "bugtext://open-queued", ());
        }
    }
    Ok(DocumentClaim {
        path,
        local: owner.is_none(),
        owned: false,
    })
}

#[tauri::command]
pub async fn window_finish_document(window: WebviewWindow, path: String, opened: bool) {
    let key = canonical(&path).unwrap_or_else(|_| path.clone());
    let state = window.state::<WindowRouting>();
    if let Some(entry) = state
        .0
        .lock()
        .unwrap()
        .router
        .windows
        .get_mut(window.label())
    {
        entry.opening.remove(&key);
        if opened {
            entry.paths.insert(key, path);
        }
    };
}

#[tauri::command]
pub fn window_ready(
    window: WebviewWindow,
    state: tauri::State<'_, WindowRouting>,
    kind: Kind,
    active: bool,
) -> bool {
    let label = window.label();
    if !document(label) {
        return false;
    }
    let focused = window.is_focused().unwrap_or(false);
    let mut state = state.0.lock().unwrap();
    state.active = active;
    state.router.register(label, kind);
    state.router.ready(label);
    if focused {
        state.router.focus(label);
    }
    state.router.elect_recovery_presenter() == Some(label)
}

#[tauri::command]
pub fn window_next_open(
    window: WebviewWindow,
    state: tauri::State<'_, WindowRouting>,
) -> Option<OpenRequest> {
    state.0.lock().ok()?.router.next(window.label())
}

#[tauri::command]
pub fn window_ack_open(
    window: WebviewWindow,
    state: tauri::State<'_, WindowRouting>,
    id: u64,
    opened: bool,
) {
    state
        .0
        .lock()
        .unwrap()
        .router
        .ack(window.label(), id, opened);
}

#[tauri::command]
pub fn window_report_paths(
    window: WebviewWindow,
    state: tauri::State<'_, WindowRouting>,
    paths: Vec<String>,
) {
    let paths = paths
        .into_iter()
        .map(|path| (canonical(&path).unwrap_or_else(|_| path.clone()), path))
        .collect();
    if let Some(window) = state
        .0
        .lock()
        .unwrap()
        .router
        .windows
        .get_mut(window.label())
    {
        window.paths = paths;
    }
}

#[tauri::command]
pub fn window_open_preference(
    window: WebviewWindow,
    state: tauri::State<'_, WindowRouting>,
    active: bool,
) {
    if document(window.label()) {
        state.0.lock().unwrap().active = active;
    }
}

pub fn focused(app: &AppHandle, label: &str) {
    app.state::<WindowRouting>()
        .0
        .lock()
        .unwrap()
        .router
        .focus(label);
}

pub fn destroyed(app: &AppHandle, label: &str) {
    let lost = forget(app, label);
    if !lost.is_empty() {
        let errors: Vec<String> = lost
            .into_iter()
            .map(|path| format!("{path}: the window closed before the file opened"))
            .collect();
        if let Some(window) = crate::native_windows::focused_window(app) {
            let _ = app.emit_to(window.label(), "bugtext://open-failed", errors);
        }
    }
}

fn forget(app: &AppHandle, label: &str) -> Vec<String> {
    let routing = app.state::<WindowRouting>();
    let (lost, presenter) = {
        let mut state = routing.0.lock().unwrap();
        let lost = state.router.remove(label);
        state.pages.remove(label);
        (lost, state.router.elect_recovery_presenter().map(str::to_owned))
    };
    if let Some(presenter) = presenter {
        let _ = app.emit_to(presenter.as_str(), "bugtext://present-recovery", ());
    }
    lost
}

pub fn transfer_ownership(app: &AppHandle, source: &str, target: &str, path: &str) -> bool {
    let key = canonical(path).unwrap_or_else(|_| path.to_owned());
    let routing = app.state::<WindowRouting>();
    let mut state = routing.0.lock().unwrap();
    let windows = &mut state.router.windows;
    let Some(destination) = windows.get_mut(target).filter(|window| window.ready) else {
        return false;
    };
    destination.paths.insert(key.clone(), path.to_owned());
    if let Some(original) = windows.get_mut(source) {
        original.paths.remove(&key);
        original.opening.remove(&key);
    }
    true
}

/// Changes hands in one step when a tab moves, unlike the paths each window reports.
pub fn document_holder(app: &AppHandle, canonical_path: &Path) -> Option<(String, String)> {
    let state = app.state::<WindowRouting>();
    let holder = state.0.lock().unwrap().router.holder(canonical_path.to_str()?);
    holder
}

fn canonical(path: &str) -> Result<String, String> {
    Path::new(path)
        .canonicalize()
        .map_err(|e| format!("{path}: {e}"))?
        .into_os_string()
        .into_string()
        .map_err(|_| "Unsupported file name".into())
}

pub fn opened(app: &AppHandle, paths: Vec<PathBuf>) {
    // From Finder or the Dock, not from a window: the only route here that counts as a choice.
    crate::path_grants::chosen(&paths);
    let routing = app.state::<WindowRouting>();
    let main_exists = app.get_webview_window("main").is_some();
    {
        let mut state = routing.0.lock().unwrap();
        if !state.claimed {
            state.launch.get_or_insert_with(Vec::new).extend(paths);
            return;
        }
        if !state.router.windows.contains_key("main")
            && state.router.windows.is_empty()
            && main_exists
        {
            state.deferred.extend(paths);
            return;
        }
    }
    dispatch(app, paths);
}

fn dispatch(app: &AppHandle, paths: Vec<PathBuf>) {
    let routing = app.state::<WindowRouting>();
    let active = routing.0.lock().unwrap().active;
    let focus = crate::native_windows::focused_window(app);
    let mut seen = std::collections::HashSet::new();
    let mut errors = Vec::new();
    for path in paths {
        let path = match canonical(&path.to_string_lossy()) {
            Ok(path) => path,
            Err(error) => {
                errors.push(error);
                continue;
            }
        };
        if !seen.insert(path.clone()) {
            continue;
        }
        if Path::new(&path).is_dir() {
            crate::recent_folders::open_folder_window(app, path);
            continue;
        }
        let (label, create) = {
            let mut state = routing.0.lock().unwrap();
            let router = &mut state.router;
            let (label, create) =
                match router.target(&path, active, focus.as_ref().map(|w| w.label())) {
                    Some(label) => (label.to_owned(), false),
                    None => (crate::native_windows::next_window_label(app), true),
                };
            if create {
                router.register(&label, Kind::Simple);
            }
            router.enqueue(&label, path);
            (label, create)
        };
        if create && crate::native_windows::create(app, Some(&label)).is_err() {
            for path in forget(app, &label) {
                errors.push(format!("{path}: could not create a Simple window"));
            }
            continue;
        }
        let _ = app.emit_to(label.as_str(), "bugtext://open-queued", ());
    }
    if !errors.is_empty() {
        if let Some(window) = focus.or_else(|| crate::native_windows::focused_window(app)) {
            let _ = app.emit_to(window.label(), "bugtext://open-failed", errors);
        }
    }
}

#[tauri::command]
pub async fn route_open_paths(window: WebviewWindow, paths: Vec<PathBuf>) {
    if document(window.label()) {
        dispatch(window.app_handle(), paths);
    }
}

#[tauri::command]
pub async fn route_dropped_folders(window: WebviewWindow, paths: Vec<PathBuf>) -> Vec<PathBuf> {
    if !document(window.label()) {
        return paths;
    }
    let (folders, files): (Vec<_>, Vec<_>) = paths.into_iter().partition(|path| path.is_dir());
    dispatch(window.app_handle(), folders);
    files
}

#[derive(Default)]
pub struct SessionHandoffs(Mutex<HashMap<String, String>>);

#[tauri::command]
pub async fn open_session_window(
    app: AppHandle,
    window: WebviewWindow,
    id: String,
) -> Result<String, String> {
    if !document(window.label()) {
        return Err("Document window required".into());
    }
    crate::workspaces::valid_id(&id)?;
    let label = crate::native_windows::next_window_label(&app);
    let state = app.state::<SessionHandoffs>();
    state.0.lock().unwrap().insert(label.clone(), id);
    if let Err(error) = crate::native_windows::create(&app, Some(&label)) {
        state.0.lock().unwrap().remove(&label);
        return Err(error.to_string());
    }
    Ok(label)
}

#[tauri::command]
pub fn take_window_session(
    window: WebviewWindow,
    state: tauri::State<'_, SessionHandoffs>,
) -> Option<SessionHandoff> {
    let label = window.label();
    if let Some(id) = state.0.lock().ok()?.remove(label) {
        return Some(SessionHandoff { id, reloaded: false, repeated: false });
    }
    let app = window.app_handle();
    let restarted = app
        .state::<WindowRouting>()
        .0
        .lock()
        .ok()?
        .page_restarted(label, Instant::now())?;
    // A move the stopped page took part in cannot finish.
    crate::tab_transfer::destroyed(app, label);
    Some(restarted)
}

pub fn is_ready(app: &AppHandle, label: &str) -> bool {
    app.state::<WindowRouting>()
        .0
        .lock()
        .unwrap()
        .router
        .windows
        .get(label)
        .is_some_and(|window| window.ready)
}

pub fn quit_labels(app: &AppHandle) -> Vec<String> {
    let labels = app
        .state::<WindowRouting>()
        .0
        .lock()
        .unwrap()
        .router
        .ready_labels();
    labels
        .into_iter()
        .filter(|label| app.get_webview_window(label).is_some())
        .collect()
}

#[derive(serde::Serialize)]
pub struct TransferWindow {
    label: String,
    title: String,
}

#[tauri::command]
pub fn transfer_windows(window: WebviewWindow, kind: Kind) -> Vec<TransferWindow> {
    let app = window.app_handle();
    let labels: Vec<_> = app
        .state::<WindowRouting>()
        .0
        .lock()
        .unwrap()
        .router
        .windows
        .iter()
        .filter(|(label, entry)| {
            label.as_str() != window.label() && entry.ready && entry.kind == kind
        })
        .map(|(label, _)| label.clone())
        .collect();
    labels
        .into_iter()
        .filter_map(|label| {
            let title = app.get_webview_window(&label)?.title().ok()?;
            Some(TransferWindow { label, title })
        })
        .collect()
}

#[tauri::command]
pub async fn transfer_new_simple(window: WebviewWindow) -> Result<String, String> {
    if !document(window.label()) {
        return Err("Document window required".into());
    }
    crate::native_windows::create(window.app_handle(), None)
        .map(|window| window.label().to_owned())
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn transfer_destination_ready(window: WebviewWindow, label: String) -> bool {
    document(window.label()) && is_ready(window.app_handle(), &label)
}

#[tauri::command]
pub async fn document_owned_elsewhere(window: WebviewWindow, path: String) -> bool {
    let key = canonical(&path).unwrap_or(path);
    window
        .state::<WindowRouting>()
        .0
        .lock()
        .unwrap()
        .router
        .windows
        .iter()
        .any(|(label, entry)| {
            label != window.label()
                && (entry.paths.contains_key(&key)
                    || entry.opening.contains(&key)
                    || entry.pending.iter().any(|request| request.path == key))
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recovery_presenter_fails_over_only_after_the_owner_closes() {
        let mut router = Router::default();
        router.register("main", Kind::Workspace);
        router.register("reader", Kind::Simple);
        router.register("starting", Kind::Simple);
        router.ready("main");
        assert_eq!(router.elect_recovery_presenter(), Some("main"));
        router.ready("reader");
        router.focus("reader");
        router.focus("starting");
        assert_eq!(router.elect_recovery_presenter(), None);
        router.remove("main");
        assert_eq!(router.elect_recovery_presenter(), Some("reader"));
        router.remove("reader");
        assert_eq!(router.elect_recovery_presenter(), None);
    }

    #[test]
    fn starting_simple_receives_ordered_files_and_pending_duplicates() {
        let mut router = Router::default();
        router.register("project", Kind::Workspace);
        router.register("reader", Kind::Simple);
        assert_eq!(
            router.target("/one", false, Some("project")),
            Some("reader")
        );
        router.enqueue("reader", "/one".into());
        router.enqueue("reader", "/two".into());
        router.enqueue("reader", "/one".into());
        assert!(router.next("reader").is_none());
        router.ready("reader");
        let first = router.next("reader").unwrap();
        assert_eq!(first.path, "/one");
        router.ack("reader", first.id + 1, false);
        assert_eq!(router.next("reader").unwrap().id, first.id);
        router.ack("reader", first.id, true);
        assert_eq!(router.next("reader").unwrap().path, "/two");
        assert_eq!(router.target("/one", true, Some("project")), Some("reader"));
    }

    #[test]
    fn a_restarted_page_gets_its_session_and_gives_up_its_tabs() {
        let mut state = RoutingState::default();
        let start = Instant::now();
        assert_eq!(state.page_restarted("reader", start), None);
        state.router.register("reader", Kind::Simple);
        state.page_started("reader", "s1".into());
        state.router.ready("reader");
        state.router.enqueue("reader", "/one".into());
        let first = state.router.next("reader").unwrap();
        state.router.ack("reader", first.id, true);
        state.router.enqueue("reader", "/two".into());

        let handoff = |repeated| Some(SessionHandoff { id: "s1".into(), reloaded: true, repeated });
        assert_eq!(state.page_restarted("reader", start), handoff(false));
        assert!(state.router.holder("/one").is_none());
        assert!(state.router.ready_labels().is_empty());
        state.router.ready("reader");
        assert_eq!(state.router.next("reader").unwrap().path, "/two");

        assert_eq!(state.page_restarted("reader", start + Duration::from_secs(10)), handoff(true));
        state.router.ready("reader");
        assert!(state.router.next("reader").is_none());
        assert_eq!(state.page_restarted("reader", start + Duration::from_secs(90)), handoff(false));
    }

    #[test]
    fn only_document_windows_take_part_in_routing() {
        assert!(document("main"));
        assert!(document("window-3"));
        for label in [crate::quick_note_anywhere::PANEL, "presenter", "mcp", ""] {
            assert!(!document(label), "{label} must not receive opens");
        }
    }

    #[test]
    fn quit_waits_only_for_ready_windows() {
        let mut router = Router::default();
        router.register("main", Kind::Workspace);
        router.register("window-2", Kind::Simple);
        router.register("window-3", Kind::Simple);
        router.ready("window-3");
        router.ready("main");
        assert_eq!(router.ready_labels(), vec!["main".to_string(), "window-3".to_string()]);
    }

    #[test]
    fn removing_a_window_returns_its_unacknowledged_opens() {
        let mut router = Router::default();
        router.register("reader", Kind::Simple);
        router.enqueue("reader", "/one".into());
        router.enqueue("reader", "/two".into());
        router.ready("reader");
        let first = router.next("reader").unwrap();
        router.ack("reader", first.id, true);
        assert_eq!(router.remove("reader"), vec!["/two".to_string()]);
        assert!(router.remove("reader").is_empty());
        assert_eq!(router.target("/two", false, None), None);
    }

    #[test]
    fn active_excludes_auxiliary_and_destroyed_windows() {
        let mut router = Router::default();
        router.register("reader", Kind::Simple);
        router.register("project", Kind::Workspace);
        router.focus("project");
        assert_eq!(
            router.target("/new", true, Some("presenter")),
            Some("project")
        );
        router.remove("project");
        assert_eq!(router.target("/new", true, Some("project")), Some("reader"));
    }
}
