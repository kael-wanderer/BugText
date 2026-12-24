//! Saved API keys. They live in an encrypted file (secret_file.rs). The Keychain is
//! used only to move keys that older builds saved there, and on Macs without a Secure
//! Enclave or older than macOS 14: it ties each key to the exact build, so without an
//! Apple Team ID every update asked for the login password again.

use std::collections::HashMap;
use std::path::Path;
use std::sync::{Mutex, MutexGuard};

use keyring::{Entry, Error};

use crate::secret_file::{Saved, SecretFile};
use crate::secure_enclave::Enclave;

const SERVICE: &str = "com.kael.bugtext";
const MAX_ID: usize = 256;
const MAX_SECRET: usize = 16 * 1024;
const NOT_SAVED: &str = "The key could not be saved.";
const NOT_REMOVED: &str = "The key could not be removed.";

enum Found {
    Key(String),
    Missing,
    /// The person refused, or the Keychain is locked.
    Refused,
}

trait Keychain: Send {
    fn get(&self, id: &str) -> Found;
    fn set(&self, id: &str, secret: &str) -> Result<(), ()>;
    /// Fine when there was nothing to delete.
    fn delete(&self, id: &str) -> Result<(), ()>;
}

struct SystemKeychain;

impl Keychain for SystemKeychain {
    fn get(&self, id: &str) -> Found {
        match Entry::new(SERVICE, id).and_then(|entry| entry.get_password()) {
            Ok(secret) => Found::Key(secret),
            Err(Error::NoEntry) => Found::Missing,
            Err(_) => Found::Refused,
        }
    }
    fn set(&self, id: &str, secret: &str) -> Result<(), ()> {
        Entry::new(SERVICE, id).and_then(|entry| entry.set_password(secret)).map_err(|_| ())
    }
    fn delete(&self, id: &str) -> Result<(), ()> {
        delete_without_reading(id)
    }
}

/// `keyring` reads the password before it deletes, which asks for the login password
/// once more. Deleting directly does not.
#[cfg(target_os = "macos")]
fn delete_without_reading(id: &str) -> Result<(), ()> {
    const NOT_FOUND: i32 = -25300; // errSecItemNotFound
    match security_framework::passwords::delete_generic_password(SERVICE, id) {
        Ok(()) => Ok(()),
        Err(error) if error.code() == NOT_FOUND => Ok(()),
        Err(_) => Err(()),
    }
}

#[cfg(not(target_os = "macos"))]
fn delete_without_reading(id: &str) -> Result<(), ()> {
    match Entry::new(SERVICE, id).and_then(|entry| entry.delete_credential()) {
        Ok(()) | Err(Error::NoEntry) => Ok(()),
        Err(_) => Err(()),
    }
}

struct Store {
    file: SecretFile,
    keychain: Box<dyn Keychain>,
    /// Answers from this run, so nothing is asked for twice. `None`: no key, or refused.
    answers: HashMap<String, Option<String>>,
}

impl Store {
    fn new(file: SecretFile, keychain: Box<dyn Keychain>) -> Self {
        Self { file, keychain, answers: HashMap::new() }
    }

    fn read(&mut self, id: &str) -> Option<String> {
        if !valid_id(id) {
            return None;
        }
        if let Some(answer) = self.answers.get(id) {
            return answer.clone();
        }
        let encrypts = self.file.available();
        let answer = match if encrypts { self.file.read(id) } else { Saved::Unknown } {
            Saved::Key(secret) => Some(secret),
            Saved::None => None,
            // Not kept as an answer: it may open on the next try.
            Saved::Unreadable => return None,
            Saved::Unknown => match self.keychain.get(id) {
                Found::Key(secret) => {
                    // The Keychain copy goes only once the file has proved it holds the key.
                    if encrypts && self.file.write(id, &secret).is_ok() {
                        let _ = self.keychain.delete(id);
                    }
                    Some(secret)
                }
                Found::Missing => {
                    if encrypts {
                        let _ = self.file.clear(id);
                    }
                    None
                }
                Found::Refused => None,
            },
        };
        self.answers.insert(id.to_string(), answer.clone());
        answer
    }

    fn save(&mut self, id: &str, secret: &str) -> Result<(), String> {
        if !valid_id(id) || secret.len() > MAX_SECRET {
            return Err(NOT_SAVED.into());
        }
        if self.file.available() {
            self.file.write(id, secret).map_err(|_| NOT_SAVED)?;
            // An older copy, if any. The file is read first, so it can never win.
            let _ = self.keychain.delete(id);
        } else {
            self.keychain.set(id, secret).map_err(|_| NOT_SAVED)?;
        }
        self.answers.insert(id.to_string(), Some(secret.to_string()));
        Ok(())
    }

    fn remove(&mut self, id: &str) -> Result<(), String> {
        if !valid_id(id) {
            return Err(NOT_REMOVED.into());
        }
        self.keychain.delete(id).map_err(|_| NOT_REMOVED)?;
        if self.file.available() {
            self.file.clear(id).map_err(|_| NOT_REMOVED)?;
        }
        self.answers.insert(id.to_string(), None);
        Ok(())
    }
}

fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= MAX_ID && !id.chars().any(char::is_control)
}

static STORE: Mutex<Option<Store>> = Mutex::new(None);

pub fn init(config: &Path) {
    let file = SecretFile::new(config, Box::new(Enclave));
    *store() = Some(Store::new(file, Box::new(SystemKeychain)));
}

fn store() -> MutexGuard<'static, Option<Store>> {
    STORE.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

#[tauri::command]
pub fn set_secret(id: String, secret: String) -> Result<(), String> {
    store().as_mut().ok_or(NOT_SAVED)?.save(&id, &secret)
}

#[tauri::command]
pub fn get_secret(id: String) -> Option<String> {
    store().as_mut()?.read(&id)
}

#[tauri::command]
pub fn has_secret(id: String) -> bool {
    get_secret(id).is_some()
}

#[tauri::command]
pub fn delete_secret(id: String) -> Result<(), String> {
    store().as_mut().ok_or(NOT_REMOVED)?.remove(&id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::secret_file::tests::{folder, FakeSealer};
    use crate::secure_enclave::Sealer;
    use std::sync::Arc;

    #[derive(Default)]
    struct Fake {
        keys: HashMap<String, String>,
        refuses: bool,
        /// Every read, because each may ask for the login password.
        reads: Vec<String>,
    }

    #[derive(Clone, Default)]
    struct FakeKeychain(Arc<Mutex<Fake>>);

    impl FakeKeychain {
        fn with(id: &str, secret: &str) -> Self {
            let keychain = Self::default();
            keychain.0.lock().unwrap().keys.insert(id.into(), secret.into());
            keychain
        }
        fn reads(&self) -> usize {
            self.0.lock().unwrap().reads.len()
        }
        fn holds(&self, id: &str) -> bool {
            self.0.lock().unwrap().keys.contains_key(id)
        }
        fn refuse(&self, refuses: bool) {
            self.0.lock().unwrap().refuses = refuses;
        }
    }

    impl Keychain for FakeKeychain {
        fn get(&self, id: &str) -> Found {
            let mut fake = self.0.lock().unwrap();
            fake.reads.push(id.into());
            match fake.keys.get(id) {
                None => Found::Missing,
                Some(_) if fake.refuses => Found::Refused,
                Some(secret) => Found::Key(secret.clone()),
            }
        }
        fn set(&self, id: &str, secret: &str) -> Result<(), ()> {
            self.0.lock().unwrap().keys.insert(id.into(), secret.into());
            Ok(())
        }
        fn delete(&self, id: &str) -> Result<(), ()> {
            let mut fake = self.0.lock().unwrap();
            if fake.refuses && fake.keys.contains_key(id) {
                return Err(());
            }
            fake.keys.remove(id);
            Ok(())
        }
    }

    struct NoEnclave;
    impl Sealer for NoEnclave {
        fn available(&self) -> bool { false }
        fn new_key(&self) -> Option<Vec<u8>> { None }
        fn seal(&self, _: &[u8], _: &str, _: &[u8]) -> Option<Vec<u8>> { None }
        fn open(&self, _: &[u8], _: &str, _: &[u8]) -> Option<Vec<u8>> { None }
    }

    /// A fresh start of the app on the same Mac.
    fn start(folder: &Path, keychain: &FakeKeychain) -> Store {
        Store::new(SecretFile::new(folder, FakeSealer::on(1)), Box::new(keychain.clone()))
    }

    #[test]
    fn a_keychain_key_moves_to_the_file_and_the_keychain_is_never_read_again() {
        let folder = folder("move");
        let keychain = FakeKeychain::with("omlx", "k1");
        assert_eq!(start(&folder, &keychain).read("omlx").as_deref(), Some("k1"));
        assert!(!keychain.holds("omlx"), "no second copy stays behind");
        assert_eq!(start(&folder, &keychain).read("omlx").as_deref(), Some("k1"));
        assert_eq!(keychain.reads(), 1);
    }

    #[test]
    fn an_id_without_a_key_is_looked_up_once_ever() {
        let folder = folder("none");
        let keychain = FakeKeychain::default();
        assert_eq!(start(&folder, &keychain).read("a"), None);
        assert_eq!(start(&folder, &keychain).read("a"), None);
        assert_eq!(keychain.reads(), 1);
    }

    #[test]
    fn a_refused_key_is_asked_for_once_per_run_and_stays_in_the_keychain() {
        let folder = folder("refused");
        let keychain = FakeKeychain::with("a", "k1");
        keychain.refuse(true);
        let mut run = start(&folder, &keychain);
        assert_eq!(run.read("a"), None);
        assert_eq!(run.read("a"), None);
        assert_eq!(keychain.reads(), 1);
        keychain.refuse(false);
        assert_eq!(start(&folder, &keychain).read("a").as_deref(), Some("k1"));
    }

    #[test]
    fn typing_a_key_again_needs_no_keychain_read() {
        let folder = folder("retype");
        let keychain = FakeKeychain::with("a", "old");
        keychain.refuse(true);
        start(&folder, &keychain).save("a", "new").unwrap();
        assert_eq!(start(&folder, &keychain).read("a").as_deref(), Some("new"));
        assert_eq!(keychain.reads(), 0);
    }

    #[test]
    fn a_key_that_cannot_be_encrypted_stays_in_the_keychain() {
        let folder = folder("stay");
        let keychain = FakeKeychain::with("a", "k1");
        let sealer = FakeSealer::on(1);
        *sealer.works.lock().unwrap() = false;
        let mut run = Store::new(SecretFile::new(&folder, sealer), Box::new(keychain.clone()));
        assert_eq!(run.read("a").as_deref(), Some("k1"));
        assert!(keychain.holds("a"));
        let error = run.save("b", "secret-value").unwrap_err();
        assert_eq!(error, NOT_SAVED);
        assert!(!keychain.holds("b"), "no silent fallback");
        assert_eq!(run.read("b"), None);
    }

    #[test]
    fn a_removed_key_does_not_come_back() {
        let folder = folder("remove");
        let keychain = FakeKeychain::with("a", "k1");
        let mut run = start(&folder, &keychain);
        run.remove("a").unwrap();
        assert_eq!(run.read("a"), None);
        assert_eq!(start(&folder, &keychain).read("a"), None);
        assert!(!keychain.holds("a"));
        assert_eq!(keychain.reads(), 0);
    }

    #[test]
    fn a_removal_the_keychain_refuses_is_reported() {
        let folder = folder("remove-refused");
        let keychain = FakeKeychain::with("a", "k1");
        keychain.refuse(true);
        assert_eq!(start(&folder, &keychain).remove("a").unwrap_err(), NOT_REMOVED);
        keychain.refuse(false);
        assert_eq!(start(&folder, &keychain).read("a").as_deref(), Some("k1"));
    }

    #[test]
    fn without_an_enclave_the_keychain_is_used_and_no_file_is_made() {
        let folder = folder("fallback");
        let keychain = FakeKeychain::with("a", "k1");
        let mut run = Store::new(SecretFile::new(&folder, Box::new(NoEnclave)), Box::new(keychain.clone()));
        assert_eq!(run.read("a").as_deref(), Some("k1"));
        run.read("a");
        assert_eq!(keychain.reads(), 1);
        run.save("b", "k2").unwrap();
        assert!(keychain.holds("b"));
        run.remove("a").unwrap();
        assert!(!keychain.holds("a"));
        assert_eq!(run.read("a"), None);
        assert_eq!(std::fs::read_dir(&folder).unwrap().count(), 0);
    }

    #[test]
    fn unreasonable_ids_and_keys_are_refused() {
        let folder = folder("invalid");
        let keychain = FakeKeychain::default();
        let mut run = start(&folder, &keychain);
        for id in ["", "a\nb", "a\0b", &"x".repeat(MAX_ID + 1)] {
            assert!(run.save(id, "k").is_err());
            assert!(run.remove(id).is_err());
            assert_eq!(run.read(id), None);
        }
        assert!(run.save("a", &"k".repeat(MAX_SECRET + 1)).is_err());
        assert_eq!(keychain.reads(), 0);
        assert_eq!(std::fs::read_dir(&folder).unwrap().count(), 0);
    }
}
