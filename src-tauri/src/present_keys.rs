//! Escape while presenting, caught by AppKit before the web page.
//!
//! macOS drops key presses meant for a window while it animates into native
//! fullscreen (about half a second), so an Escape pressed right after starting a
//! presentation never reached the page. A local event monitor sees the key when the
//! app takes it from the queue, before any window gets it. While a presentation
//! runs, the monitor takes a plain Escape aimed at the presenting window and sends
//! `bugtext://present-escape` to that window instead, so Escape has one path only.
//!
//! In parts of the animation macOS drops the key before the app sees it at all. For
//! the first seconds of a presentation a watcher also reads the keyboard's Escape
//! state directly; a press the monitor did not hand on within a moment is sent too.

/// The virtual key code of Escape on Mac keyboards (`kVK_Escape`).
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
const ESCAPE_KEY_CODE: u16 = 53;

/// A plain Escape: no ⌘, ⌥ or ⌃ held, and not a key-repeat.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn is_plain_escape(key_code: u16, command_option_control: bool, repeat: bool) -> bool {
    key_code == ESCAPE_KEY_CODE && !command_option_control && !repeat
}

/// Whether a key event belongs to the presenting window. One aimed at another
/// BugText window (the presenter view, a second editor) stays there. One with no
/// window, or aimed at a window that is not BugText's own, counts as ours: while
/// the window animates into fullscreen, macOS sends keys to a stand-in window.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn aimed_at_presenting(event_window: Option<usize>, presenting: usize, app_windows: &[usize]) -> bool {
    match event_window {
        None => true,
        Some(window) => window == presenting || !app_windows.contains(&window),
    }
}

/// How long the watcher reads the keyboard after a presentation starts: the
/// fullscreen animation and some margin.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
const WATCH_MS: u64 = 2000;
/// How long a press may wait for the event monitor before the watcher sends it.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
const MONITOR_GRACE_MS: u64 = 120;

/// Turns sampled key states into presses: true once per press, when it goes down.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
#[derive(Default)]
struct PressEdge {
    down: bool,
}

#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
impl PressEdge {
    fn pressed(&mut self, down: bool) -> bool {
        let pressed = down && !self.down;
        self.down = down;
        pressed
    }
}

#[cfg(target_os = "macos")]
mod mac {
    use super::{aimed_at_presenting, is_plain_escape, PressEdge, ESCAPE_KEY_CODE, MONITOR_GRACE_MS, WATCH_MS};
    use block2::RcBlock;
    use objc2::rc::Retained;
    use objc2::runtime::AnyObject;
    use objc2::MainThreadMarker;
    use objc2_app_kit::{NSEvent, NSEventMask, NSEventModifierFlags, NSRunningApplication};
    use std::cell::RefCell;
    use std::ptr::NonNull;
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::time::{Duration, Instant};
    use tauri::{AppHandle, Emitter, Manager};

    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        /// Whether a key is down now. Reading it needs no permission.
        fn CGEventSourceKeyState(state_id: i32, key: u16) -> bool;
    }
    /// `kCGEventSourceStateHIDSystemState`: the keyboard as the hardware reports it.
    const HID_SYSTEM_STATE: i32 = 1;

    /// Changes on every start and stop, so a watcher of an earlier presentation ends.
    static GENERATION: AtomicU64 = AtomicU64::new(0);
    /// Counts Escapes sent on, by the monitor or the watcher.
    static SENT: AtomicU64 = AtomicU64::new(0);

    fn send(app: &AppHandle, label: &str) {
        SENT.fetch_add(1, Ordering::SeqCst);
        let _ = app.emit_to(label, "bugtext://present-escape", ());
    }

    /// Reads Escape's state every few milliseconds for the first `WATCH_MS` of a
    /// presentation, and sends a press the monitor missed. Only while BugText is the
    /// active app, so an Escape typed in another app is never taken.
    fn watch(app: AppHandle, label: String, generation: u64) {
        std::thread::spawn(move || {
            let until = Instant::now() + Duration::from_millis(WATCH_MS);
            // A key already down when the presentation starts is not a new press.
            let mut edge = PressEdge { down: unsafe { CGEventSourceKeyState(HID_SYSTEM_STATE, ESCAPE_KEY_CODE) } };
            while Instant::now() < until && GENERATION.load(Ordering::SeqCst) == generation {
                let down = unsafe { CGEventSourceKeyState(HID_SYSTEM_STATE, ESCAPE_KEY_CODE) };
                if edge.pressed(down) {
                    let sent_before = SENT.load(Ordering::SeqCst);
                    std::thread::sleep(Duration::from_millis(MONITOR_GRACE_MS));
                    let missed = SENT.load(Ordering::SeqCst) == sent_before;
                    let current = GENERATION.load(Ordering::SeqCst) == generation;
                    if missed && current && NSRunningApplication::currentApplication().isActive() {
                        send(&app, &label);
                    }
                }
                std::thread::sleep(Duration::from_millis(8));
            }
        });
    }

    thread_local! {
        // AppKit objects stay on the main thread, where every call here runs.
        // The monitor and the label of the window it serves.
        static MONITOR: RefCell<Option<(Retained<AnyObject>, String)>> = const { RefCell::new(None) };
    }

    /// Stops the catch if it serves `label` (any window when `None`): a window
    /// leaving late must not end another window's catch.
    pub fn stop(label: Option<&str>) {
        MONITOR.with(|slot| {
            let mut slot = slot.borrow_mut();
            if slot.as_ref().is_some_and(|(_, owner)| label.is_none_or(|label| label == owner)) {
                GENERATION.fetch_add(1, Ordering::SeqCst);
                if let Some((monitor, _)) = slot.take() {
                    unsafe { NSEvent::removeMonitor(&monitor) };
                }
            }
        });
    }

    /// Starts catching Escape for the window at `ns_window`, replacing an earlier catch.
    pub fn start(app: AppHandle, label: String, ns_window: usize) {
        stop(None);
        let generation = GENERATION.fetch_add(1, Ordering::SeqCst) + 1;
        watch(app.clone(), label.clone(), generation);
        let owner = label.clone();
        let handler = RcBlock::new(move |event: NonNull<NSEvent>| -> *mut NSEvent {
            let event_ref = unsafe { event.as_ref() };
            let Some(mtm) = MainThreadMarker::new() else { return event.as_ptr() };
            let flags = event_ref.modifierFlags();
            let held = flags.intersects(
                NSEventModifierFlags::Command | NSEventModifierFlags::Option | NSEventModifierFlags::Control,
            );
            if !is_plain_escape(event_ref.keyCode(), held, event_ref.isARepeat()) {
                return event.as_ptr();
            }
            let event_window = event_ref.window(mtm).map(|window| Retained::as_ptr(&window) as usize);
            let app_windows: Vec<usize> = app
                .webview_windows()
                .values()
                .filter_map(|window| window.ns_window().ok().map(|pointer| pointer as usize))
                .collect();
            if aimed_at_presenting(event_window, ns_window, &app_windows) {
                send(&app, &label);
                return std::ptr::null_mut();
            }
            event.as_ptr()
        });
        let monitor = unsafe { NSEvent::addLocalMonitorForEventsMatchingMask_handler(NSEventMask::KeyDown, &handler) };
        MONITOR.with(|slot| *slot.borrow_mut() = monitor.map(|monitor| (monitor, owner)));
    }
}

/// Turns the Escape catch on for the calling window while it presents, or off.
#[tauri::command]
pub async fn present_escape_capture(window: tauri::WebviewWindow, on: bool) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        use tauri::Manager;
        let app = window.app_handle().clone();
        let label = window.label().to_string();
        let ns_window = if on { window.ns_window().map_err(|_| "No native window.".to_string())? as usize } else { 0 };
        let (tx, rx) = std::sync::mpsc::channel();
        window
            .run_on_main_thread(move || {
                if on { mac::start(app, label, ns_window) } else { mac::stop(Some(&label)) }
                let _ = tx.send(());
            })
            .map_err(|_| "Could not reach the main thread.".to_string())?;
        rx.recv().map_err(|_| "Could not change the Escape catch.".to_string())?;
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (window, on);
    Ok(())
}

/// Gives the page the keyboard again after a presentation. Leaving native
/// fullscreen takes the keyboard from the web view until something is clicked, so
/// the page is focused again during and after the exit animation. Only the web
/// view is focused: the app is not brought forward if the user moved on.
#[tauri::command]
pub fn present_refocus(window: tauri::WebviewWindow) {
    std::thread::spawn(move || {
        for wait_ms in [0u64, 400, 500] {
            std::thread::sleep(std::time::Duration::from_millis(wait_ms));
            let webview: &tauri::Webview = window.as_ref();
            let _ = webview.set_focus();
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn takes_only_a_plain_escape() {
        assert!(is_plain_escape(ESCAPE_KEY_CODE, false, false));
        assert!(!is_plain_escape(ESCAPE_KEY_CODE, true, false), "⌘/⌥/⌃+Escape stays with the app");
        assert!(!is_plain_escape(ESCAPE_KEY_CODE, false, true), "a held Escape leaves once");
        assert!(!is_plain_escape(36, false, false), "Return is not Escape");
    }

    #[test]
    fn counts_one_press_per_key_down() {
        let mut edge = PressEdge::default();
        let samples = [false, true, true, true, false, false, true, false];
        let presses: Vec<bool> = samples.iter().map(|down| edge.pressed(*down)).collect();
        assert_eq!(presses, [false, true, false, false, false, false, true, false]);
    }

    #[test]
    fn leaves_other_bugtext_windows_their_escape() {
        let (presenting, presenter_view) = (10, 20);
        let app = [presenting, presenter_view];
        assert!(aimed_at_presenting(Some(presenting), presenting, &app));
        assert!(!aimed_at_presenting(Some(presenter_view), presenting, &app), "the presenter view keeps its Escape");
        assert!(aimed_at_presenting(Some(99), presenting, &app), "the fullscreen stand-in window counts as ours");
        assert!(aimed_at_presenting(None, presenting, &app));
    }
}
