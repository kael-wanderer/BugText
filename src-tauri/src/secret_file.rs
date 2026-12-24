//! `credentials.json`: saved API keys, each encrypted for this Mac's Secure Enclave.
//! Only the owner can read the file, and a copy of it is useless on another Mac.

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};

use crate::secure_enclave::Sealer;

const FILE: &str = "credentials.json";
/// Where a file goes that this Mac can no longer open, when a new key is saved.
const UNREADABLE: &str = "credentials.unreadable.json";
const VERSION: u32 = 1;

#[derive(Debug, PartialEq)]
pub enum Saved {
    Key(String),
    /// Known to have no key: never saved, removed, or not in the Keychain either.
    None,
    /// The file says nothing about this id, so the Keychain may still have its key.
    Unknown,
    /// There is a key, but this Mac cannot open it.
    Unreadable,
}

#[derive(Serialize, Deserialize, Default)]
struct Contents {
    version: u32,
    /// The Secure Enclave's handle for the key everything below is encrypted with.
    key: String,
    #[serde(default)]
    items: BTreeMap<String, String>,
    /// Ids without a key here that the Keychain need not be asked about again.
    #[serde(default)]
    empty: BTreeSet<String>,
}

enum Unusable {
    /// It exists but could not be read just now.
    Disk,
    /// Damaged, or written by a newer BugText.
    Contents,
}

pub struct SecretFile {
    folder: PathBuf,
    sealer: Box<dyn Sealer>,
}

impl SecretFile {
    pub fn new(folder: &Path, sealer: Box<dyn Sealer>) -> Self {
        Self { folder: folder.to_path_buf(), sealer }
    }

    pub fn available(&self) -> bool {
        self.sealer.available()
    }

    pub fn read(&self, id: &str) -> Saved {
        let Ok(found) = self.load() else { return Saved::Unreadable };
        let Some(contents) = found else { return Saved::Unknown };
        match contents.items.get(id) {
            Some(item) => self.open(&contents.key, id, item).map_or(Saved::Unreadable, Saved::Key),
            None if contents.empty.contains(id) => Saved::None,
            None => Saved::Unknown,
        }
    }

    /// Saves the key and proves it can be read back from the disk.
    pub fn write(&self, id: &str, secret: &str) -> Result<(), ()> {
        let found = self.load();
        if matches!(found, Err(Unusable::Disk)) {
            return Err(());
        }
        let damaged = found.is_err();
        let mut contents = found.ok().flatten().unwrap_or_default();
        let item = match self.seal(&contents.key, id, secret) {
            Some(item) => item,
            None => {
                // No key yet, or one made by another Mac: start again with a new one.
                let key = STANDARD.encode(self.sealer.new_key().ok_or(())?);
                let item = self.seal(&key, id, secret).ok_or(())?;
                if damaged || !contents.items.is_empty() {
                    fs::copy(self.path(), self.folder.join(UNREADABLE)).map_err(|_| ())?;
                }
                contents.items.clear();
                contents.key = key;
                item
            }
        };
        contents.items.insert(id.to_string(), item);
        contents.empty.remove(id);
        self.store(contents)?;
        if self.read(id) == Saved::Key(secret.to_string()) { Ok(()) } else { Err(()) }
    }

    /// Removes the key, if any, and remembers that this id has none.
    pub fn clear(&self, id: &str) -> Result<(), ()> {
        let mut contents = self.load().map_err(|_| ())?.unwrap_or_default();
        contents.items.remove(id);
        contents.empty.insert(id.to_string());
        self.store(contents)
    }

    fn path(&self) -> PathBuf {
        self.folder.join(FILE)
    }

    /// `None` when there is no file yet.
    fn load(&self) -> Result<Option<Contents>, Unusable> {
        let bytes = match fs::read(self.path()) {
            Ok(bytes) => bytes,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(_) => return Err(Unusable::Disk),
        };
        match serde_json::from_slice::<Contents>(&bytes) {
            Ok(contents) if contents.version == VERSION => Ok(Some(contents)),
            _ => Err(Unusable::Contents),
        }
    }

    /// Replaces the file in one step, readable only by the owner from the start.
    fn store(&self, mut contents: Contents) -> Result<(), ()> {
        contents.version = VERSION;
        let bytes = serde_json::to_vec_pretty(&contents).map_err(|_| ())?;
        let temporary = self.folder.join(format!("{FILE}.tmp"));
        let written = (|| -> std::io::Result<()> {
            fs::create_dir_all(&self.folder)?;
            // Left by a crash, or planted: `create_new` never writes through a link.
            if fs::symlink_metadata(&temporary).is_ok() {
                fs::remove_file(&temporary)?;
            }
            let mut options = fs::OpenOptions::new();
            options.write(true).create_new(true);
            #[cfg(unix)]
            std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
            let mut file = options.open(&temporary)?;
            file.write_all(&bytes)?;
            file.sync_all()?;
            fs::rename(&temporary, self.path())
        })();
        written.map_err(|_| ())
    }

    fn seal(&self, key: &str, id: &str, secret: &str) -> Option<String> {
        if key.is_empty() {
            return None;
        }
        let item = STANDARD.encode(self.sealer.seal(&STANDARD.decode(key).ok()?, id, secret.as_bytes())?);
        // Sealing needs only the public half, so check that this Mac can open it too.
        (self.open(key, id, &item).as_deref() == Some(secret)).then_some(item)
    }

    fn open(&self, key: &str, id: &str, item: &str) -> Option<String> {
        let plain = self.sealer.open(&STANDARD.decode(key).ok()?, id, &STANDARD.decode(item).ok()?)?;
        String::from_utf8(plain).ok()
    }
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use std::sync::{Arc, Mutex};

    /// Stands in for the enclave: XOR with a key byte, label in front. Another
    /// `mac` number acts like another Mac: it cannot use the first one's keys.
    pub struct FakeSealer {
        pub mac: u8,
        pub works: Arc<Mutex<bool>>,
    }

    impl FakeSealer {
        pub fn on(mac: u8) -> Box<Self> {
            Box::new(Self { mac, works: Arc::new(Mutex::new(true)) })
        }
        fn usable(&self, key: &[u8]) -> bool {
            *self.works.lock().unwrap() && key.first() == Some(&self.mac)
        }
    }

    impl Sealer for FakeSealer {
        fn available(&self) -> bool {
            true
        }
        fn new_key(&self) -> Option<Vec<u8>> {
            self.works.lock().unwrap().then(|| vec![self.mac, 0x55])
        }
        fn seal(&self, key: &[u8], label: &str, plain: &[u8]) -> Option<Vec<u8>> {
            self.usable(key).then(|| {
                let mut all = label.as_bytes().to_vec();
                all.push(0);
                all.extend_from_slice(plain);
                all.iter().map(|byte| byte ^ key[1]).collect()
            })
        }
        fn open(&self, key: &[u8], label: &str, sealed: &[u8]) -> Option<Vec<u8>> {
            if !self.usable(key) {
                return None;
            }
            let all: Vec<u8> = sealed.iter().map(|byte| byte ^ key[1]).collect();
            all.strip_prefix(label.as_bytes())?.strip_prefix(&[0]).map(<[u8]>::to_vec)
        }
    }

    pub fn folder(name: &str) -> PathBuf {
        let folder = std::env::temp_dir().join(format!("bugtext-secrets-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&folder);
        fs::create_dir_all(&folder).unwrap();
        folder
    }

    fn text(folder: &Path) -> String {
        fs::read_to_string(folder.join(FILE)).unwrap()
    }

    #[test]
    fn a_later_run_reads_what_was_saved_and_the_file_does_not_show_it() {
        let folder = folder("roundtrip");
        SecretFile::new(&folder, FakeSealer::on(1)).write("omlx", "dummy-key").unwrap();
        SecretFile::new(&folder, FakeSealer::on(1)).write("other", "second").unwrap();
        let file = SecretFile::new(&folder, FakeSealer::on(1));
        assert_eq!(file.read("omlx"), Saved::Key("dummy-key".into()));
        assert_eq!(file.read("other"), Saved::Key("second".into()));
        assert_eq!(file.read("never"), Saved::Unknown);
        assert!(!text(&folder).contains("dummy-key"));
        assert!(!text(&folder).contains(&STANDARD.encode("dummy-key")));
    }

    #[cfg(unix)]
    #[test]
    fn only_the_owner_can_read_the_file() {
        use std::os::unix::fs::PermissionsExt;
        let folder = folder("mode");
        let file = SecretFile::new(&folder, FakeSealer::on(1));
        file.write("a", "1").unwrap();
        fs::set_permissions(folder.join(FILE), fs::Permissions::from_mode(0o644)).unwrap();
        file.write("a", "2").unwrap();
        assert_eq!(fs::metadata(folder.join(FILE)).unwrap().permissions().mode() & 0o777, 0o600);
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 1, "no temporary file left");
    }

    #[cfg(unix)]
    #[test]
    fn a_planted_link_does_not_redirect_the_write() {
        let folder = folder("link");
        let target = folder.join("target.txt");
        fs::write(&target, "keep").unwrap();
        std::os::unix::fs::symlink(&target, folder.join("credentials.json.tmp")).unwrap();
        SecretFile::new(&folder, FakeSealer::on(1)).write("a", "1").unwrap();
        assert_eq!(fs::read_to_string(&target).unwrap(), "keep");
    }

    #[test]
    fn a_removed_key_stays_removed() {
        let folder = folder("clear");
        let file = SecretFile::new(&folder, FakeSealer::on(1));
        file.clear("never-saved").unwrap();
        assert_eq!(file.read("never-saved"), Saved::None);
        file.write("a", "1").unwrap();
        file.clear("a").unwrap();
        assert_eq!(file.read("a"), Saved::None);
        file.write("a", "2").unwrap();
        assert_eq!(file.read("a"), Saved::Key("2".into()));
    }

    #[test]
    fn a_key_moved_to_another_id_does_not_open() {
        let folder = folder("swap");
        let file = SecretFile::new(&folder, FakeSealer::on(1));
        file.write("trusted", "1").unwrap();
        let mut contents: serde_json::Value = serde_json::from_str(&text(&folder)).unwrap();
        contents["items"]["evil"] = contents["items"]["trusted"].clone();
        fs::write(folder.join(FILE), contents.to_string()).unwrap();
        assert_eq!(file.read("evil"), Saved::Unreadable);
    }

    #[test]
    fn on_another_mac_keys_are_unreadable_and_can_be_saved_again() {
        let folder = folder("newmac");
        let old = SecretFile::new(&folder, FakeSealer::on(1));
        old.write("a", "1").unwrap();
        old.write("b", "2").unwrap();
        old.clear("c").unwrap();
        let before = text(&folder);
        let new = SecretFile::new(&folder, FakeSealer::on(2));
        assert_eq!(new.read("a"), Saved::Unreadable);
        new.write("a", "3").unwrap();
        assert_eq!(new.read("a"), Saved::Key("3".into()));
        assert_eq!(new.read("c"), Saved::None);
        assert_eq!(fs::read_to_string(folder.join(UNREADABLE)).unwrap(), before, "old file kept");
    }

    #[test]
    fn a_failing_enclave_changes_nothing() {
        let folder = folder("failing");
        let sealer = FakeSealer::on(1);
        let works = sealer.works.clone();
        let file = SecretFile::new(&folder, sealer);
        file.write("a", "1").unwrap();
        let before = text(&folder);
        *works.lock().unwrap() = false;
        assert!(file.write("b", "2").is_err());
        assert_eq!(file.read("a"), Saved::Unreadable);
        assert_eq!(text(&folder), before);
        assert!(!folder.join(UNREADABLE).exists());
        *works.lock().unwrap() = true;
        assert_eq!(file.read("a"), Saved::Key("1".into()));
    }

    #[test]
    fn a_damaged_or_newer_file_is_not_overwritten_without_a_copy() {
        for (name, contents) in [("damaged", "{not json"), ("newer", r#"{"version":9,"key":"","items":{"a":"x"}}"#)] {
            let folder = folder(name);
            fs::write(folder.join(FILE), contents).unwrap();
            let file = SecretFile::new(&folder, FakeSealer::on(1));
            assert_eq!(file.read("a"), Saved::Unreadable, "{name}");
            assert!(file.clear("a").is_err(), "{name}");
            assert_eq!(text(&folder), contents);
            file.write("a", "1").unwrap();
            assert_eq!(file.read("a"), Saved::Key("1".into()));
            assert_eq!(fs::read_to_string(folder.join(UNREADABLE)).unwrap(), contents);
        }
    }
}
