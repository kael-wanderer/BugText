//! Encrypts small values with a key that lives in this Mac's Secure Enclave
//! (native/secure_enclave.swift). Not tied to the app's signature, so a new build can
//! open what an older one sealed.

/// What the key file needs from an encryption key. Tests replace it.
pub trait Sealer: Send {
    fn available(&self) -> bool;
    /// A new key, as the handle to keep in the file. Useless on any other Mac.
    fn new_key(&self) -> Option<Vec<u8>>;
    /// `label` is not hidden, but opening fails with a different one.
    fn seal(&self, key: &[u8], label: &str, plain: &[u8]) -> Option<Vec<u8>>;
    fn open(&self, key: &[u8], label: &str, sealed: &[u8]) -> Option<Vec<u8>>;
}

pub struct Enclave;

#[cfg(target_os = "macos")]
mod ffi {
    extern "C" {
        pub fn bugtext_enclave_available() -> bool;
        pub fn bugtext_enclave_new_key(out: *mut u8, capacity: isize) -> isize;
        pub fn bugtext_enclave_seal(
            key: *const u8, key_count: isize, label: *const u8, label_count: isize,
            plain: *const u8, plain_count: isize, out: *mut u8, capacity: isize,
        ) -> isize;
        pub fn bugtext_enclave_open(
            key: *const u8, key_count: isize, label: *const u8, label_count: isize,
            sealed: *const u8, sealed_count: isize, out: *mut u8, capacity: isize,
        ) -> isize;
    }
}

/// Room for a key handle (about 300 bytes) or for what sealing adds (81 bytes).
#[cfg(target_os = "macos")]
const OVERHEAD: usize = 4096;

/// Runs `call` with a buffer and keeps the bytes it reports as written.
#[cfg(target_os = "macos")]
fn filled(capacity: usize, call: impl FnOnce(*mut u8, isize) -> isize) -> Option<Vec<u8>> {
    let mut out = vec![0u8; capacity];
    let written = usize::try_from(call(out.as_mut_ptr(), capacity as isize)).ok()?;
    if written > capacity {
        return None;
    }
    out.truncate(written);
    Some(out)
}

// SAFETY (all calls below): each pointer comes from a live slice or buffer and is passed
// with its own length; the Swift side copies the inputs, writes at most `capacity` bytes
// and keeps no pointer after it returns.
#[cfg(target_os = "macos")]
impl Sealer for Enclave {
    fn available(&self) -> bool {
        unsafe { ffi::bugtext_enclave_available() }
    }

    fn new_key(&self) -> Option<Vec<u8>> {
        filled(OVERHEAD, |out, capacity| unsafe { ffi::bugtext_enclave_new_key(out, capacity) })
    }

    fn seal(&self, key: &[u8], label: &str, plain: &[u8]) -> Option<Vec<u8>> {
        filled(plain.len() + OVERHEAD, |out, capacity| unsafe {
            ffi::bugtext_enclave_seal(
                key.as_ptr(), key.len() as isize, label.as_ptr(), label.len() as isize,
                plain.as_ptr(), plain.len() as isize, out, capacity,
            )
        })
    }

    fn open(&self, key: &[u8], label: &str, sealed: &[u8]) -> Option<Vec<u8>> {
        filled(sealed.len(), |out, capacity| unsafe {
            ffi::bugtext_enclave_open(
                key.as_ptr(), key.len() as isize, label.as_ptr(), label.len() as isize,
                sealed.as_ptr(), sealed.len() as isize, out, capacity,
            )
        })
    }
}

#[cfg(not(target_os = "macos"))]
impl Sealer for Enclave {
    fn available(&self) -> bool { false }
    fn new_key(&self) -> Option<Vec<u8>> { None }
    fn seal(&self, _: &[u8], _: &str, _: &[u8]) -> Option<Vec<u8>> { None }
    fn open(&self, _: &[u8], _: &str, _: &[u8]) -> Option<Vec<u8>> { None }
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::*;

    #[test]
    fn opens_only_what_it_sealed() {
        if !Enclave.available() {
            eprintln!("skipped: no Secure Enclave on this Mac");
            return;
        }
        let key = Enclave.new_key().unwrap();
        let sealed = Enclave.seal(&key, "omlx", b"dummy-key").unwrap();
        assert!(!sealed.windows(9).any(|part| part == b"dummy-key"));
        assert_eq!(Enclave.open(&key, "omlx", &sealed).unwrap(), b"dummy-key");
        assert_eq!(Enclave.open(&key, "other", &sealed), None, "another label");
        assert_eq!(Enclave.open(&Enclave.new_key().unwrap(), "omlx", &sealed), None, "another key");
        let mut changed = sealed.clone();
        *changed.last_mut().unwrap() ^= 1;
        assert_eq!(Enclave.open(&key, "omlx", &changed), None, "changed bytes");
        assert_eq!(Enclave.open(&key, "omlx", &sealed[..40]), None, "cut short");
        assert_eq!(Enclave.open(b"junk", "omlx", &sealed), None, "not a key");
        assert_eq!(Enclave.seal(b"junk", "omlx", b"x"), None, "not a key");
        let empty = Enclave.seal(&key, "omlx", b"").unwrap();
        assert_eq!(Enclave.open(&key, "omlx", &empty).unwrap(), b"");
    }
}
