use crate::mcp_error::{ToolError, DISABLED, TIMEOUT};
use crate::mcp_protocol::{Forward, Session};
use serde_json::{json, Value};
use std::fs;
use std::io::{self, BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
#[cfg(unix)]
use std::os::unix::net::UnixStream;
// Without Unix sockets the bridge never connects; the type only keeps it compiling.
#[cfg(not(unix))]
type UnixStream = std::net::TcpStream;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

const NOT_RUNNING: &str = "BugText isn't running. Open it and try again.";
const INVALID_REPLY: &str = "BugText sent an invalid reply.";
const OUTCOME_UNKNOWN: &str = "The connection to BugText broke after the request was sent, so the outcome is unknown: the change may or may not have been made. Read the note again before retrying.";
static REQUEST_ID: AtomicU64 = AtomicU64::new(1);

/// Tools that only read, so sending one twice cannot change a note.
pub fn replay_safe(tool: &str) -> bool {
    matches!(tool, "list_files" | "search" | "get_selection" | "read_note" | "get_backlinks" | "read_properties")
}

fn peer_gone(error: &io::Error) -> bool {
    matches!(
        error.kind(),
        io::ErrorKind::ConnectionReset
            | io::ErrorKind::ConnectionAborted
            | io::ErrorKind::BrokenPipe
            | io::ErrorKind::UnexpectedEof
            | io::ErrorKind::NotConnected
    )
}

enum CallError {
    NotRunning,
    /// Sending failed because the app had closed the connection: nothing was delivered.
    SendFailed(io::Error),
    /// The connection broke after the request went out: it may have been carried out.
    Lost,
    Io(io::Error),
    InvalidReply,
    App(ToolError),
}

impl CallError {
    fn into_tool_error(self, tool: &str) -> ToolError {
        match self {
            Self::NotRunning => ToolError::new("not_running", NOT_RUNNING),
            Self::SendFailed(error) if peer_gone(&error) => ToolError::new("not_running", NOT_RUNNING),
            Self::Lost if !replay_safe(tool) => ToolError::new("unknown_outcome", OUTCOME_UNKNOWN),
            Self::Lost => ToolError::new("not_running", NOT_RUNNING),
            Self::SendFailed(error) | Self::Io(error) if matches!(error.kind(), io::ErrorKind::WouldBlock | io::ErrorKind::TimedOut) => {
                ToolError::from_message(TIMEOUT)
            }
            Self::SendFailed(_) | Self::Io(_) => ToolError::new("failed", "BugText couldn't complete the request."),
            Self::InvalidReply => ToolError::new("invalid_reply", INVALID_REPLY),
            Self::App(error) => error,
        }
    }

    /// A request that never reached the app may be sent again; one that did only if it reads.
    fn should_retry(&self, tool: &str) -> bool {
        match self {
            Self::SendFailed(error) => peer_gone(error),
            Self::Lost => replay_safe(tool),
            _ => false,
        }
    }
}

fn read_error(error: io::Error) -> CallError {
    if peer_gone(&error) { CallError::Lost } else { CallError::Io(error) }
}

fn connect_failure(config_dir: &Path) -> CallError {
    let settings = fs::read_to_string(config_dir.join("settings.json"))
        .ok()
        .and_then(|text| serde_json::from_str::<Value>(&text).ok());
    match settings {
        Some(settings) if settings.get("mcp").and_then(|mcp| mcp.get("enabled")).and_then(Value::as_bool) != Some(true) => CallError::App(ToolError::from_message(DISABLED)),
        _ => CallError::NotRunning,
    }
}

pub fn socket_path(config_dir: &Path) -> Result<PathBuf, String> {
    let path = config_dir.join("mcp.sock");
    if path.as_os_str().as_encoded_bytes().len() > 103 {
        return Err("Socket path too long".to_string());
    }
    Ok(path)
}

pub fn identifier_from(info_plist: Option<&str>, fallback: &str) -> String {
    let Some(plist) = info_plist else { return fallback.to_string() };
    let Some(key) = plist.find("<key>CFBundleIdentifier</key>") else { return fallback.to_string() };
    let after_key = &plist[key + "<key>CFBundleIdentifier</key>".len()..];
    let Some(start) = after_key.find("<string>") else { return fallback.to_string() };
    let value = &after_key[start + "<string>".len()..];
    let Some(end) = value.find("</string>") else { return fallback.to_string() };
    value[..end].trim().to_string()
}

pub fn config_dir() -> PathBuf {
    let exe = std::env::current_exe().ok();
    let bundle = exe.as_ref().and_then(|path| path.ancestors().find(|ancestor| {
        ancestor.file_name().is_some_and(|name| name == "MacOS")
            && ancestor.parent().is_some_and(|parent| parent.file_name().is_some_and(|name| name == "Contents"))
            && ancestor.parent().and_then(Path::parent).is_some_and(|parent| parent.extension().is_some_and(|ext| ext == "app"))
    }));
    let plist = bundle
        .and_then(Path::parent)
        .and_then(|contents| fs::read_to_string(contents.join("Info.plist")).ok());
    let identifier = identifier_from(plist.as_deref(), env!("BUGTEXT_IDENTIFIER"));
    PathBuf::from(std::env::var_os("HOME").unwrap_or_default())
        .join("Library/Application Support")
        .join(identifier)
}

#[cfg(unix)]
fn connect(path: &Path) -> io::Result<UnixStream> {
    UnixStream::connect(path)
}

#[cfg(not(unix))]
fn connect(_path: &Path) -> io::Result<UnixStream> {
    Err(io::Error::new(io::ErrorKind::Unsupported, "MCP needs Unix sockets"))
}

/// Sets the time limits on a fresh connection. macOS refuses that with "Invalid argument" once
/// the other side has closed, so a failure here means BugText hung up before anything was sent.
fn with_timeouts(stream: UnixStream) -> Result<UnixStream, CallError> {
    let limit = Some(Duration::from_secs(30));
    stream.set_read_timeout(limit)
        .and_then(|()| stream.set_write_timeout(limit))
        .map_err(|_| CallError::SendFailed(io::ErrorKind::NotConnected.into()))?;
    Ok(stream)
}

pub struct SocketForward {
    path: PathBuf,
    stream: Option<UnixStream>,
}

impl SocketForward {
    pub fn new(path: PathBuf) -> Self { Self { path, stream: None } }

    fn call_once(&mut self, client: &str, tool: &str, args: Value) -> Result<Value, CallError> {
        if self.stream.is_none() {
            let config_dir = self.path.parent().unwrap_or_else(|| Path::new("."));
            let stream = connect(&self.path).map_err(|_| connect_failure(config_dir))?;
            self.stream = Some(with_timeouts(stream)?);
        }
        let stream = self.stream.as_mut().expect("connected stream");
        let id = REQUEST_ID.fetch_add(1, Ordering::Relaxed);
        let request = format!("{}\n", json!({"id":id,"client":client,"tool":tool,"args":args}));
        // One write, so a send that fails because the app hung up delivered nothing.
        stream.write_all(request.as_bytes()).map_err(CallError::SendFailed)?;
        stream.flush().map_err(CallError::SendFailed)?;
        let mut line = String::new();
        let bytes = BufReader::new(&mut *stream).read_line(&mut line).map_err(read_error)?;
        if bytes == 0 || line.trim().is_empty() {
            return Err(CallError::Lost);
        }
        let response: Value = serde_json::from_str(&line).map_err(|_| CallError::InvalidReply)?;
        if response.get("id").and_then(Value::as_u64) != Some(id) {
            return Err(CallError::InvalidReply);
        }
        if response.get("ok").and_then(Value::as_bool) == Some(true) {
            Ok(response.get("result").cloned().unwrap_or(Value::Null))
        } else {
            let message = response.get("error").and_then(Value::as_str).unwrap_or("MCP request failed.");
            Err(CallError::App(ToolError::from_reply(response.get("code").and_then(Value::as_str), message)))
        }
    }
}

impl Forward for SocketForward {
    fn call(&mut self, client: &str, tool: &str, args: Value) -> Result<Value, ToolError> {
        let result = match self.call_once(client, tool, args.clone()) {
            Err(error) if error.should_retry(tool) => {
                self.stream = None;
                self.call_once(client, tool, args)
            }
            other => other,
        };
        result.map_err(|error| {
            // A broken connection is not reused for the next call.
            if !matches!(error, CallError::App(_)) { self.stream = None; }
            error.into_tool_error(tool)
        })
    }
}

pub fn mcp_bridge_main() -> i32 {
    let path = match socket_path(&config_dir()) {
        Ok(path) => path,
        Err(error) => { eprintln!("{error}"); return 1; }
    };
    let stdin = io::stdin();
    let stdout = io::stdout();
    let mut output = stdout.lock();
    let mut session = Session::new();
    let mut forward = SocketForward::new(path);
    for line in stdin.lock().lines() {
        match line {
            Ok(line) => {
                if let Some(response) = session.handle(&line, &mut forward) {
                    if writeln!(output, "{response}").and_then(|_| output.flush()).is_err() { return 1; }
                }
            }
            Err(error) => { eprintln!("MCP bridge input error: {error}"); return 1; }
        }
    }
    0
}

#[cfg(all(test, unix))]
mod tests {
    use super::{identifier_from, replay_safe, socket_path, Forward, SocketForward};
    use serde_json::{json, Value};
    use std::io::{BufRead, BufReader, Write};
    use std::os::unix::net::UnixListener;
    use std::sync::atomic::{AtomicU64, Ordering};

    static SOCKET_COUNTER: AtomicU64 = AtomicU64::new(0);

    fn temp_socket(label: &str) -> std::path::PathBuf {
        // Kept short: a socket path has room for about 100 bytes, and the temp folder takes half.
        let counter = SOCKET_COUNTER.fetch_add(1, Ordering::Relaxed);
        std::env::temp_dir().join(format!("bt-{label}-{}-{counter}.sock", std::process::id()))
    }

    #[test]
    fn no_socket_says_not_running() {
        let path = temp_socket("missing");
        let _ = std::fs::remove_file(&path);
        let result = SocketForward::new(path).call("Agent", "read_note", json!({}));
        assert_eq!(result.unwrap_err().message, "BugText isn't running. Open it and try again.");
    }

    #[test]
    fn connect_failure_reports_turned_off_when_setting_is_false() {
        let config = temp_socket("settings-off");
        std::fs::create_dir_all(&config).unwrap();
        std::fs::write(config.join("settings.json"), r#"{"mcp":{"enabled":false}}"#).unwrap();
        let result = SocketForward::new(config.join("mcp.sock")).call("Agent", "read_note", json!({}));
        let _ = std::fs::remove_dir_all(config);
        assert_eq!(result.unwrap_err().message, "MCP is turned off in BugText Settings ▸ AI ▸ MCP server.");
    }

    #[test]
    fn connect_failure_reports_not_running_when_enabled_or_settings_missing() {
        for (label, settings) in [
            ("settings-on", Some(r#"{"mcp":{"enabled":true}}"#)),
            ("settings-missing", None),
        ] {
            let config = temp_socket(label);
            std::fs::create_dir_all(&config).unwrap();
            if let Some(settings) = settings { std::fs::write(config.join("settings.json"), settings).unwrap(); }
            let result = SocketForward::new(config.join("mcp.sock")).call("Agent", "read_note", json!({}));
            let _ = std::fs::remove_dir_all(config);
            assert_eq!(result.unwrap_err().message, "BugText isn't running. Open it and try again.");
        }
    }

    #[test]
    fn refused_socket_says_not_running() {
        let path = temp_socket("stale");
        let _ = std::fs::remove_file(&path);
        let _listener = UnixListener::bind(&path).unwrap();
        drop(_listener);
        let result = SocketForward::new(path.clone()).call("Agent", "read_note", json!({}));
        let _ = std::fs::remove_file(path);
        assert_eq!(result.unwrap_err().message, "BugText isn't running. Open it and try again.");
    }

    #[test]
    fn round_trip_over_socket() {
        let path = temp_socket("roundtrip");
        let _ = std::fs::remove_file(&path);
        let listener = UnixListener::bind(&path).unwrap();
        let thread = std::thread::spawn(move || {
            let (stream, _) = listener.accept().unwrap();
            let mut reader = BufReader::new(stream);
            let mut line = String::new();
            reader.read_line(&mut line).unwrap();
            let request: Value = serde_json::from_str(&line).unwrap();
            let response = json!({"id":request["id"],"ok":true,"result":{"tool":request["tool"]}});
            let mut stream = reader.into_inner();
            writeln!(stream, "{response}").unwrap();
        });
        let result = SocketForward::new(path.clone()).call("Codex", "search", json!({"query":"q"}));
        thread.join().unwrap();
        let _ = std::fs::remove_file(path);
        assert_eq!(result.unwrap(), json!({"tool":"search"}));
    }

    #[test]
    fn socket_error_passthrough() {
        let path = temp_socket("error");
        let _ = std::fs::remove_file(&path);
        let listener = UnixListener::bind(&path).unwrap();
        let thread = std::thread::spawn(move || {
            let (stream, _) = listener.accept().unwrap();
            let mut reader = BufReader::new(stream);
            let mut line = String::new();
            reader.read_line(&mut line).unwrap();
            let request: Value = serde_json::from_str(&line).unwrap();
            let response = json!({"id":request["id"],"ok":false,"error":"MCP is turned off in BugText Settings ▸ AI ▸ MCP server."});
            let mut stream = reader.into_inner();
            writeln!(stream, "{response}").unwrap();
        });
        let result = SocketForward::new(path.clone()).call("Agent", "read_note", json!({}));
        thread.join().unwrap();
        let _ = std::fs::remove_file(path);
        assert_eq!(result.unwrap_err().message, "MCP is turned off in BugText Settings ▸ AI ▸ MCP server.");
    }

    #[test]
    fn closed_without_reply_says_not_running() {
        let path = temp_socket("closed");
        let listener = UnixListener::bind(&path).unwrap();
        let thread = std::thread::spawn(move || {
            let (stream, _) = listener.accept().unwrap();
            // Closed first, so the retry finds nobody instead of racing the close.
            drop(listener);
            let mut reader = BufReader::new(stream);
            let mut line = String::new();
            reader.read_line(&mut line).unwrap();
        });
        let result = SocketForward::new(path.clone()).call("Agent", "read_note", json!({}));
        thread.join().unwrap();
        let _ = std::fs::remove_file(path);
        assert_eq!(result.unwrap_err().message, "BugText isn't running. Open it and try again.");
    }

    /// BugText quits between the connection and the first byte: nothing was sent, so even an
    /// edit may be tried again, and the agent hears that BugText isn't running.
    #[cfg(target_os = "macos")]
    #[test]
    fn closed_right_after_connecting_says_not_running() {
        let path = temp_socket("closed-early");
        let listener = UnixListener::bind(&path).unwrap();
        let stream = std::os::unix::net::UnixStream::connect(&path).unwrap();
        drop(listener);
        let _ = std::fs::remove_file(path);
        let error = super::with_timeouts(stream).expect_err("macOS refuses options on a closed connection");
        assert!(error.should_retry("update_note"));
        assert_eq!(error.into_tool_error("update_note").code, "not_running");
    }

    #[test]
    fn garbage_reply_is_invalid_reply() {
        let path = temp_socket("garbage");
        let listener = UnixListener::bind(&path).unwrap();
        let thread = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut reader = BufReader::new(stream.try_clone().unwrap());
            let mut line = String::new();
            reader.read_line(&mut line).unwrap();
            writeln!(stream, "not json").unwrap();
        });
        let result = SocketForward::new(path.clone()).call("Agent", "read_note", json!({}));
        thread.join().unwrap();
        let _ = std::fs::remove_file(path);
        assert_eq!(result.unwrap_err().message, "BugText sent an invalid reply.");
    }

    #[test]
    fn two_calls_reuse_one_connection() {
        let path = temp_socket("reuse");
        let listener = UnixListener::bind(&path).unwrap();
        let thread = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            drop(listener);
            stream.set_read_timeout(Some(std::time::Duration::from_secs(1))).unwrap();
            let mut reader = BufReader::new(stream.try_clone().unwrap());
            let mut requests = Vec::new();
            for _ in 0..2 {
                let mut line = String::new();
                reader.read_line(&mut line).unwrap();
                let request: Value = serde_json::from_str(&line).unwrap();
                requests.push(request);
                let response = json!({"id":requests.last().unwrap()["id"],"ok":true,"result":"ok"});
                writeln!(stream, "{response}").unwrap();
            }
            requests.len()
        });
        let mut forward = SocketForward::new(path.clone());
        assert_eq!(forward.call("Agent", "read_note", json!({})).unwrap(), json!("ok"));
        assert_eq!(forward.call("Agent", "read_note", json!({})).unwrap(), json!("ok"));
        assert_eq!(thread.join().unwrap(), 2);
        let _ = std::fs::remove_file(path);
    }

    /// A server that hangs up after reading the first request, then answers on a second connection.
    fn drop_first_then_answer(path: std::path::PathBuf) -> std::thread::JoinHandle<usize> {
        let listener = UnixListener::bind(&path).unwrap();
        std::thread::spawn(move || {
            let mut received = 0;
            for attempt in 0..2 {
                listener.set_nonblocking(attempt == 1).unwrap();
                let accepted = if attempt == 0 { listener.accept().ok() } else {
                    let deadline = std::time::Instant::now() + std::time::Duration::from_millis(500);
                    loop {
                        match listener.accept() {
                            Ok(pair) => break Some(pair),
                            Err(_) if std::time::Instant::now() < deadline => std::thread::sleep(std::time::Duration::from_millis(10)),
                            Err(_) => break None,
                        }
                    }
                };
                let Some((stream, _)) = accepted else { break };
                stream.set_nonblocking(false).unwrap();
                let mut reader = BufReader::new(stream);
                let mut line = String::new();
                reader.read_line(&mut line).unwrap();
                received += 1;
                if attempt == 1 {
                    let request: Value = serde_json::from_str(&line).unwrap();
                    let mut stream = reader.into_inner();
                    writeln!(stream, "{}", json!({"id":request["id"],"ok":true,"result":"ok"})).unwrap();
                }
            }
            received
        })
    }

    #[test]
    fn a_read_only_tool_is_retried_once_after_the_connection_drops() {
        let path = temp_socket("rr");
        let server = drop_first_then_answer(path.clone());
        let result = SocketForward::new(path.clone()).call("Agent", "read_note", json!({}));
        assert_eq!(server.join().unwrap(), 2);
        let _ = std::fs::remove_file(path);
        assert_eq!(result.unwrap(), json!("ok"));
    }

    #[test]
    fn a_write_is_not_replayed_after_the_request_was_sent() {
        for tool in ["update_note", "create_note"] {
            let path = temp_socket("nr");
            let server = drop_first_then_answer(path.clone());
            let error = SocketForward::new(path.clone()).call("Agent", tool, json!({})).unwrap_err();
            assert_eq!(server.join().unwrap(), 1, "{tool} was sent twice");
            let _ = std::fs::remove_file(path);
            assert_eq!(error.code, "unknown_outcome");
            assert!(error.message.contains("Read the note again before retrying"));
        }
    }

    #[test]
    fn only_read_only_tools_may_be_replayed() {
        for tool in ["list_files", "search", "get_selection", "read_note", "get_backlinks", "read_properties"] { assert!(replay_safe(tool), "{tool}"); }
        for tool in ["update_note", "create_note", "update_properties", "anything_new"] { assert!(!replay_safe(tool), "{tool}"); }
    }

    #[test]
    fn socket_path_rejects_long_path() {
        let path = std::path::PathBuf::from(format!("/{}", "x".repeat(120)));
        assert_eq!(socket_path(&path).unwrap_err(), "Socket path too long");
    }

    #[test]
    fn identifier_reads_bundle_identifier_from_xml() {
        let plist = "<plist><dict><key>CFBundleIdentifier</key><string>com.test.app</string></dict></plist>";
        assert_eq!(identifier_from(Some(plist), "fallback"), "com.test.app");
        assert_eq!(identifier_from(None, "dev.app"), "dev.app");
    }
}
