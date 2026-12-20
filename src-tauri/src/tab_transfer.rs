//! A transfer payload is readable only by its destination, after native commit.
use std::{collections::HashMap, sync::Mutex};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Phase {
    Offered,
    Prepared,
    Committed,
    Delivering,
    Installed,
}

struct Transfer {
    source: String,
    target: String,
    payload: Option<serde_json::Value>,
    compare: bool,
    path: Option<String>,
    phase: Phase,
}

impl Transfer {
    fn prepare(&mut self, caller: &str) -> bool {
        if self.target != caller || self.phase != Phase::Offered {
            return false;
        }
        self.phase = Phase::Prepared;
        true
    }

    fn commit(&mut self, caller: &str, payload: serde_json::Value) -> bool {
        if self.source != caller || self.phase != Phase::Prepared {
            return false;
        }
        self.phase = Phase::Committed;
        self.payload = Some(payload);
        true
    }

    fn take(&mut self, caller: &str) -> Option<serde_json::Value> {
        if self.target != caller || self.phase != Phase::Committed {
            return None;
        }
        self.phase = Phase::Delivering;
        self.payload.take()
    }

    fn install(&mut self, caller: &str) -> bool {
        if self.target != caller || self.phase != Phase::Delivering {
            return false;
        }
        self.phase = Phase::Installed;
        true
    }
}

#[derive(Default)]
pub struct Transfers(Mutex<HashMap<u32, Transfer>>);
static NEXT: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(1);

#[derive(serde::Serialize)]
pub struct Offer {
    id: u32,
    compare: bool,
    path: Option<String>,
}

#[tauri::command]
pub fn transfer_offer(
    window: WebviewWindow,
    target: String,
    compare: bool,
    path: Option<String>,
) -> Result<u32, String> {
    let app = window.app_handle();
    let source = window.label();
    if source == target
        || !crate::window_router::is_ready(app, source)
        || !crate::window_router::is_ready(app, &target)
    {
        return Err("The destination window is unavailable.".into());
    }
    let id = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let state = app.state::<Transfers>();
    {
        let mut transfers = state.0.lock().unwrap();
        if transfers.values().any(|transfer| {
            transfer.source == source
                || transfer.target == target
                || transfer.source == target
                || transfer.target == source
        }) {
            return Err("A tab is already being moved in one of these windows.".into());
        }
        transfers.insert(
            id,
            Transfer {
                source: source.into(),
                target: target.clone(),
                payload: None,
                compare,
                path,
                phase: Phase::Offered,
            },
        );
    }
    if app
        .emit_to(target.as_str(), "bugtext://transfer-offer", id)
        .is_err()
    {
        state.0.lock().unwrap().remove(&id);
        return Err("Could not reach the destination window.".into());
    }
    Ok(id)
}

#[tauri::command]
pub fn transfer_inspect(
    window: WebviewWindow,
    id: u32,
    state: tauri::State<'_, Transfers>,
) -> Option<Offer> {
    let transfers = state.0.lock().ok()?;
    let transfer = transfers.get(&id)?;
    (transfer.target == window.label() && transfer.phase == Phase::Offered).then(|| Offer {
        id,
        compare: transfer.compare,
        path: transfer.path.clone(),
    })
}

#[tauri::command]
pub fn transfer_prepare(
    window: WebviewWindow,
    id: u32,
    accepted: bool,
    state: tauri::State<'_, Transfers>,
) {
    let mut transfers = state.0.lock().unwrap();
    if let Some(transfer) = transfers.get_mut(&id) {
        if transfer.prepare(window.label()) && !accepted {
            transfers.remove(&id);
        }
    }
}

#[tauri::command]
pub fn transfer_commit(window: WebviewWindow, id: u32, payload: serde_json::Value) -> bool {
    let app = window.app_handle();
    let state = app.state::<Transfers>();
    let target = {
        let mut transfers = state.0.lock().unwrap();
        let Some(transfer) = transfers.get_mut(&id) else {
            return false;
        };
        if !transfer.commit(window.label(), payload) {
            return false;
        }
        transfer.target.clone()
    };
    app.emit_to(target.as_str(), "bugtext://transfer-commit", id)
        .is_ok()
}

#[tauri::command]
pub fn transfer_take(
    window: WebviewWindow,
    id: u32,
    accepted: bool,
    state: tauri::State<'_, Transfers>,
) -> Option<serde_json::Value> {
    let mut transfers = state.0.lock().ok()?;
    let transfer = transfers.get_mut(&id)?;
    if !accepted && transfer.target == window.label() && transfer.phase == Phase::Committed {
        transfers.remove(&id);
        return None;
    }
    transfer.take(window.label())
}

#[tauri::command]
pub fn transfer_installed(
    window: WebviewWindow,
    id: u32,
    installed: bool,
    state: tauri::State<'_, Transfers>,
) -> bool {
    let mut transfers = state.0.lock().unwrap();
    let Some(transfer) = transfers.get_mut(&id) else {
        return false;
    };
    if transfer.target != window.label() || transfer.phase != Phase::Delivering {
        return false;
    }
    if !installed {
        transfers.remove(&id);
        return false;
    }
    if let Some(path) = &transfer.path {
        if !crate::window_router::transfer_ownership(
            window.app_handle(),
            &transfer.source,
            &transfer.target,
            path,
        ) {
            return false;
        }
    }
    transfer.install(window.label())
}

#[tauri::command]
pub fn transfer_state(
    window: WebviewWindow,
    id: u32,
    finish: bool,
    state: tauri::State<'_, Transfers>,
) -> Option<Phase> {
    let mut transfers = state.0.lock().ok()?;
    let transfer = transfers.get(&id)?;
    if transfer.source != window.label() {
        return None;
    }
    let phase = transfer.phase;
    if finish {
        transfers.remove(&id);
    }
    Some(phase)
}

pub fn destroyed(app: &AppHandle, label: &str) {
    app.state::<Transfers>()
        .0
        .lock()
        .unwrap()
        .retain(|_, transfer| {
            transfer.source != label
                && (transfer.target != label || transfer.phase == Phase::Installed)
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn taking_a_payload_does_not_acknowledge_installation() {
        let mut transfer = Transfer {
            source: "source".into(),
            target: "target".into(),
            payload: None,
            compare: false,
            path: None,
            phase: Phase::Offered,
        };
        assert!(transfer.prepare("target"));
        assert!(transfer.commit("source", serde_json::json!({"text": "unsaved"})));
        assert!(transfer.take("target").is_some());
        assert_ne!(transfer.phase, Phase::Installed);
        assert!(!transfer.install("source"));
        assert!(transfer.install("target"));
        assert!(!transfer.install("target"));
        assert_eq!(transfer.phase, Phase::Installed);
    }

    #[test]
    fn only_prepared_destination_can_take_payload_once_after_commit() {
        let mut transfer = Transfer {
            source: "source".into(),
            target: "target".into(),
            payload: None,
            compare: true,
            path: None,
            phase: Phase::Offered,
        };
        assert!(!transfer.commit("source", serde_json::Value::Null));
        assert!(!transfer.prepare("other"));
        assert!(transfer.prepare("target"));
        assert!(transfer.take("target").is_none());
        assert!(transfer.commit("source", serde_json::json!("revision")));
        assert!(transfer.take("other").is_none());
        assert_eq!(transfer.take("target"), Some(serde_json::json!("revision")));
        assert!(transfer.take("target").is_none());
    }
}
