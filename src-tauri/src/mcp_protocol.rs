use crate::mcp_error::ToolError;
use serde_json::{json, Value};

pub trait Forward {
    fn call(&mut self, client: &str, tool: &str, args: Value) -> Result<Value, ToolError>;
}

pub struct Session {
    client: String,
}

pub const TOOLS: &[(&str, &str)] = &[
    ("list_files", "Lists text notes (.md, .markdown, .txt) in the folders open in BugText, and eligible open tabs. Each folder lists up to 2,000 notes per call: when an entry has truncated true, call again with its next_cursor as cursor for the next page."),
    ("search", "Searches notes in open folders, using live text from open tabs. Pass folder (an absolute path) to search only inside it."),
    ("get_selection", "Returns the focused tab's current selection and live text."),
    ("read_note", "Returns a note's live text from BugText, including unsaved typing, and its revision. Reaches notes in open folders and loose notes open in Simple. Give an absolute path to a .md, .markdown or .txt note of at most 1,000,000 bytes (UTF-8). For a long note pass from_line (1-based) and line_count: the reply holds those lines, total_lines, next_from_line (null at the end) and the whole note's revision."),
    ("update_note", "Updates a note in an open folder or a loose note open in Simple, using its live text when open. Give an absolute path to a .md, .markdown or .txt note; the result must stay at most 1,000,000 bytes (UTF-8). Either edits, or text with revision: edits replace exact text found once (add revision to refuse if the note changed since you read it); text replaces the whole note and needs the revision read_note returned. Refused, with nothing changed, if the note changes while the edit is applied or BugText cannot save a recovery copy first. Errors carry a code; after timeout or unknown_outcome, read the note again before retrying."),
    ("create_note", "Creates a new text note inside an open folder in BugText and returns its revision. Give an absolute path ending in .md, .markdown or .txt; text at most 1,000,000 bytes (UTF-8). Refused with code exists if anything is already at that path."),
    ("get_backlinks", "Lists the links other notes have to a note, from the widest open folder that holds it: path, line, link text and the line they are on (cut at 240 characters), sorted by path. Uses saved text. Give an absolute path to a .md or .markdown note. total counts them all; truncated true means there are more than limit; incomplete true means some notes in the folder could not be indexed."),
    ("read_properties", "Returns a note's properties (YAML front matter) as an object, with the note's revision, without its text. Uses live text from an open tab. An empty object means it has none; properties null comes with problem, which names the line that is not valid YAML. Give an absolute path to a .md or .markdown note."),
    ("update_properties", "Changes properties (YAML front matter) of a note and leaves its other properties, comments and text as they are. set maps names to text, numbers, true, false, null or lists of texts; remove lists names, and a name the note does not have is ignored. All changes are made or none. Add the revision from read_properties or read_note to refuse if the note changed since. Same access, recovery copy and refusals as update_note."),
];

impl Session {
    pub fn new() -> Self {
        Self { client: "Agent".to_string() }
    }

    pub fn handle(&mut self, line: &str, fwd: &mut dyn Forward) -> Option<String> {
        let request: Value = match serde_json::from_str(line) {
            Ok(value) => value,
            Err(error) => return Some(encode(json!({"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":error.to_string()}}))),
        };
        let id = request.get("id").cloned();
        let Some(method) = request.get("method").and_then(Value::as_str) else {
            return id.map(|id| encode(json!({"jsonrpc":"2.0","id":id,"error":{"code":-32600,"message":"Invalid Request"}})));
        };
        if method.starts_with("notifications/") {
            return None;
        }
        let id = id?;
        let params = request.get("params").cloned().unwrap_or_else(|| json!({}));
        let result = match method {
            "initialize" => {
                let raw = params.get("clientInfo").and_then(|info| info.get("name")).and_then(Value::as_str);
                self.client = client_label(raw);
                json!({
                    "protocolVersion": params.get("protocolVersion").and_then(Value::as_str).unwrap_or("2025-06-18"),
                    "capabilities": {"tools": {}},
                    "serverInfo": {"name":"bugtext", "version": env!("CARGO_PKG_VERSION")}
                })
            }
            "tools/list" => json!({"tools": TOOLS.iter().map(|(name, description)| json!({
                "name": name,
                "description": description,
                "inputSchema": schema(name)
            })).collect::<Vec<_>>()}),
            "tools/call" => {
                let name = params.get("name").and_then(Value::as_str).unwrap_or("");
                let args = params.get("arguments").cloned().unwrap_or_else(|| json!({}));
                let called = if TOOLS.iter().any(|(tool, _)| *tool == name) {
                    fwd.call(&self.client, name, args)
                } else {
                    Err(ToolError::new("invalid_args", "Unknown tool."))
                };
                match called {
                    Ok(value) => json!({"content":[{"type":"text","text":value.to_string()}],"isError":false}),
                    Err(error) => json!({"content":[{"type":"text","text":error.to_json().to_string()}],"isError":true}),
                }
            }
            _ => return Some(encode(json!({"jsonrpc":"2.0","id":id,"error":{"code":-32601,"message":"Method not found"}}))),
        };
        Some(encode(json!({"jsonrpc":"2.0","id":id,"result":result})))
    }
}

fn encode(value: Value) -> String {
    serde_json::to_string(&value).unwrap_or_else(|_| "{}".to_string())
}

pub fn client_label(raw: Option<&str>) -> String {
    let Some(name) = raw.map(str::trim).filter(|name| !name.is_empty()) else {
        return "Agent".to_string();
    };
    let lower = name.to_lowercase();
    if lower.contains("claude") {
        "Claude Code".to_string()
    } else if lower.contains("codex") {
        "Codex".to_string()
    } else {
        name.chars().take(40).collect()
    }
}

const PATH: &str = "Absolute path to a .md, .markdown or .txt note.";

const MARKDOWN_PATH: &str = "Absolute path to a .md or .markdown note.";

pub fn schema(name: &str) -> Value {
    match name {
        "list_files" => json!({"type":"object","properties":{
            "folder":{"type":"string","description":"Absolute path of a folder inside an open folder, to list only it."},
            "cursor":{"type":"string","description":"next_cursor from a truncated entry of an earlier call, to get the next page. Leave out for the first page."}
        }}),
        "search" => json!({"type":"object","properties":{"query":{"type":"string"},"limit":{"type":"integer","minimum":1,"maximum":20},"folder":{"type":"string","description":"Absolute path of a folder inside an open folder."}},"required":["query"]}),
        "get_selection" => json!({"type":"object","properties":{}}),
        "read_note" => json!({"type":"object","properties":{
            "path":{"type":"string","description":PATH},
            "from_line":{"type":"integer","minimum":1,"description":"First line to return, counting from 1. Leave out to read the whole note."},
            "line_count":{"type":"integer","minimum":1,"description":"How many lines to return from from_line. Leave out to read to the end."}
        },"required":["path"]}),
        // Exactly one of edits or text; text needs revision. Said in words and with
        // dependentRequired, because some clients refuse a top-level oneOf or anyOf.
        "update_note" => json!({"type":"object","properties":{
            "path":{"type":"string","description":PATH},
            "edits":{"type":"array","minItems":1,"description":"Use instead of text. Each old must appear exactly once; edits apply in order.","items":{"type":"object","properties":{"old":{"type":"string","minLength":1},"new":{"type":"string"}},"required":["old","new"]}},
            "text":{"type":"string","description":"Use instead of edits: the whole new note. Needs revision."},
            "revision":{"type":"string","description":"The revision read_note returned. Required with text; optional with edits, where it refuses the edit if the note changed."}
        },"required":["path"],"dependentRequired":{"text":["revision"]}}),
        "create_note" => json!({"type":"object","properties":{"path":{"type":"string","description":PATH},"text":{"type":"string"}},"required":["path","text"]}),
        "get_backlinks" => json!({"type":"object","properties":{
            "path":{"type":"string","description":MARKDOWN_PATH},
            "limit":{"type":"integer","minimum":1,"maximum":200,"description":"Most links to return. 50 when left out."}
        },"required":["path"]}),
        "read_properties" => json!({"type":"object","properties":{"path":{"type":"string","description":MARKDOWN_PATH}},"required":["path"]}),
        "update_properties" => json!({"type":"object","properties":{
            "path":{"type":"string","description":MARKDOWN_PATH},
            "set":{"type":"object","description":"Property names and their new values: text, number, true, false, null or a list of texts. At most 100 names in set and remove together."},
            "remove":{"type":"array","items":{"type":"string"},"description":"Names of properties to remove."},
            "revision":{"type":"string","description":"The revision read_properties or read_note returned. Refuses the change if the note changed since."}
        },"required":["path"]}),
        _ => json!({"type":"object","properties":{}}),
    }
}

#[cfg(test)]
mod tests {
    use super::{client_label, schema, Forward, Session, TOOLS};
    use crate::mcp_error::ToolError;
    use serde_json::{json, Value};

    struct FakeForward {
        result: Result<Value, ToolError>,
        clients: Vec<String>,
    }

    impl Forward for FakeForward {
        fn call(&mut self, client: &str, _tool: &str, _args: Value) -> Result<Value, ToolError> {
            self.clients.push(client.to_string());
            self.result.clone()
        }
    }

    #[test]
    fn initialize_reports_tools_capability() {
        let mut session = Session::new();
        let mut fwd = FakeForward { result: Ok(json!({})), clients: vec![] };
        let response = session.handle(r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","clientInfo":{"name":"claude-code"}}}"#, &mut fwd).unwrap();
        let value: Value = serde_json::from_str(&response).unwrap();
        assert_eq!(value["result"]["serverInfo"]["name"], "bugtext");
        assert!(value["result"]["capabilities"]["tools"].is_object());
        assert_eq!(value["result"]["protocolVersion"], "2025-06-18");
        session.handle(r#"{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"read_note","arguments":{}}}"#, &mut fwd);
        assert_eq!(fwd.clients, ["Claude Code"]);
    }

    #[test]
    fn notification_gets_no_reply() {
        let mut session = Session::new();
        let mut fwd = FakeForward { result: Ok(json!({})), clients: vec![] };
        assert!(session.handle(r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#, &mut fwd).is_none());
    }

    #[test]
    fn tools_list_names_every_tool() {
        let mut session = Session::new();
        let mut fwd = FakeForward { result: Ok(json!({})), clients: vec![] };
        let response = session.handle(r#"{"jsonrpc":"2.0","id":1,"method":"tools/list"}"#, &mut fwd).unwrap();
        let value: Value = serde_json::from_str(&response).unwrap();
        let tools = value["result"]["tools"].as_array().unwrap();
        let names: Vec<_> = tools.iter().map(|tool| tool["name"].as_str().unwrap()).collect();
        assert_eq!(names, ["list_files", "search", "get_selection", "read_note", "update_note", "create_note", "get_backlinks", "read_properties", "update_properties"]);
        assert!(tools.iter().all(|tool| tool["inputSchema"]["type"] == "object"));
    }

    #[test]
    fn tools_call_success_wraps_text() {
        let mut session = Session::new();
        let mut fwd = FakeForward { result: Ok(json!({"a":1})), clients: vec![] };
        let response = session.handle(r#"{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"read_note","arguments":{}}}"#, &mut fwd).unwrap();
        let value: Value = serde_json::from_str(&response).unwrap();
        assert_eq!(value["result"]["content"][0]["type"], "text");
        assert_eq!(serde_json::from_str::<Value>(value["result"]["content"][0]["text"].as_str().unwrap()).unwrap(), json!({"a":1}));
        assert_eq!(value["result"]["isError"], false);
    }

    #[test]
    fn tools_call_error_is_tool_error() {
        let mut session = Session::new();
        let mut fwd = FakeForward { result: Err(ToolError::new("failed", "x")), clients: vec![] };
        let response = session.handle(r#"{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"read_note","arguments":{}}}"#, &mut fwd).unwrap();
        let value: Value = serde_json::from_str(&response).unwrap();
        assert_eq!(value["result"]["isError"], true);
        assert_eq!(value["result"]["content"][0]["text"], r#"{"code":"failed","error":"x"}"#);
    }

    #[test]
    fn unknown_method_is_jsonrpc_error() {
        let mut session = Session::new();
        let mut fwd = FakeForward { result: Ok(json!({})), clients: vec![] };
        let response = session.handle(r#"{"jsonrpc":"2.0","id":1,"method":"nope"}"#, &mut fwd).unwrap();
        let value: Value = serde_json::from_str(&response).unwrap();
        assert_eq!(value["error"]["code"], -32601);
    }

    #[test]
    fn errors_carry_a_code_next_to_the_message() {
        let mut session = Session::new();
        let mut fwd = FakeForward { result: Err(ToolError::new("conflict", "changed")), clients: vec![] };
        let response = session.handle(r#"{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"update_note","arguments":{}}}"#, &mut fwd).unwrap();
        let value: Value = serde_json::from_str(&response).unwrap();
        assert_eq!(value["result"]["isError"], true);
        let text: Value = serde_json::from_str(value["result"]["content"][0]["text"].as_str().unwrap()).unwrap();
        assert_eq!(text, json!({"code":"conflict","error":"changed"}));
        let unknown = session.handle(r#"{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"nope","arguments":{}}}"#, &mut fwd).unwrap();
        assert!(unknown.contains(r#"\"code\":\"invalid_args\""#));
    }

    #[test]
    fn schemas_document_paths_limits_and_paging() {
        let update = schema("update_note");
        assert_eq!(update["dependentRequired"], json!({"text":["revision"]}));
        assert!(update.get("oneOf").is_none() && update.get("anyOf").is_none(), "top-level oneOf/anyOf breaks some clients");
        assert!(update["properties"]["revision"]["description"].as_str().unwrap().contains("edits"));
        assert_eq!(schema("read_note")["properties"]["from_line"]["minimum"], 1);
        assert_eq!(schema("read_note")["properties"]["line_count"]["minimum"], 1);
        assert_eq!(schema("list_files")["properties"]["cursor"]["type"], "string");
        for tool in ["read_note", "update_note", "create_note"] {
            let description = TOOLS.iter().find(|(name, _)| *name == tool).unwrap().1;
            assert!(description.contains("absolute path"), "{tool}");
            assert!(description.contains(".md, .markdown or .txt"), "{tool}");
            assert!(description.contains("1,000,000 bytes"), "{tool}");
            assert!(schema(tool)["properties"]["path"]["description"].as_str().unwrap().contains("Absolute"), "{tool}");
        }
        assert!(TOOLS.iter().find(|(name, _)| *name == "update_note").unwrap().1.contains("Either edits, or text with revision"));
        for tool in ["get_backlinks", "read_properties", "update_properties"] {
            assert!(schema(tool)["properties"]["path"]["description"].as_str().unwrap().contains(".md or .markdown"), "{tool}");
            assert_eq!(schema(tool)["required"], json!(["path"]), "{tool}");
        }
    }

    #[test]
    fn client_label_cases() {
        assert_eq!(client_label(Some("claude-code")), "Claude Code");
        assert_eq!(client_label(Some("Codex-MCP")), "Codex");
        assert_eq!(client_label(None), "Agent");
        assert_eq!(client_label(Some(&"x".repeat(60))).len(), 40);
    }
}
