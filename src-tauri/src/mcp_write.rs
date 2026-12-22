//! Agent writes to closed notes. Each refuses rather than overwrite something the
//! agent did not see: an update only if the file still holds the text the edit was
//! made from, a create only if nothing is at the path yet.

use std::fs;
use std::path::Path;

const MOVED: &str = "That path is outside the folders open in BugText.";

/// The MCP server hands over canonical paths; a path that resolves elsewhere now
/// had a symlink swapped in after the check, so it is refused.
fn unchanged_location(given: &Path, resolved: &Path) -> Result<(), String> {
    if given == resolved { Ok(()) } else { Err(MOVED.to_string()) }
}

/// Writes `contents` atomically if the file still holds `expected`. Ok(false) when it does not.
pub fn write_if_unchanged(path: &Path, contents: &[u8], expected: &[u8]) -> Result<bool, String> {
    let resolved = path.canonicalize().map_err(|error| error.to_string())?;
    unchanged_location(path, &resolved)?;
    if fs::read(&resolved).map_err(|error| error.to_string())? != expected {
        return Ok(false);
    }
    crate::files::write_atomic_at(&resolved, contents)?;
    Ok(true)
}

/// Creates the file with `contents` only if nothing is at `path`. Ok(false) when something is.
pub fn create_if_absent(path: &Path, contents: &[u8]) -> Result<bool, String> {
    let parent = path.parent().ok_or_else(|| MOVED.to_string())?;
    let name = path.file_name().ok_or_else(|| MOVED.to_string())?;
    fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    let resolved_parent = parent.canonicalize().map_err(|error| error.to_string())?;
    unchanged_location(parent, &resolved_parent)?;
    crate::files::create_atomic_at(&resolved_parent.join(name), contents)
}

#[tauri::command]
pub async fn mcp_write_note(path: String, contents: String, expected: String) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let target = crate::path_grants::authorize_agent("mcp_write_note", &path)?;
        unchanged_location(Path::new(&path), &target)?;
        let _turn = crate::path_grants::begin_write(&target)?;
        write_if_unchanged(&target, contents.as_bytes(), expected.as_bytes())
    })
        .await
        .map_err(|_| "File write failed".to_string())?
}

#[tauri::command]
pub async fn mcp_create_note(path: String, contents: String) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        // Something already there, a link included, is for create_if_absent to report.
        let target = if std::fs::symlink_metadata(&path).is_ok() { Path::new(&path).to_path_buf() }
            else { crate::path_grants::authorize_agent("mcp_create_note", &path)? };
        create_if_absent(&target, contents.as_bytes())
    })
        .await
        .map_err(|_| "File write failed".to_string())?
}

#[cfg(test)]
mod tests {
    use super::{create_if_absent, write_if_unchanged};
    use std::fs;
    use std::path::PathBuf;
    use std::sync::{Arc, Barrier};

    struct TempDir(PathBuf);
    impl TempDir {
        fn new(name: &str) -> Self {
            let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
            let path = std::env::temp_dir().join(format!("bugtext-mcp-write-{name}-{}-{nanos}", std::process::id()));
            fs::create_dir_all(&path).unwrap();
            Self(path.canonicalize().unwrap())
        }
    }
    impl Drop for TempDir { fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); } }

    #[test]
    fn update_writes_only_over_the_expected_text() {
        let dir = TempDir::new("update");
        let path = dir.0.join("a.md");
        fs::write(&path, "old").unwrap();
        assert!(!write_if_unchanged(&path, b"new", b"other").unwrap());
        assert_eq!(fs::read_to_string(&path).unwrap(), "old");
        assert!(write_if_unchanged(&path, b"new", b"old").unwrap());
        assert_eq!(fs::read_to_string(&path).unwrap(), "new");
    }

    #[test]
    fn create_refuses_an_existing_file_and_leaves_no_temporary() {
        let dir = TempDir::new("create");
        let path = dir.0.join("sub/n.md");
        assert!(create_if_absent(&path, b"first").unwrap());
        assert!(!create_if_absent(&path, b"second").unwrap());
        assert_eq!(fs::read_to_string(&path).unwrap(), "first");
        let names: Vec<_> = fs::read_dir(dir.0.join("sub")).unwrap().map(|entry| entry.unwrap().file_name()).collect();
        assert_eq!(names, ["n.md"]);
    }

    #[test]
    fn two_racing_creators_cannot_both_succeed() {
        let dir = TempDir::new("race");
        let path = Arc::new(dir.0.join("race.md"));
        let barrier = Arc::new(Barrier::new(8));
        let handles: Vec<_> = (0..8).map(|index| {
            let (path, barrier) = (path.clone(), barrier.clone());
            std::thread::spawn(move || {
                barrier.wait();
                create_if_absent(&path, format!("writer {index}").as_bytes()).unwrap()
            })
        }).collect();
        let created = handles.into_iter().map(|handle| handle.join().unwrap()).filter(|created| *created).count();
        assert_eq!(created, 1);
    }

    #[cfg(unix)]
    #[test]
    fn create_refuses_a_dangling_symlink_at_the_path() {
        let dir = TempDir::new("dangling");
        let outside = TempDir::new("dangling-target");
        let link = dir.0.join("link.md");
        std::os::unix::fs::symlink(outside.0.join("x.md"), &link).unwrap();
        assert!(!create_if_absent(&link, b"x").unwrap());
        assert!(!outside.0.join("x.md").exists());
    }

    #[cfg(unix)]
    #[test]
    fn paths_that_now_resolve_elsewhere_are_refused() {
        let dir = TempDir::new("moved");
        let outside = TempDir::new("moved-target");
        std::os::unix::fs::symlink(&outside.0, dir.0.join("alias")).unwrap();
        fs::write(outside.0.join("a.md"), "old").unwrap();
        assert!(write_if_unchanged(&dir.0.join("alias/a.md"), b"new", b"old").is_err());
        assert!(create_if_absent(&dir.0.join("alias/b.md"), b"new").is_err());
        assert_eq!(fs::read_to_string(outside.0.join("a.md")).unwrap(), "old");
        assert!(!outside.0.join("b.md").exists());
    }
}
