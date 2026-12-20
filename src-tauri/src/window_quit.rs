//! Quitting waits for document windows to acknowledge durable recovery.
use std::{collections::HashSet, sync::Mutex, time::Duration};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

#[derive(Default)]
pub struct QuitState(Mutex<State>);

#[derive(Default)]
struct State {
    generation: u32,
    phase: Phase,
    native_requested: bool,
}

#[derive(Default)]
enum Phase {
    #[default]
    Idle,
    Waiting(HashSet<String>),
    Exiting,
}

#[derive(Debug, PartialEq, Eq)]
enum Acknowledgement {
    Wait,
    Cancel { native: bool },
    Exit { native: bool },
}

impl State {
    fn acknowledge(&mut self, label: &str, generation: u32, saved: bool) -> Acknowledgement {
        if self.generation != generation {
            return Acknowledgement::Wait;
        }
        let Phase::Waiting(labels) = &mut self.phase else {
            return Acknowledgement::Wait;
        };
        if !labels.remove(label) {
            return Acknowledgement::Wait;
        }
        if !saved {
            self.phase = Phase::Idle;
            return Acknowledgement::Cancel {
                native: std::mem::take(&mut self.native_requested),
            };
        }
        if labels.is_empty() {
            self.phase = Phase::Exiting;
            return Acknowledgement::Exit {
                native: std::mem::take(&mut self.native_requested),
            };
        }
        Acknowledgement::Wait
    }
}

impl State {
    /// A window destroyed during the quit wait has nothing left to flush.
    fn forget(&mut self, label: &str) -> Acknowledgement {
        let Phase::Waiting(labels) = &mut self.phase else {
            return Acknowledgement::Wait;
        };
        if !labels.remove(label) || !labels.is_empty() {
            return Acknowledgement::Wait;
        }
        self.phase = Phase::Exiting;
        Acknowledgement::Exit {
            native: std::mem::take(&mut self.native_requested),
        }
    }
}

pub fn destroyed(app: &AppHandle, label: &str) {
    let outcome = app.state::<QuitState>().0.lock().unwrap().forget(label);
    match outcome {
        Acknowledgement::Exit { native: true } => reply_to_native_quit(app, true),
        Acknowledgement::Exit { native: false } => app.exit(0),
        _ => {}
    }
}

pub fn intercept(app: &AppHandle, labels: Vec<String>) -> bool {
    begin(app, labels, false)
}

fn begin(app: &AppHandle, labels: Vec<String>, native: bool) -> bool {
    let state = app.state::<QuitState>();
    let generation = {
        let mut state = state.0.lock().unwrap();
        match &state.phase {
            Phase::Exiting => return false,
            Phase::Waiting(_) => {
                state.native_requested |= native;
                return true;
            }
            Phase::Idle if labels.is_empty() => return false,
            Phase::Idle => {}
        }
        state.generation += 1;
        state.native_requested = native;
        state.phase = Phase::Waiting(labels.iter().cloned().collect());
        state.generation
    };
    for label in labels {
        if app
            .emit_to(label.as_str(), "bugtext://before-quit", generation)
            .is_err()
        {
            cancel(app, generation);
            return true;
        }
    }
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(15));
        cancel(&app, generation);
    });
    true
}

fn cancel(app: &AppHandle, generation: u32) {
    let state = app.state::<QuitState>();
    let mut state = state.0.lock().unwrap();
    if state.generation != generation || !matches!(state.phase, Phase::Waiting(_)) {
        return;
    }
    state.phase = Phase::Idle;
    let native = std::mem::take(&mut state.native_requested);
    drop(state);
    if native {
        reply_to_native_quit(app, false);
    }
    let _ = app.emit("bugtext://quit-cancelled", generation);
}

#[tauri::command]
pub fn window_quit_ack(window: WebviewWindow, generation: u32, saved: bool) {
    let app = window.app_handle();
    let state = app.state::<QuitState>();
    let outcome = state
        .0
        .lock()
        .unwrap()
        .acknowledge(window.label(), generation, saved);
    match outcome {
        Acknowledgement::Cancel { native } => {
            if native {
                reply_to_native_quit(app, false);
            }
            let _ = app.emit("bugtext://quit-cancelled", generation);
        }
        Acknowledgement::Exit { native: true } => reply_to_native_quit(app, true),
        Acknowledgement::Exit { native: false } => app.exit(0),
        Acknowledgement::Wait => {}
    }
}

#[tauri::command]
pub fn finish_document_close(window: WebviewWindow) -> Result<(), String> {
    if !crate::window_router::is_ready(window.app_handle(), window.label()) {
        return Err("Document window required".into());
    }
    window.destroy().map_err(|error| error.to_string())
}

#[cfg(target_os = "macos")]
fn reply_to_native_quit(app: &AppHandle, allow: bool) {
    let _ = app.run_on_main_thread(move || {
        if let Some(mtm) = objc2::MainThreadMarker::new() {
            objc2_app_kit::NSApplication::sharedApplication(mtm)
                .replyToApplicationShouldTerminate(allow);
        }
    });
}

#[cfg(not(target_os = "macos"))]
fn reply_to_native_quit(_app: &AppHandle, _allow: bool) {}

#[cfg(target_os = "macos")]
mod macos {
    use super::*;
    use objc2::ffi::class_addMethod;
    use objc2::rc::Retained;
    use objc2::runtime::{AnyClass, AnyObject, Imp, Sel};
    use objc2::{sel, MainThreadMarker};
    use objc2_app_kit::{NSApplication, NSApplicationTerminateReply};
    use std::sync::OnceLock;

    static APP: OnceLock<AppHandle> = OnceLock::new();

    unsafe extern "C-unwind" fn should_terminate(
        _delegate: *mut AnyObject,
        _selector: Sel,
        _sender: *mut NSApplication,
    ) -> NSApplicationTerminateReply {
        if APP
            .get()
            .is_some_and(|app| begin(app, crate::window_router::quit_labels(app), true))
        {
            NSApplicationTerminateReply::TerminateLater
        } else {
            NSApplicationTerminateReply::TerminateNow
        }
    }

    /// Tao receives Cocoa's will-terminate notification after AppKit has already
    /// decided to exit. Ask before that decision so Cmd-Q and Apple Events wait.
    pub fn install(app: &AppHandle) {
        let _ = APP.set(app.clone());
        let Some(mtm) = MainThreadMarker::new() else {
            return;
        };
        let Some(delegate) = NSApplication::sharedApplication(mtm).delegate() else {
            return;
        };
        let ptr = Retained::as_ptr(&delegate).cast::<AnyObject>();
        let class = unsafe { (&*ptr).class() };
        let registered = unsafe {
            class_addMethod(
                class as *const AnyClass as *mut AnyClass,
                sel!(applicationShouldTerminate:),
                std::mem::transmute::<
                    unsafe extern "C-unwind" fn(
                        *mut AnyObject,
                        Sel,
                        *mut NSApplication,
                    ) -> NSApplicationTerminateReply,
                    Imp,
                >(should_terminate),
                c"Q@:@".as_ptr(),
            )
        };
        if !registered.as_bool() {
            eprintln!("Could not register the native document quit barrier.");
        }
    }
}

#[cfg(target_os = "macos")]
pub use macos::install;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_failed_flush_cancels_even_if_every_other_window_acknowledges() {
        let mut state = State {
            generation: 2,
            native_requested: true,
            phase: Phase::Waiting(HashSet::from(["a".into(), "b".into()])),
        };
        assert_eq!(state.acknowledge("a", 1, true), Acknowledgement::Wait);
        assert_eq!(
            state.acknowledge("a", 2, false),
            Acknowledgement::Cancel { native: true }
        );
        assert_eq!(state.acknowledge("b", 2, true), Acknowledgement::Wait);
        assert!(matches!(state.phase, Phase::Idle));
    }

    #[test]
    fn a_window_closed_during_the_wait_stops_blocking_quit() {
        let mut state = State {
            generation: 1,
            native_requested: true,
            phase: Phase::Waiting(HashSet::from(["a".into(), "b".into()])),
        };
        assert_eq!(state.forget("c"), Acknowledgement::Wait);
        assert_eq!(state.acknowledge("a", 1, true), Acknowledgement::Wait);
        assert_eq!(state.forget("b"), Acknowledgement::Exit { native: true });
        assert_eq!(state.forget("b"), Acknowledgement::Wait);
    }
}
