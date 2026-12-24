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
    tauri_build::build()
}
