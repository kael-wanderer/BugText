//! The question about a change outside the files and folders the owner opened. A native
//! dialog, so page content can neither draw over it nor press it. Only a press of Allow
//! counts: a dialog that could not open or was ended some other way is a refusal.
use crate::path_grants::{shown, Question};
use tauri::Manager;

const ALLOW: &str = "Allow";

fn details(question: &Question, home: Option<&std::path::Path>) -> String {
    let path = shown(&question.path, home);
    let lasts = if question.until_quit { "\n\nAllow lasts until you quit BugText." } else { "" };
    format!("It is outside the files and folders you opened in BugText.\n\n{path}{lasts}")
}

fn refuse_label(question: &Question) -> &'static str {
    if question.saving { "Don\u{2019}t Save" } else { "Don\u{2019}t Allow" }
}

/// Shows the question and waits for the answer. Not for the main thread.
pub fn ask(window: &tauri::WebviewWindow, question: &Question) -> bool {
    let home = window.path().home_dir().ok();
    show(window, question.title.clone(), details(question, home.as_deref()), refuse_label(question))
}

#[cfg(target_os = "macos")]
fn show(window: &tauri::WebviewWindow, title: String, text: String, refuse: &'static str) -> bool {
    let (answer, answered) = std::sync::mpsc::channel();
    let shown = window.run_on_main_thread(move || { let _ = answer.send(run_alert(&title, &text, refuse)); });
    shown.is_ok() && answered.recv().unwrap_or(false)
}

#[cfg(target_os = "macos")]
fn run_alert(title: &str, text: &str, refuse: &str) -> bool {
    use objc2_app_kit::{NSAlert, NSAlertFirstButtonReturn, NSAlertStyle, NSEventModifierFlags};
    use objc2_foundation::{MainThreadMarker, NSString};
    let Some(main) = MainThreadMarker::new() else { return false };
    let alert = NSAlert::new(main);
    alert.setAlertStyle(NSAlertStyle::Warning);
    alert.setMessageText(&NSString::from_str(title));
    alert.setInformativeText(&NSString::from_str(text));
    // Return does nothing, so typing when the question appears cannot allow it; Esc refuses.
    let allow = alert.addButtonWithTitle(&NSString::from_str(ALLOW));
    allow.setKeyEquivalent(&NSString::from_str(""));
    let refuse = alert.addButtonWithTitle(&NSString::from_str(refuse));
    refuse.setKeyEquivalent(&NSString::from_str("\u{1b}"));
    // macOS gives a button named Don't Save ⌘D, and its ⌘ would stay on Esc.
    refuse.setKeyEquivalentModifierMask(NSEventModifierFlags::empty());
    alert.window().setInitialFirstResponder(Some(&refuse));
    alert.runModal() == NSAlertFirstButtonReturn
}

#[cfg(not(target_os = "macos"))]
fn show(window: &tauri::WebviewWindow, title: String, text: String, refuse: &'static str) -> bool {
    use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
    window.dialog().message(text).title(title).parent(window)
        .buttons(MessageDialogButtons::OkCancelCustom(ALLOW.into(), refuse.into()))
        .blocking_show()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::{Path, PathBuf};

    fn question(saving: bool, until_quit: bool) -> Question {
        Question { title: "Save changes to this file?".into(), path: PathBuf::from("/Users/me/Documents/budget.md"), saving, until_quit }
    }

    #[test]
    fn the_text_names_the_place_and_how_long_allow_lasts() {
        let home = Some(Path::new("/Users/me"));
        assert_eq!(details(&question(true, false), home), "It is outside the files and folders you opened in BugText.\n\n~/Documents/budget.md");
        assert!(details(&question(false, true), home).ends_with("~/Documents/budget.md\n\nAllow lasts until you quit BugText."));
        assert_eq!(refuse_label(&question(true, false)), "Don\u{2019}t Save");
        assert_eq!(refuse_label(&question(false, false)), "Don\u{2019}t Allow");
    }
}
