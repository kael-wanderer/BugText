/// The first string value after `"key":` in the config text.
fn config_string<'a>(config: &'a str, key: &str) -> Option<&'a str> {
    config
        .split_once(&format!("\"{key}\""))
        .and_then(|(_, rest)| rest.split_once(':'))
        .and_then(|(_, value)| value.trim().strip_prefix('"'))
        .and_then(|value| value.split_once('"').map(|(found, _)| found))
}

fn main() {
    // Asked when it runs, not `env!`: cargo may reuse this script compiled in another
    // checkout, and would then read that checkout's identifier and build number.
    let folder = std::env::var("CARGO_MANIFEST_DIR").expect("cargo sets CARGO_MANIFEST_DIR");
    let config_path = std::path::Path::new(&folder).join("tauri.conf.json");
    println!("cargo:rerun-if-changed={}", config_path.display());
    let config = std::fs::read_to_string(&config_path).expect("tauri.conf.json is readable");
    let identifier = config_string(&config, "identifier").expect("tauri.conf.json has an identifier");
    println!("cargo:rustc-env=BUGTEXT_IDENTIFIER={identifier}");
    // The runtime config omits bundle settings, so the build number is baked in.
    let build = config_string(&config, "bundleVersion").expect("tauri.conf.json has a bundleVersion");
    println!("cargo:rustc-env=BUGTEXT_BUILD={build}");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        build_secure_enclave(std::path::Path::new(&folder));
    }
    tauri_build::build()
}

/// What an Xcode tool printed; the build stops when it fails.
fn run(command: &mut std::process::Command) -> String {
    let output = command.output().expect("the Xcode command line tools are installed");
    assert!(output.status.success(), "{}", String::from_utf8_lossy(&output.stderr));
    String::from_utf8_lossy(&output.stdout).trim().to_string()
}

/// Compiles native/secure_enclave.swift into a static library. CryptoKit has no C API.
fn build_secure_enclave(folder: &std::path::Path) {
    use std::process::Command;
    let source = folder.join("native/secure_enclave.swift");
    println!("cargo:rerun-if-changed={}", source.display());
    let out = std::path::PathBuf::from(std::env::var("OUT_DIR").expect("cargo sets OUT_DIR"));
    let arch = match std::env::var("CARGO_CFG_TARGET_ARCH").as_deref() {
        Ok("aarch64") => "arm64",
        _ => "x86_64",
    };
    let sdk = run(Command::new("xcrun").args(["--sdk", "macosx", "--show-sdk-path"]));
    // An old target, so macOS 14 symbols are weak and older systems can still start the app.
    run(Command::new("xcrun")
        .args(["swiftc", "-emit-library", "-static", "-parse-as-library", "-O"])
        .args(["-module-name", "BugTextSecureEnclave", "-sdk", &sdk])
        .args(["-target", &format!("{arch}-apple-macosx11.0"), "-o"])
        .arg(out.join("libbugtext_secure_enclave.a"))
        .arg(&source));
    let swiftc = run(Command::new("xcrun").args(["--find", "swiftc"]));
    let compat = std::path::Path::new(&swiftc).with_file_name("../lib/swift/macosx");
    println!("cargo:rustc-link-search=native={}", out.display());
    println!("cargo:rustc-link-search=native={sdk}/usr/lib/swift");
    println!("cargo:rustc-link-search=native={}", compat.display());
    println!("cargo:rustc-link-lib=static=bugtext_secure_enclave");
}
