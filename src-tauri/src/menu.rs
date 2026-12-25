use tauri::menu::{
    AboutMetadata, CheckMenuItem, CheckMenuItemBuilder, IsMenuItem, Menu, MenuBuilder, MenuItem,
    MenuItemBuilder, Submenu, SubmenuBuilder,
};
use tauri::{AppHandle, Runtime};

pub const FONT_OPTIONS: &[(&str, &str)] = &[
    ("System", ""),
    ("Inter", "Inter"),
    ("Georgia", "Georgia"),
    ("Merriweather", "Merriweather"),
    ("JetBrains Mono", "JetBrains Mono"),
    ("Iosevka Nerd Font Mono", "Iosevka Nerd Font Mono"),
];

pub const SIZE_OPTIONS: &[u32] = &[12, 14, 16, 18, 20, 24];

pub const THEME_OPTIONS: &[(&str, &str)] = &[
    ("System", "system"),
    ("Dark (BugText)", "dark"),
    ("Workbench", "workbench"),
    ("Catppuccin Mocha", "catppuccin-mocha"),
    ("Everforest Dark", "everforest-dark"),
    ("Nord", "nord"),
    ("Dracula", "dracula"),
    ("Tokyo Night", "tokyo-night"),
    ("Solarized Dark", "solarized-dark"),
    ("One Dark", "one-dark"),
    ("Monokai", "monokai"),
    ("Gruvbox Dark", "gruvbox-dark"),
    ("Light", "light"),
    ("Catppuccin Latte", "catppuccin-latte"),
    ("Rosé Pine Dawn", "rose-pine-dawn"),
    ("Gruvbox Light", "gruvbox-light"),
    ("Solarized Light", "solarized-light"),
    ("One Light", "one-light"),
    ("GitHub Light", "github-light"),
    ("Tokyo Night Day", "tokyo-night-day"),
    ("Everforest Light", "everforest-light"),
    ("Ayu Light", "ayu-light"),
];

fn check_submenu<R: Runtime>(
    app: &AppHandle<R>,
    title: &str,
    items: &[CheckMenuItem<R>],
) -> tauri::Result<Submenu<R>> {
    let refs: Vec<&dyn IsMenuItem<R>> = items.iter().map(|i| i as &dyn IsMenuItem<R>).collect();
    SubmenuBuilder::new(app, title).items(&refs).build()
}

pub fn build<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let default_markdown =
        MenuItemBuilder::with_id("default.markdown", "As Markdown Editor").build(app)?;
    let default_pdf = MenuItemBuilder::with_id("default.pdf", "As PDF Reader").build(app)?;
    let default_menu = SubmenuBuilder::new(app, "Set BugText as Default")
        .items(&[&default_markdown, &default_pdf])
        .build()?;

    let settings_item = MenuItemBuilder::with_id("app.settings", "Settings\u{2026}")
        .accelerator("CmdOrCtrl+,")
        .build(app)?;

    let app_menu = SubmenuBuilder::new(app, "BugText")
        .about(Some(AboutMetadata {
            name: Some("BugText".into()),
            version: Some(env!("CARGO_PKG_VERSION").into()),
            // Shown in parentheses after the version.
            short_version: option_env!("BUGTEXT_BUILD").map(Into::into),
            comments: Some("A fast, lightweight markdown editor".into()),
            ..Default::default()
        }))
        .separator()
        .item(&settings_item)
        .separator()
        .item(&default_menu)
        .separator()
        .services()
        .separator()
        .hide()
        .hide_others()
        .show_all()
        .separator()
        .quit()
        .build()?;

    let new = MenuItemBuilder::with_id("file.new", "New File")
        .accelerator("CmdOrCtrl+N")
        .build(app)?;
    let new_tab = MenuItemBuilder::with_id("file.new_tab", "New Tab")
        .accelerator("CmdOrCtrl+T")
        .build(app)?;
    let new_window = MenuItemBuilder::with_id("file.new_window", "New Window")
        .accelerator("CmdOrCtrl+Shift+N")
        .build(app)?;
    let new_from_template =
        MenuItemBuilder::with_id("file.new_from_template", "New from Template…")
            .accelerator("CmdOrCtrl+Alt+N")
            .build(app)?;
    let quick_note = MenuItemBuilder::with_id("file.quick_note", "Quick Note…")
        .accelerator("Ctrl+Cmd+N")
        .build(app)?;
    let new_typed_note = MenuItemBuilder::with_id("file.new_typed_note", "New Typed Note…").build(app)?;
    let apply_note_type = MenuItemBuilder::with_id("file.apply_note_type", "Apply Note Type…").build(app)?;
    let mark_superseded = MenuItemBuilder::with_id("file.mark_superseded", "Mark as Superseded By…").build(app)?;
    let daily_note = MenuItemBuilder::with_id("file.daily_note", "Open Daily Note").build(app)?;
    let open = MenuItemBuilder::with_id("file.open", "Open File…")
        .accelerator("CmdOrCtrl+O")
        .build(app)?;
    let open_folder = MenuItemBuilder::with_id("file.open_folder", "Open Folder…")
        .accelerator("CmdOrCtrl+Shift+O")
        .build(app)?;
    let save = MenuItemBuilder::with_id("file.save", "Save")
        .accelerator("CmdOrCtrl+S")
        .build(app)?;
    let save_as = MenuItemBuilder::with_id("file.save_as", "Save As…")
        .accelerator("CmdOrCtrl+Shift+S")
        .build(app)?;
    let switch_workspace = MenuItemBuilder::with_id("file.switch_workspace", "Switch Workspace…")
        .accelerator("Ctrl+Cmd+O")
        .build(app)?;
    let save_workspace = MenuItemBuilder::with_id("file.save_workspace", "Save Workspace As…").build(app)?;
    let close_workspace = MenuItemBuilder::with_id("file.close_workspace", "Close Workspace").build(app)?;
    let workspaces = SubmenuBuilder::with_id(app, "workspaces", "Workspaces")
        .items(&[&switch_workspace, &save_workspace, &close_workspace])
        .build()?;
    let recover = MenuItemBuilder::with_id("file.recover", "Recover Unsaved Documents…").build(app)?;
    let organize_pdf = MenuItemBuilder::with_id("pdf.organize_pages", "Organize PDF Pages…").build(app)?;
    let close = MenuItemBuilder::with_id("file.close", "Close Tab")
        .accelerator("CmdOrCtrl+W")
        .build(app)?;
    let export_document_pdf = MenuItemBuilder::with_id("export.document.pdf", "PDF…").build(app)?;
    let export_document_docx =
        MenuItemBuilder::with_id("export.document.docx", "Word (DOCX)…").build(app)?;
    let export_document = SubmenuBuilder::new(app, "Document")
        .items(&[&export_document_pdf, &export_document_docx])
        .build()?;
    let export_image_png = MenuItemBuilder::with_id("export.image.png", "PNG Image…").build(app)?;
    let export_image_svg = MenuItemBuilder::with_id("export.image.svg", "SVG Image…").build(app)?;
    let export_image = SubmenuBuilder::new(app, "Image")
        .items(&[&export_image_png, &export_image_svg])
        .build()?;
    let export_combine = MenuItemBuilder::with_id("export.combine", "Combine Notes…").build(app)?;
    let export = SubmenuBuilder::new(app, "Export")
        .item(&export_document)
        .item(&export_image)
        .separator()
        .item(&export_combine)
        .build()?;
    let import_web = MenuItemBuilder::with_id("file.import_web", "Web Page…").build(app)?;
    let import_word = MenuItemBuilder::with_id("file.import_word", "Word Document…").build(app)?;
    let import_csv = MenuItemBuilder::with_id("file.import_csv", "CSV…").build(app)?;
    let import = SubmenuBuilder::new(app, "Import")
        .items(&[&import_web, &import_word, &import_csv])
        .build()?;
    // App-scoped shortcuts are dispatched by the webview, including Option letters.
    let add_bookmark = MenuItemBuilder::with_id("file.add_bookmark", "Add Bookmark").build(app)?;
    let show_bookmarks = MenuItemBuilder::with_id("file.show_bookmarks", "Show Bookmarks").build(app)?;
    let go_back = MenuItemBuilder::with_id("go.back", "Go Back").build(app)?;
    let go_forward = MenuItemBuilder::with_id("go.forward", "Go Forward").build(app)?;
    let go_menu = SubmenuBuilder::new(app, "Go")
        .items(&[&go_back, &go_forward])
        .build()?;
    let file_menu = SubmenuBuilder::new(app, "File")
        .item(&new)
        .item(&new_tab)
        .item(&new_window)
        .item(&new_from_template)
        .item(&quick_note)
        .item(&new_typed_note)
        .item(&apply_note_type)
        .item(&mark_superseded)
        .item(&daily_note)
        .separator()
        .item(&open)
        .item(&open_folder)
        .item(&workspaces)
        .separator()
        .item(&save)
        .item(&save_as)
        .item(&recover)
        .item(&add_bookmark)
        .item(&show_bookmarks)
        .item(&export)
        .item(&import)
        .item(&organize_pdf)
        .separator()
        .item(&close)
        .build()?;

    let insert_note_link = MenuItemBuilder::with_id("edit.insert_note_link", "Insert Link to Note…").accelerator("CmdOrCtrl+Alt+L").build(app)?;
    let insert_citation = MenuItemBuilder::with_id("edit.insert_citation", "Insert Citation…").accelerator("CmdOrCtrl+Alt+K").build(app)?;
    let open_link = MenuItemBuilder::with_id("edit.open_link", "Open Link").build(app)?;
    let paste_plain = MenuItemBuilder::with_id("edit.paste_plain", "Paste as Plain Text")
        .accelerator("CmdOrCtrl+Alt+Shift+V")
        .build(app)?;
    let toggle_task = MenuItemBuilder::with_id("edit.toggle_task", "Toggle Task")
        .accelerator("CmdOrCtrl+Shift+X")
        .build(app)?;
    let extract_note = MenuItemBuilder::with_id("edit.extract_note", "Extract Selection to Note…").build(app)?;
    let show_tasks = MenuItemBuilder::with_id("edit.show_tasks", "Tasks in Folder…").build(app)?;
    let capture_excerpt = MenuItemBuilder::with_id("edit.capture_excerpt", "Save Excerpt…")
        .accelerator("CmdOrCtrl+Shift+E")
        .build(app)?;
    let capture_task = MenuItemBuilder::with_id("edit.capture_task", "Task from Selection…").build(app)?;
    let writing_goal = MenuItemBuilder::with_id("edit.writing_goal", "Set Writing Goal…").build(app)?;
    let table_item = |id: &str, label: &str| MenuItemBuilder::with_id(id, label).build(app);
    let align_menu = SubmenuBuilder::new(app, "Align Column")
        .item(&table_item("table.align_left", "Align Column Left")?)
        .item(&table_item("table.align_center", "Align Column Center")?)
        .item(&table_item("table.align_right", "Align Column Right")?)
        .item(&table_item("table.align_none", "Remove Column Alignment")?)
        .build()?;
    let table_menu = SubmenuBuilder::new(app, "Table")
        .item(&table_item("table.row_above", "Insert Row Above")?)
        .item(
            &MenuItemBuilder::with_id("table.row_below", "Insert Row Below")
                .accelerator("CmdOrCtrl+Enter")
                .build(app)?,
        )
        .item(&table_item("table.col_left", "Insert Column Left")?)
        .item(&table_item("table.col_right", "Insert Column Right")?)
        .separator()
        .item(&table_item("table.delete_row", "Delete Row")?)
        .item(&table_item("table.delete_col", "Delete Column")?)
        .separator()
        .item(&align_menu)
        .item(&table_item("table.format", "Format Table")?)
        .separator()
        .item(&table_item("table.delete", "Delete Table")?)
        .build()?;
    let spell_check = CheckMenuItemBuilder::with_id("edit.spell_check", "Check Spelling While Typing").checked(true).build(app)?;
    let edit_menu = SubmenuBuilder::new(app, "Edit")
        .undo()
        .redo()
        .separator()
        .cut()
        .copy()
        .paste()
        .item(&paste_plain)
        .item(&open_link)
        .item(&insert_note_link)
        .item(&insert_citation)
        .select_all()
        .separator()
        .item(&toggle_task)
        .item(&extract_note)
        .item(&capture_excerpt)
        .item(&capture_task)
        .item(&show_tasks)
        .item(&writing_goal)
        .item(&table_menu)
        .separator()
        .item(&spell_check)
        .build()?;

    let toggle_explorer = MenuItemBuilder::with_id("view.toggle_explorer", "Show/Hide Explorer")
        .accelerator("CmdOrCtrl+B")
        .build(app)?;
    let links_panel = MenuItemBuilder::with_id("view.links_panel", "Links").accelerator("CmdOrCtrl+Alt+Shift+O").build(app)?;
    let filter_panel = MenuItemBuilder::with_id("view.filter_panel", "Filter").accelerator("CmdOrCtrl+Alt+Shift+F").build(app)?;
    let source_control = MenuItemBuilder::with_id("view.source_control", "Source Control").accelerator("Ctrl+Shift+G").build(app)?;
    let outline = MenuItemBuilder::with_id("view.outline", "Outline").accelerator("CmdOrCtrl+Alt+O").build(app)?;
    let review_show = MenuItemBuilder::with_id("review.show", "Show Review Queue").build(app)?;
    let project_overview = MenuItemBuilder::with_id("view.project_overview", "Project Overview").build(app)?;
    let review_mark = MenuItemBuilder::with_id("review.mark_reviewed", "Mark as Reviewed").build(app)?;
    // The menu library reads a single "&" as an access key.
    let review_next_note = MenuItemBuilder::with_id("review.next_note", "Review && Next").build(app)?;
    let review_return = MenuItemBuilder::with_id("review.return", "Return to Work").build(app)?;
    let review_next = MenuItemBuilder::with_id("review.next_change", "Next Change").build(app)?;
    let review_previous = MenuItemBuilder::with_id("review.previous_change", "Previous Change").build(app)?;
    let status_bar = CheckMenuItemBuilder::with_id("view.status_bar", "Show Status Bar").checked(true).build(app)?;
    let focus_mode = CheckMenuItemBuilder::with_id("view.focus_mode", "Focus Mode").accelerator("Ctrl+Cmd+Z").build(app)?;
    let companion_note = MenuItemBuilder::with_id("view.companion_note", "Open Notes").build(app)?;
    let present = MenuItemBuilder::with_id("view.present", "Present").accelerator("CmdOrCtrl+Shift+P").build(app)?;
    let present_here = MenuItemBuilder::with_id("view.present_here", "Present from Current Slide").accelerator("CmdOrCtrl+Alt+Shift+P").build(app)?;
    let typewriter = CheckMenuItemBuilder::with_id("view.typewriter", "Typewriter Scrolling").accelerator("CmdOrCtrl+Alt+T").build(app)?;
    let sync_scroll = CheckMenuItemBuilder::with_id("view.sync_scroll", "Sync Scroll").build(app)?;
    let toggle_preview = MenuItemBuilder::with_id("view.toggle_preview", "Show/Hide Preview")
        .accelerator("CmdOrCtrl+P")
        .build(app)?;
    let reading = MenuItemBuilder::with_id("view.reading", "Reading View")
        .accelerator("CmdOrCtrl+E")
        .build(app)?;
    let toggle_lines =
        MenuItemBuilder::with_id("view.toggle_lines", "Show/Hide Line Numbers").build(app)?;
    let live_preview = CheckMenuItemBuilder::with_id("view.live_preview", "Live Preview").build(app)?;
    let keymap = MenuItemBuilder::with_id("view.keymap", "Keyboard Shortcuts…").build(app)?;

    let wrap_off = CheckMenuItemBuilder::with_id("view.wrap.off", "Off").build(app)?;
    let wrap_window = CheckMenuItemBuilder::with_id("view.wrap.window", "Window Width")
        .checked(true)
        .build(app)?;
    let wrap_guide = CheckMenuItemBuilder::with_id("view.wrap.guide", "Page Guide").build(app)?;
    let wrap_menu = SubmenuBuilder::new(app, "Soft Wrap")
        .items(&[&wrap_off, &wrap_window, &wrap_guide])
        .build()?;

    let zoom_in = MenuItemBuilder::with_id("view.zoom_in", "Zoom In")
        .accelerator("CmdOrCtrl+=")
        .build(app)?;
    let zoom_out = MenuItemBuilder::with_id("view.zoom_out", "Zoom Out")
        .accelerator("CmdOrCtrl+-")
        .build(app)?;
    let zoom_reset = MenuItemBuilder::with_id("view.zoom_reset", "Reset Zoom")
        .accelerator("CmdOrCtrl+0")
        .build(app)?;

    let mut font_items = Vec::new();
    for (label, value) in FONT_OPTIONS {
        font_items.push(
            CheckMenuItemBuilder::with_id(format!("view.font.{value}"), *label)
                .checked(value.is_empty())
                .build(app)?,
        );
    }
    let font_menu = check_submenu(app, "Font", &font_items)?;

    let mut size_items = Vec::new();
    for n in SIZE_OPTIONS {
        size_items.push(
            CheckMenuItemBuilder::with_id(format!("view.size.{n}"), n.to_string()).build(app)?,
        );
    }
    let size_menu = check_submenu(app, "Text Size", &size_items)?;

    let mut explorer_size_items = Vec::new();
    for n in SIZE_OPTIONS {
        explorer_size_items.push(
            CheckMenuItemBuilder::with_id(format!("view.explorer_size.{n}"), n.to_string())
                .build(app)?,
        );
    }
    let explorer_size_menu = check_submenu(app, "Explorer Text Size", &explorer_size_items)?;

    let mut theme_items = Vec::new();
    for (label, value) in THEME_OPTIONS {
        theme_items.push(
            CheckMenuItemBuilder::with_id(format!("view.theme.{value}"), *label)
                .checked(*value == "dark")
                .build(app)?,
        );
    }
    let theme_menu = check_submenu(app, "Theme", &theme_items)?;

    let view_menu = SubmenuBuilder::new(app, "View")
        .item(&toggle_explorer)
        .item(&outline)
        .item(&source_control)
        .item(&review_show)
        .item(&project_overview)
        .item(&review_mark)
        .item(&review_next_note)
        .item(&review_return)
        .item(&review_next)
        .item(&review_previous)
        .item(&links_panel)
        .item(&filter_panel)
        .item(&sync_scroll)
        .item(&status_bar)
        .item(&focus_mode)
        .item(&companion_note)
        .item(&present)
        .item(&present_here)
        .item(&typewriter)
        .item(&toggle_preview)
        .item(&reading)
        .item(&live_preview)
        .item(&toggle_lines)
        .item(&wrap_menu)
        .separator()
        .item(&zoom_in)
        .item(&zoom_out)
        .item(&zoom_reset)
        .separator()
        .item(&keymap)
        .item(&font_menu)
        .item(&size_menu)
        .item(&explorer_size_menu)
        .item(&theme_menu)
        .build()?;

    let fullscreen = MenuItemBuilder::with_id("window.fullscreen", "Enter Full Screen")
        .accelerator("Ctrl+Cmd+F")
        .build(app)?;
    let left_half = MenuItemBuilder::with_id("window.left_half", "Move to Left Half").build(app)?;
    let right_half =
        MenuItemBuilder::with_id("window.right_half", "Move to Right Half").build(app)?;
    let window_menu = SubmenuBuilder::new(app, "Window")
        .item(&fullscreen)
        .item(&left_half)
        .item(&right_half)
        .separator()
        .minimize()
        .build()?;

    let help = MenuItemBuilder::with_id("help.guide", "BugText Help").build(app)?;
    let online_guide =
        MenuItemBuilder::with_id("help.online_guide", "BugText Guide Online").build(app)?;
    let check_updates =
        MenuItemBuilder::with_id("help.check_updates", "Check for Updates…").build(app)?;
    let automatic_updates =
        CheckMenuItemBuilder::with_id("help.automatic_updates", "Automatically Check for Updates")
            .build(app)?;
    let help_menu = SubmenuBuilder::new(app, "Help")
        .item(&help)
        .item(&online_guide)
        .separator()
        .item(&check_updates)
        .item(&automatic_updates)
        .build()?;

    MenuBuilder::new(app)
        .items(&[
            &app_menu,
            &file_menu,
            &edit_menu,
            &view_menu,
            &go_menu,
            &window_menu,
            &help_menu,
        ])
        .build()
}

/// Find a check menu item anywhere in the menu tree by id.
pub fn find_check_item<R: Runtime>(app: &AppHandle<R>, id: &str) -> Option<CheckMenuItem<R>> {
    let menu = app.menu()?;
    for kind in menu.items().ok()? {
        if let Some(sub) = kind.as_submenu() {
            if let Some(found) = find_in_submenu(sub, id) {
                return Some(found);
            }
        }
    }
    None
}

/// Find a normal (non-check) menu item anywhere in the menu tree by id.
pub fn find_normal_item<R: Runtime>(app: &AppHandle<R>, id: &str) -> Option<MenuItem<R>> {
    let menu = app.menu()?;
    for kind in menu.items().ok()? {
        if let Some(sub) = kind.as_submenu() {
            if let Some(found) = find_normal_in_submenu(sub, id) {
                return Some(found);
            }
        }
    }
    None
}

fn find_normal_in_submenu<R: Runtime>(sub: &Submenu<R>, id: &str) -> Option<MenuItem<R>> {
    for kind in sub.items().ok()? {
        if let Some(item) = kind.as_menuitem() {
            if item.id().0.as_str() == id {
                return Some(item.clone());
            }
        }
        if let Some(inner) = kind.as_submenu() {
            if let Some(found) = find_normal_in_submenu(inner, id) {
                return Some(found);
            }
        }
    }
    None
}

fn find_in_submenu<R: Runtime>(sub: &Submenu<R>, id: &str) -> Option<CheckMenuItem<R>> {
    for kind in sub.items().ok()? {
        if let Some(item) = kind.as_check_menuitem() {
            if item.id().0.as_str() == id {
                return Some(item.clone());
            }
        }
        if let Some(inner) = kind.as_submenu() {
            if let Some(found) = find_in_submenu(inner, id) {
                return Some(found);
            }
        }
    }
    None
}
