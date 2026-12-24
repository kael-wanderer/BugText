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
mod path_grants;
mod path_question;
mod pickers;
mod mcp_protocol;
mod mcp_write;
mod mcp_server;
mod menu;
mod spell;
mod native_windows;
mod window_router;
mod window_quit;
mod window_sessions;
mod tab_transfer;
mod presenter;
mod present_keys;
mod pdf_drafts;
mod pdf_annotations;
mod preview;
mod recent_folders;
mod recovery;
mod sandbox;
mod secret_file;
mod secrets;
mod secure_enclave;
mod templates;
mod review_model;
mod review_store;
mod workflow_store;
mod import_files;
mod import_web;
mod update_feed;

use std::collections::HashMap;
use tauri::{Emitter, Manager};


pub fn mcp_bridge_main() -> i32 {
    mcp_bridge::mcp_bridge_main()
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
    recovery::mark_started();
    tauri::Builder::default()
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(files::SearchRequests::default())
        .manage(ai::AIState::default())
        .manage(git_run::GitRuns::default())
        .manage(git_repo::RepoLocks::default())
        .manage(window_router::WindowRouting::default())
        .manage(window_quit::QuitState::default())
        .manage(tab_transfer::Transfers::default())
        .manage(window_router::SessionHandoffs::default())
        .manage(window_sessions::SessionStore::default())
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
            path_grants::init(&app.path().app_config_dir()?);
            secrets::init(&app.path().app_config_dir()?);
            window_router::set_initial_paths(app.handle(), std::env::args_os().skip(1)
                .filter(|arg| !arg.to_string_lossy().starts_with('-')).map(std::path::PathBuf::from).collect());
            let m = menu::build(app.handle())?;
            app.set_menu(m)?;
            macos_dock::install(app.handle());
            #[cfg(target_os = "macos")]
            window_quit::install(app.handle());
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
            if let tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) = event {
                path_grants::chosen(paths);
            }
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window_router::is_ready(window.app_handle(), window.label()) {
                    api.prevent_close();
                    let _ = window.emit_to(window.label(), "bugtext://close-document", ());
                }
            }
            if matches!(event, tauri::WindowEvent::Focused(true)) {
                native_windows::remember_focus(window.app_handle(), window.label());
                window_router::focused(window.app_handle(), window.label());
            }
            if matches!(event, tauri::WindowEvent::Destroyed) {
                window_router::destroyed(window.app_handle(), window.label());
                window_quit::destroyed(window.app_handle(), window.label());
                tab_transfer::destroyed(window.app_handle(), window.label());
                recent_folders::release_window(window.app_handle(), window.label());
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
            review_store::review_unexpect,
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
            files::write_settings_file,
            path_grants::path_grants_seed,
            pickers::pick_open,
            pickers::pick_folder,
            pickers::pick_save,
            files::write_file_atomic,
            files::save_bytes,
            files::same_file,
            files::backup_file,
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
            recovery::recovery_set_aside_draft,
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
            window_router::window_launch,
            window_sessions::window_sessions_read,
            window_sessions::window_session_save,
            window_sessions::window_session_remove,
            window_sessions::window_session_migrate,
            tab_transfer::transfer_offer,
            window_router::transfer_windows,
            window_router::transfer_new_simple,
            window_router::transfer_destination_ready,
            tab_transfer::transfer_inspect,
            tab_transfer::transfer_prepare,
            tab_transfer::transfer_commit,
            tab_transfer::transfer_take,
            tab_transfer::transfer_installed,
            tab_transfer::transfer_state,
            window_quit::window_quit_ack,
            window_quit::finish_document_close,
            window_router::open_session_window,
            window_router::take_window_session,
            window_router::window_ready,
            window_router::window_start,
            window_router::window_claim_document,
            window_router::document_owned_elsewhere,
            window_router::window_finish_document,
            window_router::window_next_open,
            window_router::window_ack_open,
            window_router::window_report_paths,
            window_router::window_open_preference,
            window_router::route_open_paths,
            window_router::route_dropped_folders,
            sync_view_menu,
            set_accelerators,
            window_fullscreen_toggle,
            window_tile,
            native_windows::new_window,
            pinned_workspaces::set_pinned_workspaces,
            recent_folders::set_recent_folders,
            recent_folders::take_window_folder,
            recent_folders::finish_window_folder,
            workspaces::read_workspaces,
            workspaces::write_workspaces,
            workspaces::workspace_claim,
            workspaces::workspace_release,
            workspaces::workspace_owner,
            workspaces::workspace_folder_owner,
            workspaces::workspace_focus,
            workspaces::workspace_open_window,
            workspaces::take_window_workspace,
        ])
        .build(tauri::generate_context!())
        .expect("error while building BugText")
        .run(|app, event| {
            if matches!(event, tauri::RunEvent::MainEventsCleared) {
                window_router::initial_events_delivered(app);
            }
            if let tauri::RunEvent::ExitRequested { api, .. } = &event {
                if window_quit::intercept(app, window_router::quit_labels(app)) {
                    api.prevent_exit();
                    return;
                }
            }
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = event {
                window_router::opened(app, urls.into_iter().filter_map(|url| url.to_file_path().ok()).collect());
            }
        });
}
