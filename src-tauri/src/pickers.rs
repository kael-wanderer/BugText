//! The Open and Save panels. They run in Rust so the choice is recorded where page
//! content cannot reach it (path_grants.rs).
use crate::path_grants;
use serde::Deserialize;
use std::path::{Path, PathBuf};
use tauri_plugin_dialog::{DialogExt, FileDialogBuilder};

#[derive(Deserialize)]
pub struct Filter { name: String, extensions: Vec<String> }

/// What the chosen file is for. Only a document to work on may be written later.
#[derive(Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum OpenFor { Document, Read }

#[derive(Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum SaveFor { Document, Export }

fn panel(window: &tauri::WebviewWindow, filters: &[Filter]) -> FileDialogBuilder<tauri::Wry> {
    let mut panel = window.dialog().file().set_parent(window);
    for filter in filters {
        let extensions: Vec<&str> = filter.extensions.iter().map(String::as_str).collect();
        panel = panel.add_filter(&filter.name, &extensions);
    }
    panel
}

fn text(path: PathBuf) -> Result<String, String> {
    path.into_os_string().into_string().map_err(|_| "Unsupported file name".into())
}

/// The folder and file name a Save panel starts with; a bare name has no folder.
fn suggestion(default_path: &str) -> (Option<PathBuf>, Option<String>) {
    let path = Path::new(default_path);
    let folder = path.parent().filter(|parent| parent.is_absolute()).map(Path::to_path_buf);
    (folder, path.file_name().map(|name| name.to_string_lossy().into_owned()))
}

#[tauri::command]
pub async fn pick_open(window: tauri::WebviewWindow, filters: Vec<Filter>, multiple: bool, purpose: OpenFor) -> Result<Vec<String>, String> {
    let panel = panel(&window, &filters);
    let picked = if multiple { panel.blocking_pick_files().unwrap_or_default() } else { panel.blocking_pick_file().into_iter().collect() };
    let paths = picked.into_iter().map(|file| file.into_path().map_err(|error| error.to_string())).collect::<Result<Vec<_>, _>>()?;
    if purpose == OpenFor::Document { path_grants::chosen(&paths); }
    paths.into_iter().map(text).collect()
}

#[tauri::command]
pub async fn pick_folder(window: tauri::WebviewWindow) -> Result<Option<String>, String> {
    let Some(folder) = panel(&window, &[]).blocking_pick_folder() else { return Ok(None) };
    let folder = folder.into_path().map_err(|error| error.to_string())?;
    path_grants::chosen(std::slice::from_ref(&folder));
    text(folder).map(Some)
}

#[tauri::command]
pub async fn pick_save(window: tauri::WebviewWindow, filters: Vec<Filter>, default_path: Option<String>, purpose: SaveFor) -> Result<Option<String>, String> {
    let mut panel = panel(&window, &filters);
    let (folder, name) = default_path.as_deref().map(suggestion).unwrap_or_default();
    if let Some(folder) = folder { panel = panel.set_directory(folder); }
    if let Some(name) = name { panel = panel.set_file_name(name); }
    let Some(file) = panel.blocking_save_file() else { return Ok(None) };
    let file = file.into_path().map_err(|error| error.to_string())?;
    match purpose {
        SaveFor::Document => path_grants::chosen(std::slice::from_ref(&file)),
        SaveFor::Export => path_grants::chosen_until_quit(&file),
    }
    text(file).map(Some)
}

#[cfg(test)]
mod tests {
    use super::suggestion;
    use std::path::PathBuf;

    #[test]
    fn a_suggestion_splits_into_folder_and_name() {
        assert_eq!(suggestion("/n/a b.docx"), (Some(PathBuf::from("/n")), Some("a b.docx".into())));
        assert_eq!(suggestion("Untitled.pdf"), (None, Some("Untitled.pdf".into())));
    }
}
