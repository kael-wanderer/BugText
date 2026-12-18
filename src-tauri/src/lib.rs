mod git_action;
mod quick_note_anywhere;
mod git;
mod export_presets;
mod conversations;
mod workspaces;
mod pinned_workspaces;
mod ai;
mod git_run;
mod git_args;
mod git_status;
mod git_repo;
mod git_locate;
mod git_redact;
mod git_errors;
mod assets;
mod cli_args;
mod cli_scan;
mod defaults;
mod dock_icon;
mod citations;
mod export;
mod files;
mod replace;
mod links;
mod macos_dock;
mod mcp_bridge;
mod mcp_clients;
mod mcp_error;
mod mcp_list;
mod mcp_paths;
mod mcp_protocol;
mod mcp_write;
mod mcp_server;
mod menu;
mod spell;
mod native_windows;
mod presenter;
mod present_keys;
mod pdf_drafts;
mod pdf_annotations;
mod preview;
mod recent_folders;
mod recovery;
mod sandbox;
mod secrets;
mod templates;
mod review_model;
mod review_store;
mod workflow_store;
mod import_files;
mod import_web;
mod update_feed;

use std::collections::{HashMap, HashSet};
use std::sync::Mutex;
use tauri::{Emitter, Manager};

static QUIT_SAVE_STARTED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

pub fn mcp_bridge_main() -> i32 {
    mcp_bridge::mcp_bridge_main()
}

#[derive(Default)]
struct OpenPathState {
    inner: Mutex<OpenPathQueue>,
}

#[derive(Default)]
struct OpenPathQueue {
    ready_windows: HashSet<String>,
    pending: Vec<String>,
}

#[tauri::command]
fn take_open_paths(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, OpenPathState>,
) -> Vec<String> {
    let mut queue = state.inner.lock().expect("open-path state poisoned");
    queue.ready_windows.insert(window.label().to_string());
    if window.label() == "main" {
        std::mem::take(&mut queue.pending)
    } else {
        Vec::new()
    }
}

fn dispatch_open_path(app: &tauri::AppHandle, path: String) {
    let state = app.state::<OpenPathState>();
    let mut queue = state.inner.lock().expect("open-path state poisoned");
    let target = native_windows::focused_window(app)
        .filter(|window| queue.ready_windows.contains(window.label()))
        .or_else(|| {
            queue
                .ready_windows
                .contains("main")
                .then(|| app.get_webview_window("main"))
                .flatten()
        });
    if let Some(window) = target {
        let label = window.label().to_string();
        drop(queue);
        let _ = window.emit_to(label.as_str(), "open-path", path);
    } else {
        queue.pending.push(path);
    }
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn sync_view_menu(
    app: tauri::AppHandle,
    wrap: String,
    theme: String,
    font: String,
    size: u32,
    explorer_size: u32,
    automatic_updates: bool,
    sync_scroll: bool,
    show_status_bar: bool,
    typewriter: bool,
    spell_check: bool,
    live_preview: bool,
    focus_mode: bool,
) {
    let set = |id: String, on: bool| {
        if let Some(item) = menu::find_check_item(&app, &id) {
            let _ = item.set_checked(on);
        }
    };
    for mode in ["off", "window", "guide"] {
        set(format!("view.wrap.{mode}"), mode == wrap);
    }
    for (_, value) in menu::THEME_OPTIONS {
        set(format!("view.theme.{value}"), *value == theme);
    }
    for (_, value) in menu::FONT_OPTIONS {
        set(format!("view.font.{value}"), *value == font);
    }
    for n in menu::SIZE_OPTIONS {
        set(format!("view.size.{n}"), *n == size);
    }
    for n in menu::SIZE_OPTIONS {
        set(format!("view.explorer_size.{n}"), *n == explorer_size);
    }
    set("help.automatic_updates".into(), automatic_updates);
    set("view.sync_scroll".into(), sync_scroll);
    set("view.status_bar".into(), show_status_bar);
    set("view.typewriter".into(), typewriter);
    set("edit.spell_check".into(), spell_check);
    set("view.live_preview".into(), live_preview);
    set("view.focus_mode".into(), focus_mode);
}

#[tauri::command]
fn set_accelerators(app: tauri::AppHandle, accelerators: HashMap<String, String>) {
    for (id, accel) in accelerators {
        let value: Option<String> = if accel.is_empty() { None } else { Some(accel) };
        if let Some(item) = menu::find_normal_item(&app, &id) {
            let _ = item.set_accelerator(value);
        } else if let Some(item) = menu::find_check_item(&app, &id) {
            let _ = item.set_accelerator(value);
        }
    }
}

#[tauri::command]
fn window_fullscreen_toggle(window: tauri::Window) {
    let current = window.is_fullscreen().unwrap_or(false);
    let _ = window.set_fullscreen(!current);
}

#[tauri::command]
fn window_tile(window: tauri::Window, side: String) {
    let Ok(Some(monitor)) = window.current_monitor() else {
        return;
    };
    let pos = monitor.position();
    let size = monitor.size();
    let half_w = size.width / 2;
    let x = if side == "right" {
        pos.x + half_w as i32
    } else {
        pos.x
    };
    let _ = window.set_fullscreen(false);
    let _ = window.set_position(tauri::PhysicalPosition::new(x, pos.y));
    let _ = window.set_size(tauri::PhysicalSize::new(half_w, size.height));
}

/// The build number (`bundle.macOS.bundleVersion`) shown beside the version.
#[tauri::command]
fn app_build() -> Option<&'static str> {
    option_env!("BUGTEXT_BUILD")
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(files::SearchRequests::default())
        .manage(ai::AIState::default())
        .manage(git_run::GitRuns::default())
        .manage(git_repo::RepoLocks::default())
        .manage(OpenPathState::default())
        .manage(mcp_server::McpState::default())
        .manage(native_windows::FocusedWindowState::default())
        .manage(presenter::PresenterOwner::default())
        .manage(workspaces::WorkspaceState::default())
        .manage(pinned_workspaces::PinnedState::default())
        .manage(recent_folders::RecentFoldersState::default())
        .manage(quick_note_anywhere::QuickNoteState::default())
        .manage(preview::PreviewRoots::default())
        .manage(preview::PreviewDocs::default())
        .manage(workflow_store::WorkflowStoreState::default())
        .register_uri_scheme_protocol("preview", |ctx, request| {
            preview::respond(ctx.app_handle(), request)
        })
        .setup(|app| {
            let m = menu::build(app.handle())?;
            app.set_menu(m)?;
            macos_dock::install(app.handle());
            Ok(())
        })
        .on_menu_event(|app, event| {
            let id = event.id().0.as_str();
            if id == "view.new_window" || id == "file.new_window" {
                let _ = native_windows::create(app, None);
                return;
            }
            if let Some(window) = native_windows::focused_window(app) {
                let label = window.label().to_string();
                let _ = window.emit_to(label.as_str(), "menu", id);
            }
        })
        .on_window_event(|window, event| {
            if window.label() == quick_note_anywhere::PANEL {
                // Clicking another app or window closes the panel; that app keeps focus.
                if matches!(event, tauri::WindowEvent::Focused(false)) {
                    quick_note_anywhere::close_panel(window.app_handle(), false);
                }
                return;
            }
            if window.label() == "presenter" {
                if matches!(event, tauri::WindowEvent::CloseRequested { .. }) {
                    let owner = window.app_handle().state::<presenter::PresenterOwner>();
                    let label = owner.0.lock().ok().and_then(|v| v.clone());
                    let bounds = window.app_handle().get_webview_window("presenter").and_then(|w| presenter::logical_bounds(&w));
                    if let (Some(label), Some(bounds)) = (label, bounds) {
                        let _ = window.emit_to(label, "bugtext://presenter-command", serde_json::json!({ "closed": bounds }));
                    }
                }
                return;
            }
            if matches!(event, tauri::WindowEvent::Focused(true)) {
                native_windows::remember_focus(window.app_handle(), window.label());
            }
            if matches!(event, tauri::WindowEvent::Destroyed) {
                let _ = presenter::close_presenter_window(window.app_handle().clone(), window.label().to_string());
                if let Some(state) = window.app_handle().try_state::<workspaces::WorkspaceState>() {
                    workspaces::release_window(&state, window.label());
                }
                if let Some(state) = window.app_handle().try_state::<mcp_server::McpState>() {
                    mcp_server::drop_window(&state, window.label());
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            presenter::open_presenter_window,
            presenter::close_presenter_window,
            present_keys::present_escape_capture,
            present_keys::present_refocus,
            spell::spell_check,
            spell::spell_suggest,
            spell::spell_ignore,
            spell::spell_learn,
            git_action::git_action,
            git::git_repo,
            git::git_status,
            git::git_diff,
            git_locate::git_diagnostics,
            git_run::git_cancel,
            workflow_store::read_workflow_store,
            review_store::review_scan,
            review_store::review_mark,
            review_store::review_expect,
            review_store::review_base,
            review_store::review_reset,
            review_store::review_close,
            review_store::review_open,
            workflow_store::write_workflow_store,
            import_files::import_html_to_markdown,
            import_files::import_probe,
            import_files::import_read_csv,
            import_files::import_copy_original,
            import_files::import_word,
            import_web::import_fetch_page,
            update_feed::update_feed_fetch,
            app_build,
            mcp_server::mcp_set_enabled,
            mcp_server::mcp_report_window,
            mcp_server::mcp_reply,
            mcp_write::mcp_write_note,
            mcp_write::mcp_create_note,
            quick_note_anywhere::quick_note_global_configure,
            quick_note_anywhere::quick_note_close,
            quick_note_anywhere::quick_note_target,
            quick_note_anywhere::quick_note_relay,
            quick_note_anywhere::quick_note_reply,
            quick_note_anywhere::quick_note_open_bugtext,
            mcp_server::mcp_status,
            mcp_clients::mcp_client_status,
            mcp_clients::mcp_register,
            mcp_clients::mcp_unregister,
            files::ai_models_cache_read,
            files::ai_models_cache_write,
            pdf_annotations::pdf_annotations_read,
            pdf_annotations::pdf_annotations_write,
            pdf_annotations::pdf_annotations_move,
            pdf_annotations::pdf_annotations_find_by_digest,
            pdf_annotations::pdf_annotations_forget,
            pdf_drafts::pdf_draft_read,
            pdf_drafts::pdf_draft_write,
            ai::ai_run,
            cli_scan::cli_scan,
            dock_icon::set_dock_icon,
            ai::ai_cancel,
            export::export_pdf,
            export::export_diagnostics,
            export::export_docx,
            export::export_pdf_html,
            export::export_docx_html,
            defaults::set_default_handler,
            defaults::open_default_apps_settings,
            secrets::set_secret,
            secrets::get_secret,
            secrets::has_secret,
            secrets::delete_secret,
            files::read_file,
            files::read_file_bytes,
            files::save_file,
            files::write_file_atomic,
            files::save_bytes,
            files::same_file,
            files::backup_file,
            files::get_initial_file,
            files::list_dir,
            files::create_file,
            files::create_dir,
            files::rename_path,
            files::delete_to_trash,
            files::duplicate_path,
            files::copy_into_folder,
            templates::templates_folder,
            templates::list_templates,
            templates::read_template,
            templates::create_template,
            templates::create_from_template,
            templates::append_note,
            assets::save_note_image,
            assets::copy_note_image,
            assets::copy_note_images,
            files::list_files_recursive,
            links::scan_note_links,
            links::create_link_note,
            links::scan_note_links_for,
            files::search_in_folder,
            files::search_cancel,
            replace::replace_preview,
            replace::replace_check_groups,
            files::get_settings,
            conversations::conversations_list,
            conversations::conversation_read,
            conversations::conversation_write,
            conversations::conversation_delete,
            conversations::conversation_restore,
            files::get_ai_settings,
            files::read_ai_actions,
            files::write_ai_actions,
            files::recipe_runs_read,
            files::recipe_runs_write,
            recovery::recovery_write_draft,
            recovery::recovery_clear_draft,
            recovery::recovery_list_drafts,
            recovery::recovery_discard_draft,
            recovery::recovery_list_discarded,
            recovery::recovery_restore_discarded,
            recovery::file_stat,
            recovery::recovery_save_snapshot,
            recovery::recovery_save_snapshot_labeled,
            recovery::recovery_save_snapshot_bytes_labeled,
            recovery::recovery_list_snapshots,
            recovery::recovery_read_snapshot,
            recovery::recovery_read_snapshot_bytes,
            recovery::recovery_delete_snapshots,
            preview::preview_allow,
            preview::preview_set_doc,
            take_open_paths,
            sync_view_menu,
            set_accelerators,
            window_fullscreen_toggle,
            window_tile,
            native_windows::new_window,
            pinned_workspaces::set_pinned_workspaces,
            recent_folders::set_recent_folders,
            recent_folders::take_window_folder,
            workspaces::read_workspaces,
            workspaces::write_workspaces,
            workspaces::workspace_claim,
            workspaces::workspace_release,
            workspaces::workspace_owner,
            workspaces::workspace_focus,
            workspaces::workspace_open_window,
            workspaces::take_window_workspace,
        ])
        .build(tauri::generate_context!())
        .expect("error while building BugText")
        .run(|app, event| {
            if let tauri::RunEvent::ExitRequested { api, .. } = &event {
                // Hold the first exit briefly so every window can save its session and workspace.
                if !QUIT_SAVE_STARTED.swap(true, std::sync::atomic::Ordering::SeqCst) {
                    api.prevent_exit();
                    let _ = app.emit("bugtext://before-quit", ());
                    let app = app.clone();
                    std::thread::spawn(move || {
                        std::thread::sleep(std::time::Duration::from_millis(400));
                        app.exit(0);
                    });
                    return;
                }
            }
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = event {
                for url in urls {
                    if let Ok(path) = url.to_file_path() {
                        // A folder (from `open -a BugText <folder>`) opens as a workspace, like
                        // the Dock's recent folders, instead of being read as a file.
                        match recent_folders::opened_folder(&path) {
                            Some(folder) => recent_folders::open_folder_window(app, folder),
                            None => dispatch_open_path(app, path.to_string_lossy().into_owned()),
                        }
                    }
                }
            }
        });
}
