//! MCP refusals: a stable machine-readable `code` plus the human message.
//! Codes never tell an agent whether a denied path exists.

use serde_json::{json, Value};

pub const OUTSIDE: &str = "That path is outside the folders open in BugText.";
pub const EXTENSION: &str = "Only .md, .markdown and .txt notes are supported.";
pub const CREATE_NEEDS_ROOT: &str = "Creating notes needs a folder open in BugText.";
pub const NOT_FOUND: &str = "No note at that path.";
pub const DISABLED: &str = "MCP is turned off in BugText Settings ▸ AI ▸ MCP server.";
pub const TIMEOUT: &str = "BugText didn't answer in time, so the outcome is unknown: a change may or may not have been made. Read the note again before retrying.";
pub const BAD_CURSOR: &str = "That cursor is not valid. List the files again without it.";

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ToolError {
    pub code: String,
    pub message: String,
}

impl ToolError {
    pub fn new(code: &str, message: &str) -> Self {
        Self { code: code.to_string(), message: message.to_string() }
    }

    /// Codes the refusals Rust itself raises; any other text is a plain failure.
    pub fn from_message(message: &str) -> Self {
        let code = match message {
            OUTSIDE | CREATE_NEEDS_ROOT => "outside_folder",
            EXTENSION => "extension",
            NOT_FOUND => "not_found",
            DISABLED => "disabled",
            TIMEOUT => "timeout",
            BAD_CURSOR => "invalid_args",
            _ => "failed",
        };
        Self::new(code, message)
    }

    /// A reply from the app, which may carry its own code.
    pub fn from_reply(code: Option<&str>, message: &str) -> Self {
        match code.filter(|code| !code.is_empty() && code.len() <= 40 && code.bytes().all(|b| b.is_ascii_lowercase() || b == b'_')) {
            Some(code) => Self::new(code, message),
            None => Self::from_message(message),
        }
    }

    pub fn to_json(&self) -> Value {
        json!({"code": self.code, "error": self.message})
    }
}

impl From<String> for ToolError {
    fn from(message: String) -> Self { Self::from_message(&message) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn known_messages_get_codes() {
        assert_eq!(ToolError::from_message(OUTSIDE).code, "outside_folder");
        assert_eq!(ToolError::from_message(CREATE_NEEDS_ROOT).code, "outside_folder");
        assert_eq!(ToolError::from_message(EXTENSION).code, "extension");
        assert_eq!(ToolError::from_message(NOT_FOUND).code, "not_found");
        assert_eq!(ToolError::from_message(TIMEOUT).code, "timeout");
        assert_eq!(ToolError::from_message("disk on fire").code, "failed");
    }

    #[test]
    fn reply_codes_are_kept_only_when_well_formed() {
        assert_eq!(ToolError::from_reply(Some("conflict"), "x").code, "conflict");
        assert_eq!(ToolError::from_reply(Some("Not A Code!"), OUTSIDE).code, "outside_folder");
        assert_eq!(ToolError::from_reply(None, "x").code, "failed");
    }

    #[test]
    fn timeout_says_the_outcome_is_unknown() {
        assert!(TIMEOUT.contains("outcome is unknown"));
        assert!(TIMEOUT.contains("Read the note again before retrying"));
    }
}
