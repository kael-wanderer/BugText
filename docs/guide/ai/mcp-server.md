---
title: Connect an AI agent
summary: Let Claude Code or Codex read and edit your notes through BugText's MCP server.
---

AI agents in the terminal, such as Claude Code and Codex CLI, can work with your notes through BugText. They see the same text you see, including what you have typed but not saved, and every change they make goes through BugText's safety nets.

## When to use it

- You work with Claude Code or Codex in a terminal and want it to read or update your notes.
- You want an agent's edits to land in your open tabs as normal edits, not as files changed underneath you.

## How to use it

1. Open Settings ▸ AI ▸ **MCP server**.
2. Turn on **Allow agents to connect**. BugText must be running for agents to reach it.
3. Next to **Claude Code** or **Codex CLI**, click **Register**. It shows **Registered** when done. To set up another client by hand, **Copy** the command shown.
4. In the agent, ask it to use BugText, for example "search my BugText notes for the Q4 plan".

The agent can then:

| Tool | Does |
|---|---|
| `list_files` | List the notes in open folders and eligible open tabs |
| `search` | Search notes in open folders, or in one folder inside them |
| `get_selection` | Read what you have selected in the focused tab |
| `read_note` | Read a note in an open folder or an open tab, including unsaved typing |
| `update_note` | Change a note in an open folder or an open tab |
| `create_note` | Create a new note in an open folder |
| `get_backlinks` | List the links other notes have to a note |
| `read_properties` | Read a note's properties without its text |
| `update_properties` | Change or remove properties and leave the rest of the note as it is |

## For agent authors

- Paths are absolute. Notes are `.md`, `.markdown` or `.txt` files of at most 1,000,000 bytes (UTF-8).
- `list_files` lists up to 2,000 notes per folder. When an entry has `truncated: true`, call it again with that entry's `next_cursor` as `cursor` to get the next page.
- `read_note` returns the whole note and its `total_lines`. For a long note, pass `from_line` (counting from 1) and `line_count`: the reply holds those lines, `next_from_line` (empty at the end) and the `revision` of the whole note.
- `update_note` takes either `edits` (exact text found once, replaced in order) or `text` with the `revision` from `read_note`. `edits` can carry a `revision` too, and are then refused if the note changed since it was read. If you type in the note while an agent's edit is being applied, the edit is refused and your typing stays.
- `create_note` creates a note only if nothing is at that path yet, and returns its `revision`.
- `get_backlinks` returns the path, line, link text and the line around each link, up to `limit` (50 unless you say otherwise, at most 200). `total` counts them all. It reads saved text, from the widest open folder that holds the note, and leaves out notes that match **Never send to AI**. `incomplete: true` means some notes in the folder could not be indexed.
- `read_properties` returns the `properties` as an object and the `revision` of the whole note. When the properties are not valid YAML, `properties` is empty (`null`) and `problem` names the line.
- `update_properties` takes `set` (names and values: text, a number, true, false, `null` or a list of texts), `remove` (names), or both, for up to 100 properties. It makes every change or none, and keeps comments, order and the note's text. Pass the `revision` to refuse the change if the note changed since.
- The three tools for links and properties work on `.md` and `.markdown` notes only.

Every refusal carries a `code` next to the message, so an agent can act on it:

| Code | Means |
|---|---|
| `outside_folder` | The path is outside the accessible folders and tabs, or is hidden. The response keeps file existence private. |
| `not_found` | No note at that path inside an open folder |
| `extension` | Not a `.md`, `.markdown` or `.txt` note, or a `.txt` file given to a tool for links or properties |
| `too_large` | The note, or the result of the edit, is over 1,000,000 bytes |
| `invalid_args` | A missing or malformed parameter, or a cursor BugText did not make |
| `out_of_range` | `from_line` is past the end of the note |
| `edit_failed` | An `old` text was not found, or was found more than once; or a property could not be changed on its own |
| `stale_revision` | The note changed since the agent read it |
| `conflict` | The note changed while the edit was being applied, or another app changed the file while the note has unsaved text in BugText; nothing was written |
| `exists` | `create_note` found something at that path already |
| `snapshot_failed` | The recovery copy could not be saved, so nothing was changed |
| `timeout`, `unknown_outcome` | BugText did not answer, or the connection broke after the request was sent |
| `not_running`, `disabled` | BugText is not running, or agents are turned off in Settings |
| `failed`, `invalid_reply` | Anything else went wrong; the message says what |

After `timeout` or `unknown_outcome`, a change may or may not have been made. Read the note again before retrying; BugText never sends `update_note`, `update_properties` or `create_note` a second time on its own.

## What it will not do

- Agents reach notes in open folders and loose notes open in Simple. A Workspace tab outside the project's roots stays outside that project's automation scope. `list_files` reports eligible open tabs and folders. `search` covers the open folders. `get_selection` reads an eligible focused tab.
- An agent never writes underneath an open tab. It edits through the tab, as one undo step, then saves, and BugText shows a notice. Before an agent's edit, open or closed, BugText takes a snapshot you can restore from version history. If that snapshot cannot be saved, the edit is refused and the note stays as it was.
- An agent's edit does not replace what another app wrote. If the file of an open note changed on disk, BugText takes the new text into the tab first. If the tab has unsaved text as well, the edit is refused until you save or reload the note.
- Changes made by an agent are listed in the [Review queue](../reading/review-queue.md).
- **Remove** unregisters a client; turning off **Allow agents to connect** stops all of them.

## Next steps

- [Check what an AI agent changed](../recipes/check-what-ai-changed.md)
- [Privacy](../reference/privacy.md)
