//! `list_files`: the text notes under each open folder, one page at a time.
//! A truncated page carries `next_cursor`, an opaque string naming the listed
//! root and where the next page starts.

use crate::mcp_server::WindowReport;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

pub const PAGE: usize = 2000;

fn canonical(path: &Path) -> Option<PathBuf> { path.canonicalize().ok() }

pub fn encode_cursor(root: &str, offset: usize) -> String {
    format!("{offset}\n{root}").bytes().map(|byte| format!("{byte:02x}")).collect()
}

/// The root and offset a cursor names, or None if it is not one this server made.
pub fn decode_cursor(cursor: &str) -> Option<(String, usize)> {
    if !cursor.len().is_multiple_of(2) || cursor.len() > 16_384 { return None; }
    let bytes = (0..cursor.len()).step_by(2)
        .map(|index| u8::from_str_radix(cursor.get(index..index + 2)?, 16).ok())
        .collect::<Option<Vec<u8>>>()?;
    let text = String::from_utf8(bytes).ok()?;
    let (offset, root) = text.split_once('\n')?;
    Some((root.to_string(), offset.parse().ok()?))
}

/// One entry per window folder (or for `folder` inside it), files from `offset`, at most `page`.
pub fn list_files_from_registry(windows: &[(String, WindowReport)], folder: Option<&str>, offset: usize, page: usize) -> Vec<Value> {
    let selected_folder = folder.and_then(|path| canonical(Path::new(path)));
    let mut result = Vec::new();
    for (label, report) in windows {
        let Some(root) = report.folder.as_ref().and_then(|root| canonical(root)) else { continue };
        let list_root = selected_folder.as_ref().filter(|selected| selected.starts_with(&root)).cloned().unwrap_or_else(|| root.clone());
        if selected_folder.as_ref().is_some_and(|selected| !list_root.starts_with(selected)) { continue; }
        let mut paths = Vec::new();
        crate::files::walk_files(&list_root, &list_root, &mut paths);
        let text_paths: Vec<String> = paths.into_iter().filter(|relative| crate::mcp_paths::text_ext_ok(&list_root.join(relative))).collect();
        let end = offset.saturating_add(page).min(text_paths.len());
        let truncated = end < text_paths.len();
        let files: Vec<_> = text_paths.into_iter().take(end).skip(offset).collect();
        let open_tabs: Vec<_> = report.open_tabs.iter().map(|tab| json!({"path":tab.path,"dirty":tab.dirty,"active":tab.active})).collect();
        let root_text = list_root.to_string_lossy().into_owned();
        let mut entry = json!({"root":root_text,"window":label,"files":files,"openTabs":open_tabs,"truncated":truncated});
        if truncated { entry["next_cursor"] = Value::String(encode_cursor(&root_text, end)); }
        result.push(entry);
    }
    result
}

#[cfg(all(test, unix))]
mod tests {
    use super::{decode_cursor, encode_cursor, list_files_from_registry};
    use crate::mcp_server::{TabReport, WindowReport};
    use serde_json::json;
    use std::fs;
    use std::path::PathBuf;

    struct TempDir(PathBuf);
    impl TempDir {
        fn new(name: &str) -> Self {
            let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
            let path = std::env::temp_dir().join(format!("bugtext-mcp-list-{name}-{}-{nanos}", std::process::id()));
            fs::create_dir_all(&path).unwrap();
            Self(path)
        }
    }
    impl Drop for TempDir { fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); } }

    fn report(folder: Option<PathBuf>, open_tabs: Vec<TabReport>) -> WindowReport { WindowReport { folder, open_tabs } }

    #[test]
    fn list_files_builds_from_registry() {
        let dir = TempDir::new("list");
        let first = dir.0.join("first");
        let second = dir.0.join("second");
        fs::create_dir_all(first.join("sub")).unwrap();
        fs::create_dir_all(&second).unwrap();
        fs::write(first.join("a.md"), "a").unwrap();
        fs::write(first.join("sub/b.TXT"), "b").unwrap();
        fs::write(first.join("skip.pdf"), "pdf").unwrap();
        fs::write(second.join("c.markdown"), "c").unwrap();
        let tabs = vec![TabReport { path: first.join("a.md").to_string_lossy().into(), dirty: true, active: true }];
        let windows = vec![("one".into(), report(Some(first.clone()), tabs)), ("two".into(), report(Some(second.clone()), vec![]))];
        let result = list_files_from_registry(&windows, None, 0, super::PAGE);
        assert_eq!(result[0]["root"], first.canonicalize().unwrap().to_string_lossy().as_ref());
        assert_eq!(result[0]["files"], json!(["a.md", "sub/b.TXT"]));
        assert_eq!(result[0]["openTabs"][0]["dirty"], true);
        assert_eq!(result[0]["truncated"], false);
        assert!(result[0].get("next_cursor").is_none());
        assert_eq!(result.len(), 2);
    }

    #[test]
    fn a_truncated_page_names_the_next_one() {
        let dir = TempDir::new("pages");
        for name in ["a.md", "b.md", "c.md", "d.md", "e.md"] { fs::write(dir.0.join(name), "x").unwrap(); }
        let windows = vec![("one".into(), report(Some(dir.0.clone()), vec![]))];
        let first = list_files_from_registry(&windows, None, 0, 2);
        assert_eq!(first[0]["files"], json!(["a.md", "b.md"]));
        assert_eq!(first[0]["truncated"], true);
        let (root, offset) = decode_cursor(first[0]["next_cursor"].as_str().unwrap()).unwrap();
        assert_eq!(offset, 2);
        let second = list_files_from_registry(&windows, Some(&root), offset, 2);
        assert_eq!(second[0]["files"], json!(["c.md", "d.md"]));
        let (_, offset) = decode_cursor(second[0]["next_cursor"].as_str().unwrap()).unwrap();
        let last = list_files_from_registry(&windows, Some(&root), offset, 2);
        assert_eq!(last[0]["files"], json!(["e.md"]));
        assert_eq!(last[0]["truncated"], false);
        assert!(last[0].get("next_cursor").is_none());
    }

    #[test]
    fn cursors_round_trip_and_reject_garbage() {
        let cursor = encode_cursor("/notes/ünïcode", 4000);
        assert_eq!(decode_cursor(&cursor), Some(("/notes/ünïcode".to_string(), 4000)));
        for bad in ["", "abc", "zz", "0a", &encode_cursor("/x", 1)[2..]] {
            assert_eq!(decode_cursor(bad), None, "{bad}");
        }
    }
}
