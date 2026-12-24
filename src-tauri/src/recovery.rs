use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DraftRecord {
    pub id: String,
    pub path: Option<String>,
    pub name: String,
    pub contents: String,
    pub updated_at: i64,
    pub window_id: String,
    /// Set while listing: written since the app started, so a window that is still open may own it.
    #[serde(default, skip_deserializing, skip_serializing_if = "std::ops::Not::not")]
    pub this_run: bool,
}

/// When the app started, in milliseconds. Set once, before the first window opens.
static STARTED: std::sync::OnceLock<i64> = std::sync::OnceLock::new();
pub fn mark_started() {
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(i64::MAX);
    let _ = STARTED.set(now);
}
fn mark_this_run(mut drafts: Vec<DraftRecord>, started: i64) -> Vec<DraftRecord> {
    for draft in &mut drafts { draft.this_run = draft.updated_at >= started; }
    drafts
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileStat {
    pub mtime_ms: i64,
    pub size: u64,
}

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotEntry {
    pub ts: i64,
    pub size: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub kind: Option<String>,
}

pub fn safe_id(id: &str) -> bool {
    !id.is_empty()
        && id
            .chars()
            .all(|character| character.is_ascii_alphanumeric())
        && !id.contains("..")
}

pub fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| "recovery path has no parent".to_string())?;
    fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    let file_name = path
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or_else(|| "invalid recovery filename".to_string())?;
    let tmp = path.with_file_name(format!("{file_name}.tmp"));
    fs::write(&tmp, bytes).map_err(|error| error.to_string())?;
    fs::rename(&tmp, path).map_err(|error| error.to_string())
}

pub fn write_draft_at(dir: &Path, draft: &DraftRecord) -> Result<(), String> {
    if !safe_id(&draft.id) {
        return Err("invalid draft id".into());
    }
    let json = serde_json::to_vec(draft).map_err(|error| error.to_string())?;
    atomic_write(
        &dir.join("drafts").join(format!("{}.json", draft.id)),
        &json,
    )
}

pub fn clear_draft_at(dir: &Path, id: &str) -> Result<(), String> {
    if !safe_id(id) {
        return Err("invalid draft id".into());
    }
    let file = dir.join("drafts").join(format!("{id}.json"));
    if file.exists() {
        fs::remove_file(file).map_err(|error| error.to_string())?;
    }
    Ok(())
}

/// Gives a waiting draft its own id, so a new draft of the same document does not replace it.
pub fn set_aside_draft_at(dir: &Path, id: &str) -> Result<(), String> {
    if !safe_id(id) {
        return Err("invalid draft id".into());
    }
    let file = dir.join("drafts").join(format!("{id}.json"));
    let text = match fs::read_to_string(&file) {
        Ok(text) => text,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(error.to_string()),
    };
    // An unreadable file holds nothing to offer; the new draft may replace it.
    let Ok(mut draft) = serde_json::from_str::<DraftRecord>(&text) else {
        return Ok(());
    };
    draft.id = format!("{id}x{}", draft.updated_at.unsigned_abs());
    write_draft_at(dir, &draft)?;
    clear_draft_at(dir, id)
}

pub fn list_drafts_at(dir: &Path) -> Vec<DraftRecord> {
    let mut drafts = Vec::new();
    let Ok(entries) = fs::read_dir(dir.join("drafts")) else {
        return drafts;
    };
    for entry in entries.flatten() {
        if entry.path().extension().and_then(|value| value.to_str()) != Some("json") {
            continue;
        }
        let Ok(text) = fs::read_to_string(entry.path()) else {
            continue;
        };
        if let Ok(draft) = serde_json::from_str::<DraftRecord>(&text) {
            drafts.push(draft);
        }
    }
    drafts.sort_by_key(|draft| std::cmp::Reverse(draft.updated_at));
    drafts
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscardedDraft {
    file: String,
    name: String,
    path: Option<String>,
    updated_at: i64,
    discarded_at: i64,
}

fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

fn discarded_parts(file: &str) -> Option<(&str, i64)> {
    let stem = file.strip_suffix(".json")?;
    let (id, timestamp) = stem.rsplit_once('-')?;
    if !safe_id(id) || timestamp.is_empty() || !timestamp.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    Some((id, timestamp.parse().ok()?))
}

pub fn discard_draft_at(dir: &Path, id: &str) -> Result<Option<String>, String> {
    if !safe_id(id) {
        return Err("invalid draft id".into());
    }
    let source = dir.join("drafts").join(format!("{id}.json"));
    if !source.exists() {
        return Ok(None);
    }
    let discarded = dir.join("drafts-discarded");
    fs::create_dir_all(&discarded).map_err(|_| "could not discard draft")?;
    let mut timestamp = now_ms();
    loop {
        let file = format!("{id}-{timestamp}.json");
        let destination = discarded.join(&file);
        if !destination.exists() {
            fs::rename(&source, destination).map_err(|_| "could not discard draft")?;
            return Ok(Some(file));
        }
        timestamp += 1;
    }
}

pub fn list_discarded_at(dir: &Path, now: i64) -> Vec<DiscardedDraft> {
    let mut result = Vec::new();
    let Ok(entries) = fs::read_dir(dir.join("drafts-discarded")) else {
        return result;
    };
    for entry in entries.flatten() {
        let Some(file) = entry.file_name().to_str().map(str::to_owned) else {
            continue;
        };
        let Some((id, discarded_at)) = discarded_parts(&file) else {
            continue;
        };
        if now.saturating_sub(discarded_at) > 7 * 24 * 60 * 60 * 1000 {
            let _ = fs::remove_file(entry.path());
            continue;
        }
        let Ok(bytes) = fs::read(entry.path()) else {
            continue;
        };
        let Ok(draft) = serde_json::from_slice::<DraftRecord>(&bytes) else {
            continue;
        };
        if draft.id != id {
            continue;
        }
        result.push(DiscardedDraft {
            file,
            name: draft.name,
            path: draft.path,
            updated_at: draft.updated_at,
            discarded_at,
        });
    }
    result.sort_by_key(|draft| std::cmp::Reverse(draft.discarded_at));
    result
}

pub fn restore_discarded_at(dir: &Path, file: &str) -> Result<(), String> {
    let (id, _) = discarded_parts(file).ok_or("invalid discarded draft")?;
    let source = dir.join("drafts-discarded").join(file);
    let candidate: DraftRecord =
        serde_json::from_slice(&fs::read(&source).map_err(|_| "could not restore draft")?)
            .map_err(|_| "could not restore draft")?;
    if candidate.id != id {
        return Err("invalid discarded draft".into());
    }
    let target = dir.join("drafts").join(format!("{id}.json"));
    fs::create_dir_all(dir.join("drafts")).map_err(|_| "could not restore draft")?;
    if target.exists() {
        let live: DraftRecord =
            serde_json::from_slice(&fs::read(&target).map_err(|_| "could not restore draft")?)
                .map_err(|_| "could not restore draft")?;
        if live.id != id {
            return Err("invalid draft".into());
        }
        if live.updated_at >= candidate.updated_at {
            return Ok(());
        }
        discard_draft_at(dir, id)?;
    }
    fs::rename(source, target).map_err(|_| "could not restore draft".into())
}

pub fn stat_at(path: &Path) -> Result<FileStat, String> {
    use std::time::UNIX_EPOCH;

    let metadata = fs::metadata(path).map_err(|error| error.to_string())?;
    let mtime_ms = metadata
        .modified()
        .map_err(|error| error.to_string())?
        .duration_since(UNIX_EPOCH)
        .map_err(|error| error.to_string())?
        .as_millis() as i64;
    Ok(FileStat {
        mtime_ms,
        size: metadata.len(),
    })
}

fn snapshot_dir(dir: &Path, file_id: &str) -> Result<PathBuf, String> {
    if !safe_id(file_id) {
        return Err("invalid file id".into());
    }
    let path = dir.join("snapshots").join(file_id);
    fs::create_dir_all(&path).map_err(|error| error.to_string())?;
    Ok(path)
}

pub fn list_snapshots_at(dir: &Path, file_id: &str) -> Result<Vec<SnapshotEntry>, String> {
    let index = snapshot_dir(dir, file_id)?.join("index.json");
    if !index.exists() {
        return Ok(Vec::new());
    }
    let text = fs::read_to_string(index).map_err(|error| error.to_string())?;
    Ok(serde_json::from_str(&text).unwrap_or_default())
}

pub fn save_snapshot_at(
    dir: &Path,
    file_id: &str,
    ts: i64,
    contents: &str,
    label: Option<String>,
) -> Result<(), String> {
    let snapshot_dir = snapshot_dir(dir, file_id)?;
    atomic_write(&snapshot_dir.join(format!("{ts}.md")), contents.as_bytes())?;
    let mut entries = list_snapshots_at(dir, file_id)?;
    entries.retain(|entry| entry.ts != ts);
    entries.push(SnapshotEntry {
        ts,
        size: contents.len() as i64,
        label,
        kind: None,
    });
    entries.sort_by_key(|entry| std::cmp::Reverse(entry.ts));
    let json = serde_json::to_vec(&entries).map_err(|error| error.to_string())?;
    atomic_write(&snapshot_dir.join("index.json"), &json)
}

pub fn save_snapshot_bytes_at(
    dir: &Path,
    file_id: &str,
    ts: i64,
    bytes: &[u8],
    label: Option<String>,
) -> Result<(), String> {
    let snapshot_dir = snapshot_dir(dir, file_id)?;
    atomic_write(&snapshot_dir.join(format!("{ts}.bin")), bytes)?;
    let mut entries = list_snapshots_at(dir, file_id)?;
    entries.retain(|entry| entry.ts != ts);
    entries.push(SnapshotEntry {
        ts,
        size: bytes.len() as i64,
        label,
        kind: Some("binary".into()),
    });
    entries.sort_by_key(|entry| std::cmp::Reverse(entry.ts));
    let json = serde_json::to_vec(&entries).map_err(|error| error.to_string())?;
    atomic_write(&snapshot_dir.join("index.json"), &json)
}

pub fn read_snapshot_at(dir: &Path, file_id: &str, ts: i64) -> Result<String, String> {
    fs::read_to_string(snapshot_dir(dir, file_id)?.join(format!("{ts}.md")))
        .map_err(|error| error.to_string())
}

pub fn read_snapshot_bytes_at(dir: &Path, file_id: &str, ts: i64) -> Result<Vec<u8>, String> {
    fs::read(snapshot_dir(dir, file_id)?.join(format!("{ts}.bin")))
        .map_err(|error| error.to_string())
}

pub fn delete_snapshots_at(dir: &Path, file_id: &str, timestamps: &[i64]) -> Result<(), String> {
    let snapshot_dir = snapshot_dir(dir, file_id)?;
    for timestamp in timestamps {
        for extension in ["md", "bin"] {
            let path = snapshot_dir.join(format!("{timestamp}.{extension}"));
            if path.exists() {
                fs::remove_file(path).map_err(|error| error.to_string())?;
            }
        }
    }
    let kept: Vec<SnapshotEntry> = list_snapshots_at(dir, file_id)?
        .into_iter()
        .filter(|entry| !timestamps.contains(&entry.ts))
        .collect();
    let json = serde_json::to_vec(&kept).map_err(|error| error.to_string())?;
    atomic_write(&snapshot_dir.join("index.json"), &json)
}

fn recovery_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    use tauri::Manager;

    let dir = app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?
        .join("recovery");
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    Ok(dir)
}

#[tauri::command]
pub fn recovery_write_draft(app: tauri::AppHandle, draft: DraftRecord) -> Result<(), String> {
    write_draft_at(&recovery_dir(&app)?, &draft)
}

#[tauri::command]
pub fn recovery_clear_draft(app: tauri::AppHandle, id: String) -> Result<(), String> {
    clear_draft_at(&recovery_dir(&app)?, &id)
}

#[tauri::command]
pub fn recovery_set_aside_draft(app: tauri::AppHandle, id: String) -> Result<(), String> {
    set_aside_draft_at(&recovery_dir(&app)?, &id)
}

#[tauri::command]
pub fn recovery_list_drafts(app: tauri::AppHandle) -> Result<Vec<DraftRecord>, String> {
    Ok(mark_this_run(list_drafts_at(&recovery_dir(&app)?), STARTED.get().copied().unwrap_or(i64::MAX)))
}

#[tauri::command]
pub fn recovery_discard_draft(app: tauri::AppHandle, id: String) -> Result<Option<String>, String> {
    discard_draft_at(&recovery_dir(&app)?, &id)
}

#[tauri::command]
pub fn recovery_list_discarded(app: tauri::AppHandle) -> Result<Vec<DiscardedDraft>, String> {
    Ok(list_discarded_at(&recovery_dir(&app)?, now_ms()))
}

#[tauri::command]
pub fn recovery_restore_discarded(app: tauri::AppHandle, file: String) -> Result<(), String> {
    restore_discarded_at(&recovery_dir(&app)?, &file)
}

#[tauri::command]
pub fn file_stat(path: String) -> Result<FileStat, String> {
    stat_at(Path::new(&path))
}

#[tauri::command]
pub fn recovery_save_snapshot(
    app: tauri::AppHandle,
    file_id: String,
    ts: i64,
    contents: String,
) -> Result<(), String> {
    save_snapshot_at(&recovery_dir(&app)?, &file_id, ts, &contents, None)
}

#[tauri::command]
pub fn recovery_save_snapshot_labeled(
    app: tauri::AppHandle,
    file_id: String,
    ts: i64,
    contents: String,
    label: String,
) -> Result<(), String> {
    save_snapshot_at(&recovery_dir(&app)?, &file_id, ts, &contents, Some(label))
}

#[tauri::command]
pub fn recovery_save_snapshot_bytes_labeled(
    app: tauri::AppHandle,
    file_id: String,
    ts: i64,
    bytes: Vec<u8>,
    label: String,
) -> Result<(), String> {
    save_snapshot_bytes_at(&recovery_dir(&app)?, &file_id, ts, &bytes, Some(label))
}

#[tauri::command]
pub fn recovery_list_snapshots(
    app: tauri::AppHandle,
    file_id: String,
) -> Result<Vec<SnapshotEntry>, String> {
    list_snapshots_at(&recovery_dir(&app)?, &file_id)
}

#[tauri::command]
pub fn recovery_read_snapshot(
    app: tauri::AppHandle,
    file_id: String,
    ts: i64,
) -> Result<String, String> {
    read_snapshot_at(&recovery_dir(&app)?, &file_id, ts)
}

#[tauri::command]
pub fn recovery_read_snapshot_bytes(
    app: tauri::AppHandle,
    file_id: String,
    ts: i64,
) -> Result<Vec<u8>, String> {
    read_snapshot_bytes_at(&recovery_dir(&app)?, &file_id, ts)
}

#[tauri::command]
pub fn recovery_delete_snapshots(
    app: tauri::AppHandle,
    file_id: String,
    timestamps: Vec<i64>,
) -> Result<(), String> {
    delete_snapshots_at(&recovery_dir(&app)?, &file_id, &timestamps)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::time::{SystemTime, UNIX_EPOCH};

    static TMP_COUNTER: AtomicUsize = AtomicUsize::new(0);

    fn tmp() -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let counter = TMP_COUNTER.fetch_add(1, Ordering::Relaxed);
        let dir = std::env::temp_dir().join(format!(
            "bugtext-rec-{}-{nanos}-{counter}",
            std::process::id()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn draft(id: &str) -> DraftRecord {
        DraftRecord {
            id: id.into(),
            path: Some("/a.md".into()),
            name: "a.md".into(),
            contents: "work".into(),
            updated_at: 1,
            window_id: "main".into(),
            this_run: false,
        }
    }

    #[test]
    fn drafts_written_since_the_app_started_are_marked_and_the_mark_is_never_stored() {
        let dir = tmp();
        let (mut old, mut new) = (draft("old"), draft("new"));
        old.updated_at = 99; new.updated_at = 100; old.this_run = true;
        for item in [&old, &new] { write_draft_at(&dir, item).unwrap(); }
        let listed = mark_this_run(list_drafts_at(&dir), 100);
        assert_eq!(listed.iter().map(|d| (d.id.as_str(), d.this_run)).collect::<Vec<_>>(), [("new", true), ("old", false)]);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_waiting_draft_survives_a_new_draft_of_the_same_document() {
        let dir = std::env::temp_dir().join(format!("bugtext-aside-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        set_aside_draft_at(&dir, "f123").unwrap();
        write_draft_at(&dir, &draft("f123")).unwrap();
        set_aside_draft_at(&dir, "f123").unwrap();
        let mut newer = draft("f123");
        newer.contents = "typed later".into();
        newer.updated_at = 2;
        write_draft_at(&dir, &newer).unwrap();
        let contents: Vec<_> = list_drafts_at(&dir).into_iter().map(|draft| (draft.id, draft.contents)).collect();
        assert_eq!(contents, [("f123".to_string(), "typed later".to_string()), ("f123x1".into(), "work".into())]);
        assert!(discard_draft_at(&dir, "f123x1").unwrap().is_some());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn discard_restore_and_validate_names() {
        let dir = tmp();
        write_draft_at(&dir, &draft("f123")).unwrap();
        let file = discard_draft_at(&dir, "f123").unwrap().unwrap();
        assert_eq!(list_drafts_at(&dir).len(), 0);
        assert_eq!(list_discarded_at(&dir, now_ms()).len(), 1);
        for invalid in [
            "../x-1.json",
            "x/1-1.json",
            "x-abc.json",
            "x-1.txt",
            "x\\1-1.json",
        ] {
            assert!(restore_discarded_at(&dir, invalid).is_err());
        }
        assert!(discard_draft_at(&dir, "../x").is_err());
        restore_discarded_at(&dir, &file).unwrap();
        assert_eq!(list_drafts_at(&dir).len(), 1);
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn restore_keeps_both_versions_and_prunes_old_discards() {
        let dir = tmp();
        write_draft_at(&dir, &draft("f123")).unwrap();
        let file = discard_draft_at(&dir, "f123").unwrap().unwrap();
        let mut newer = draft("f123");
        newer.updated_at = 2;
        write_draft_at(&dir, &newer).unwrap();
        restore_discarded_at(&dir, &file).unwrap();
        assert_eq!(list_drafts_at(&dir)[0].updated_at, 2);
        assert_eq!(list_discarded_at(&dir, now_ms()).len(), 1);
        assert_eq!(
            list_discarded_at(&dir, now_ms() + 8 * 24 * 60 * 60 * 1000).len(),
            0
        );
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn write_list_clear_draft_roundtrip() {
        let dir = tmp();
        write_draft_at(&dir, &draft("fABCDEF0")).unwrap();
        write_draft_at(&dir, &draft("uABCDEF1")).unwrap();
        let mut got = list_drafts_at(&dir);
        got.sort_by(|left, right| left.id.cmp(&right.id));
        assert_eq!(got.len(), 2);
        assert_eq!(got[0].contents, "work");
        clear_draft_at(&dir, "fABCDEF0").unwrap();
        assert_eq!(list_drafts_at(&dir).len(), 1);
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn atomic_write_leaves_no_temporary_file() {
        let dir = tmp();
        let file = dir.join("x.json");
        atomic_write(&file, b"{}").unwrap();
        assert!(file.exists());
        assert!(!dir.join("x.json.tmp").exists());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn rejects_unsafe_ids_and_skips_bad_json() {
        let dir = tmp();
        assert!(!safe_id("../evil"));
        assert!(!safe_id("a/b"));
        assert!(safe_id("fABCDEF0"));
        let drafts = dir.join("drafts");
        fs::create_dir_all(&drafts).unwrap();
        fs::write(drafts.join("garbage.json"), b"not json").unwrap();
        assert!(list_drafts_at(&dir).is_empty());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn stat_reports_size_and_mtime() {
        let dir = tmp();
        let file = dir.join("doc.md");
        fs::write(&file, b"hello").unwrap();
        let stat = stat_at(&file).unwrap();
        assert_eq!(stat.size, 5);
        assert!(stat.mtime_ms > 0);
        assert!(stat_at(&dir.join("missing.md")).is_err());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn snapshot_save_list_read_delete() {
        let dir = tmp();
        save_snapshot_at(&dir, "fAAA0000", 1000, "v1", None).unwrap();
        save_snapshot_at(&dir, "fAAA0000", 2000, "v2", Some("before refactor".into())).unwrap();
        let list = list_snapshots_at(&dir, "fAAA0000").unwrap();
        assert_eq!(list.len(), 2);
        assert_eq!(read_snapshot_at(&dir, "fAAA0000", 2000).unwrap(), "v2");
        delete_snapshots_at(&dir, "fAAA0000", &[1000]).unwrap();
        let list = list_snapshots_at(&dir, "fAAA0000").unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].ts, 2000);
        assert!(read_snapshot_at(&dir, "fAAA0000", 1000).is_err());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn binary_snapshot_save_list_read_delete() {
        let dir = tmp();
        save_snapshot_bytes_at(
            &dir,
            "fPDF0000",
            3000,
            b"%PDF bytes",
            Some("before PDF overwrite".into()),
        )
        .unwrap();
        let list = list_snapshots_at(&dir, "fPDF0000").unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].size, 10);
        assert_eq!(list[0].kind.as_deref(), Some("binary"));
        assert_eq!(
            read_snapshot_bytes_at(&dir, "fPDF0000", 3000).unwrap(),
            b"%PDF bytes"
        );
        delete_snapshots_at(&dir, "fPDF0000", &[3000]).unwrap();
        assert!(read_snapshot_bytes_at(&dir, "fPDF0000", 3000).is_err());
        let _ = fs::remove_dir_all(dir);
    }
}
