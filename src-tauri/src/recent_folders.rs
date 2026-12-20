//! Recent folders for the Dock menu, and the folder a new window opens with.
use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

pub const DOCK_RECENT_LIMIT: usize = 5;

#[derive(Default)]
pub struct RecentFoldersState {
    pub folders: Mutex<Vec<String>>,
    /// Folders waiting for a window's webview to ask for them.
    pub pending: Mutex<FolderHandoff>,
}

/// The folder each window opens with, handed over when its webview asks once at startup.
#[derive(Default)]
pub struct FolderHandoff {
    folders: HashMap<String, String>,
    asked: HashSet<String>,
    opening: HashMap<String, String>,
}

impl FolderHandoff {
    /// Called once by a window's webview at startup.
    pub fn take(&mut self, label: &str) -> Option<String> {
        self.asked.insert(label.to_string());
        let folder = self.folders.remove(label)?;
        self.opening.insert(label.into(), folder.clone());
        Some(folder)
    }

    /// Gives `folder` to a window that has not asked yet and has no folder waiting.
    /// Hands the folder back when that window has already started.
    pub fn give_to_starting(&mut self, label: &str, folder: String) -> Result<(), String> {
        if self.asked.contains(label) || self.folders.contains_key(label) {
            return Err(folder);
        }
        self.folders.insert(label.to_string(), folder);
        Ok(())
    }

    pub fn reserve(&mut self, label: String, folder: String) {
        self.folders.insert(label, folder);
    }

    pub fn cancel(&mut self, label: &str) {
        self.folders.remove(label);
        self.opening.remove(label);
        self.asked.remove(label);
    }
}

/// Keeps the first `DOCK_RECENT_LIMIT` absolute folders that still exist, without repeats.
pub fn dock_folders(folders: &[String], exists: impl Fn(&str) -> bool) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for folder in folders {
        let trimmed = folder.trim_end_matches(['/', '\\']);
        if trimmed.is_empty() || !Path::new(trimmed).is_absolute() || out.iter().any(|known| known == trimmed) {
            continue;
        }
        if exists(trimmed) {
            out.push(trimmed.to_string());
        }
        if out.len() == DOCK_RECENT_LIMIT {
            break;
        }
    }
    out
}

/// Dock labels for `folders`: the folder name, and for names that repeat, the parent
/// folders needed to tell them apart ("Notes — Work", "Notes — Home").
pub fn display_names(folders: &[String]) -> Vec<String> {
    let segments: Vec<Vec<String>> = folders
        .iter()
        .map(|folder| {
            Path::new(folder)
                .components()
                .filter_map(|part| match part {
                    std::path::Component::Normal(name) => Some(name.to_string_lossy().into_owned()),
                    _ => None,
                })
                .rev()
                .collect()
        })
        .collect();
    let label = |index: usize, depth: usize| -> String {
        let parts = &segments[index];
        if parts.is_empty() {
            return folders[index].clone();
        }
        let name = parts[0].clone();
        let parents: Vec<&str> = parts.iter().skip(1).take(depth).rev().map(String::as_str).collect();
        if parents.is_empty() { name } else { format!("{name} — {}", parents.join("/")) }
    };
    let mut depth = vec![0usize; folders.len()];
    loop {
        let labels: Vec<String> = (0..folders.len()).map(|i| label(i, depth[i])).collect();
        let mut grew = false;
        for i in 0..folders.len() {
            let clashes = (0..folders.len()).any(|j| j != i && labels[j] == labels[i]);
            if clashes && depth[i] + 1 < segments[i].len() {
                depth[i] += 1;
                grew = true;
            }
        }
        if !grew {
            return labels;
        }
    }
}

#[tauri::command]
pub fn set_recent_folders(state: tauri::State<'_, RecentFoldersState>, folders: Vec<String>) {
    let kept = dock_folders(&folders, |path| Path::new(path).is_dir());
    if let Ok(mut current) = state.folders.lock() {
        *current = kept;
    }
}

#[tauri::command]
pub fn take_window_folder(window: tauri::WebviewWindow, state: tauri::State<'_, RecentFoldersState>) -> Option<String> {
    state.pending.lock().ok()?.take(window.label())
}

fn same_folder(a: &Path, b: &str) -> bool {
    a == Path::new(b) || a.canonicalize().is_ok_and(|path| path == Path::new(b))
}

/// The folder to open when macOS hands the app a path, or None for a file.
#[cfg(test)]
pub fn opened_folder(path: &Path) -> Option<String> {
    if !path.is_dir() {
        return None;
    }
    let text = path.to_string_lossy();
    let trimmed = text.trim_end_matches(['/', '\\']);
    Some(if trimmed.is_empty() { text.into_owned() } else { trimmed.to_string() })
}

/// Brings forward the window already showing `folder`, or opens a new window on it.
pub fn open_folder_window(app: &AppHandle, folder: String) {
    let folder = Path::new(&folder).canonicalize().ok().and_then(|path| path.into_os_string().into_string().ok()).unwrap_or(folder);
    let showing = app
        .try_state::<crate::mcp_server::McpState>()
        .and_then(|state| crate::mcp_server::window_with_folder(&state, |open| same_folder(open, &folder)));
    if let Some(label) = showing {
        if crate::workspaces::workspace_focus(app.clone(), label).is_ok() {
            return;
        }
    }
    let state = app.state::<RecentFoldersState>();
    let Ok(mut pending) = state.pending.lock() else { return };
    if pending.folders.values().chain(pending.opening.values()).any(|item| item == &folder) {
        return;
    }
    // On a cold launch macOS hands over the folder before the first window (`main`) exists or
    // while it is still loading: that window opens it, instead of a second window hidden
    // behind an empty one (BUG-063). Once `main` has asked, a folder gets its own window.
    let folder = if app.get_webview_window("main").is_some() {
        match pending.give_to_starting("main", folder) {
            Ok(()) => return,
            Err(folder) => folder,
        }
    } else {
        folder
    };
    let label = crate::native_windows::next_window_label(app);
    pending.reserve(label.clone(), folder);
    drop(pending);
    if crate::native_windows::create(app, Some(&label)).is_err() {
        if let Ok(mut pending) = state.pending.lock() {
            pending.cancel(&label);
        }
    }
}

#[tauri::command]
pub fn finish_window_folder(window: tauri::WebviewWindow, state: tauri::State<'_, RecentFoldersState>) {
    if let Ok(mut pending) = state.pending.lock() { pending.opening.remove(window.label()); }
}

pub fn release_window(app: &AppHandle, label: &str) {
    if let Ok(mut pending) = app.state::<RecentFoldersState>().pending.lock() { pending.cancel(label); }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_starting_window_takes_the_opened_folder() {
        let mut handoff = FolderHandoff::default();
        assert_eq!(handoff.give_to_starting("main", "/notes".into()), Ok(()));
        assert_eq!(handoff.take("main"), Some("/notes".into()));
    }

    #[test]
    fn a_started_window_hands_the_folder_back() {
        let mut handoff = FolderHandoff::default();
        assert_eq!(handoff.take("main"), None);
        assert_eq!(handoff.give_to_starting("main", "/notes".into()), Err("/notes".into()));
        assert_eq!(handoff.take("main"), None);
    }

    #[test]
    fn a_second_folder_at_launch_does_not_replace_the_first() {
        let mut handoff = FolderHandoff::default();
        assert_eq!(handoff.give_to_starting("main", "/a".into()), Ok(()));
        assert_eq!(handoff.give_to_starting("main", "/b".into()), Err("/b".into()));
        assert_eq!(handoff.take("main"), Some("/a".into()));
    }

    #[test]
    fn a_cancelled_window_leaves_nothing_waiting() {
        let mut handoff = FolderHandoff::default();
        handoff.reserve("window-1".into(), "/a".into());
        handoff.cancel("window-1");
        assert_eq!(handoff.take("window-1"), None);
    }

    #[test]
    fn opened_folder_takes_directories_only() {
        let dir = std::env::temp_dir().join(format!("bugtext-opened-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("note.md");
        std::fs::write(&file, "x").unwrap();
        let with_slash = format!("{}/", dir.display());
        assert_eq!(opened_folder(Path::new(&with_slash)), Some(dir.display().to_string()));
        assert_eq!(opened_folder(&file), None);
        assert_eq!(opened_folder(&dir.join("missing")), None);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn dock_folders_keeps_five_existing_absolute_folders_once() {
        let input: Vec<String> = ["/a/", "/a", "relative", "/gone", "/b", "/c", "/d", "/e", "/f"]
            .iter().map(|s| s.to_string()).collect();
        let kept = dock_folders(&input, |path| path != "/gone");
        assert_eq!(kept, vec!["/a", "/b", "/c", "/d", "/e"]);
    }

    #[test]
    fn display_names_add_parents_only_for_repeated_names() {
        let input: Vec<String> = ["/Users/me/Work/Notes", "/Users/me/Home/Notes", "/Users/me/bugtext"]
            .iter().map(|s| s.to_string()).collect();
        assert_eq!(display_names(&input), vec!["Notes — Work", "Notes — Home", "bugtext"]);
    }

    #[test]
    fn display_names_go_up_until_labels_differ() {
        let input: Vec<String> = ["/a/x/Work/Notes", "/b/x/Work/Notes"]
            .iter().map(|s| s.to_string()).collect();
        assert_eq!(display_names(&input), vec!["Notes — a/x/Work", "Notes — b/x/Work"]);
    }

    #[test]
    fn display_names_use_the_last_segment() {
        assert_eq!(display_names(&["/Users/me/Kael/bugtext".to_string()]), vec!["bugtext"]);
    }
}
