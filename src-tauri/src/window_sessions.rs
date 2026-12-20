//! Versioned window layouts. The original browser snapshot and named layouts
//! remain readable; this file holds window membership and references only.
use std::{collections::HashMap, fs, path::PathBuf, sync::Mutex};
use tauri::{AppHandle, Manager};

#[derive(Default)]
pub struct SessionStore(Mutex<()>);

#[derive(serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    id: String,
    kind: super::window_router::Kind,
    focused_at: f64,
    ui: serde_json::Value,
}

#[derive(serde::Serialize, serde::Deserialize)]
struct Index {
    version: u8,
    migrated: bool,
    windows: HashMap<String, Session>,
}

impl Default for Index {
    fn default() -> Self {
        Self {
            version: 1,
            migrated: false,
            windows: HashMap::new(),
        }
    }
}

fn path(app: &AppHandle) -> Result<PathBuf, String> {
    let root = app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?;
    fs::create_dir_all(&root).map_err(|error| error.to_string())?;
    let path = root.join("window-sessions.json");
    match fs::symlink_metadata(&path) {
        Ok(meta) if !meta.is_file() => Err("Invalid window session store".into()),
        Err(error) if error.kind() != std::io::ErrorKind::NotFound => Err(error.to_string()),
        _ => Ok(path),
    }
}

fn read(path: &std::path::Path) -> Result<Index, String> {
    match fs::read(path) {
        Ok(bytes) => {
            let index: Index = serde_json::from_slice(&bytes).map_err(|error| error.to_string())?;
            if index.version != 1 {
                return Err("Unsupported window session format".into());
            }
            Ok(index)
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Index::default()),
        Err(error) => Err(error.to_string()),
    }
}

fn update(app: &AppHandle, edit: impl FnOnce(&mut Index) -> bool) -> Result<(), String> {
    let state = app.state::<SessionStore>();
    let _lock = state.0.lock().map_err(|_| "Window sessions unavailable")?;
    update_file(&path(app)?, edit)
}

fn update_file(
    path: &std::path::Path,
    edit: impl FnOnce(&mut Index) -> bool,
) -> Result<(), String> {
    let mut index = read(path)?;
    if edit(&mut index) {
        let bytes = serde_json::to_vec(&index).map_err(|error| error.to_string())?;
        crate::files::write_atomic_raw(path, &bytes)?;
    }
    Ok(())
}

#[tauri::command]
pub async fn window_sessions_read(app: AppHandle) -> Result<Vec<Session>, String> {
    let state = app.state::<SessionStore>();
    let _lock = state.0.lock().map_err(|_| "Window sessions unavailable")?;
    Ok(read(&path(&app)?)?.windows.into_values().collect())
}

#[tauri::command]
pub async fn window_session_save(app: AppHandle, session: Session) -> Result<(), String> {
    crate::workspaces::valid_id(&session.id)?;
    update(&app, |index| {
        index.windows.insert(session.id.clone(), session);
        true
    })
}

#[tauri::command]
pub async fn window_session_remove(app: AppHandle, id: String) -> Result<(), String> {
    update(&app, |index| index.windows.remove(&id).is_some())
}

#[tauri::command]
pub async fn window_session_migrate(
    window: tauri::WebviewWindow,
    session: Option<Session>,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Initial window required".into());
    }
    update(window.app_handle(), |index| import_legacy(index, session))
}

fn import_legacy(index: &mut Index, session: Option<Session>) -> bool {
    if index.migrated {
        return false;
    }
    if let Some(mut session) = session {
        session.id = "legacy".into();
        index.windows.entry(session.id.clone()).or_insert(session);
    }
    index.migrated = true;
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migration_is_idempotent_and_never_replaces_corrupt_bytes() {
        let path = std::env::temp_dir().join(format!(
            "bugtext-window-session-migration-{}.json",
            std::process::id()
        ));
        let _ = fs::remove_file(&path);
        let mut session = Some(Session {
            id: "ignored".into(),
            kind: crate::window_router::Kind::Simple,
            focused_at: 0.0,
            ui: serde_json::json!({"windows":[{"files":[{"path":"/notes.txt","cursor":20}]}]}),
        });
        fs::write(&path, b"{corrupt").unwrap();
        assert!(update_file(&path, |index| import_legacy(index, session.take())).is_err());
        assert_eq!(fs::read(&path).unwrap(), b"{corrupt");
        assert!(session.is_some());
        fs::remove_file(&path).unwrap();
        update_file(&path, |index| import_legacy(index, session.take())).unwrap();
        let written = fs::read(&path).unwrap();
        update_file(&path, |index| import_legacy(index, None)).unwrap();
        assert_eq!(fs::read(&path).unwrap(), written);
        assert!(read(&path).unwrap().windows.contains_key("legacy"));
        fs::remove_file(&path).unwrap();
    }
}
