# BugText architecture notes

Per-feature notes on how BugText is built: where state lives, which file owns what,
and the conventions that are not obvious from the code. Read the paragraphs for the
area you are about to change; `CLAUDE.md` holds the rules that apply everywhere.

Tauri 2 + Rust native shell; plain-TypeScript frontend (no framework) wired by a
thin `main.ts`. One responsibility per file.

Data flow: edit → 300ms debounce → `renderMarkdown` → preview pane + word count.
`Cmd+S` → `pickSavePath` (when untitled) → `writeFile` → IPC `save_file`. `Cmd+O` →
dialog → IPC `read_file` → editor.
View mode + zoom persist to `localStorage` (`bugtext.ui`).

Native menu contents live in `menu.rs`. Two non-obvious conventions: the View menu's
Soft Wrap and Font/Size/Theme submenus drive `settings.json` (and `sync_view_menu`
reflects settings back into the menu checks), and the command/file palette is **`⌘K`
only** — `⌘P` is the preview toggle.

BugText has two stable native document window types. Simple shows loose documents
with the existing editor, isolated HTML preview, Mermaid and PDF engines. Its shell
is scoped by `data-window-kind` in `simple-window.ts` and `simple-window.css`.
Workspace keeps the Workbench and its project root. Each native window can still
contain Main and Sub panes. The label `main` is the first native window.

`window_router.rs` collects argv and macOS Opened paths through the first native
event pass. An explicit launch bypasses unrelated restoration. Warm file opens
prefer an existing canonical owner, then the most recently focused Simple window.
General's Active option uses the focused eligible document window instead.
Folder opens use the Dock folder handoff and named-workspace claims. File requests
stay in per-window queues until the scoped consumer in `window-opening.ts` acknowledges
them. Explorer, links and document drops retain their local entry points.
The application menu still offers the system file-association commands.

Editor settings live at `<app config dir>/settings.json`. `createSettingsStore`
(`settings-store.ts`) loads the file, holds the settings in use and decides what a window
refreshes: `save` for the settings screen, `change` for menus and commands, `reread` after
another window wrote the file, `useText` when it was saved in a tab, `set` to replace
without applying. AI settings live in
`<app config dir>/agent.json` version 2: `connections`, per-feature `enabled` and
`uses`, `localCli`, and `maxContextChars`. Legacy `ai.json` migrates to that name;
v1 settings receive an `agent.v1.json` backup. Startup persists v2 only after
legacy key transfers succeed; malformed files and failed transfers retain the
original for a retry. API keys are never in the v2 file.

**Saved API keys** (`secrets.rs`) live in `<app config dir>/credentials.json`
(`secret_file.rs`, mode 0600, replaced in one step). Each key is encrypted with HPKE
to a private key made in this Mac's Secure Enclave (`secure_enclave.rs`, calling the
CryptoKit wrapper in `native/secure_enclave.swift`, which `build.rs` compiles) and bound to its id.
The file holds only the enclave's handle for that key, so a copy is useless on another
Mac. It does not depend on the app's signature, so updates cause no password prompt.
It does not protect against another program running as the same user.
- A key an older build left in the Keychain moves to the file the first time it is
  read, and leaves the Keychain once the file has been read back. `empty` lists ids
  without a key, so the Keychain is asked at most once about each.
- A file this Mac cannot open (new Mac, damage, newer version) reads as "no key". The
  next save copies it to `credentials.unreadable.json` and starts a new one.
- Without a Secure Enclave, or before macOS 14, keys stay in the Keychain. A failed
  save never falls back to it.

Settings is a full-window screen (`src/settings-screen/`) laid over the workbench:
`⌘,` / BugText ▸ Settings… / the title-bar Settings button open it, and Esc, `⌘[`, Back, the
gear or `⌘,` leave it. Opening only toggles a body class, so the editor never resizes and
tabs, unsaved text, cursor, scroll and split survive. The rail is drawn as a header under the title row (`workbench.css`): Back and the title, a horizontal category row and the search across every page; pages are centred up to 1150 px and start under the header (`--st-head-h`, kept by a ResizeObserver). AI sub-pages are a separate `.st-subnav` list shown only on the AI page (left of it, stacked above it under 850 px; `body.settings-ai-sub`). General shows the four font surfaces as one matrix (`.st-font-matrix`), each cell keeping its own `data-setting` id. Pages in fixed order: General,
Editing, Export, Git, Themes, Shortcuts, AI (Use for, Actions, Context, Local CLI, API providers and
MCP server sub-pages, plus search over `registry.ts`; every row carries `data-setting="<entry id>"` matching a registry entry). Esc leaves only when
no page is recording a shortcut (`blocksEscape`) and focus is not in a text field. User
strings (font, theme, agent, model names) render via `textContent`/`.value`, never
`innerHTML`. General's "Open settings.json / agent.json" buttons open the file as a
normal tab and leave the screen; saving applies it. AI ▸ Use for has aligned
engine/model/effort controls and on/off switches for Chat, Proofread, Rewrite,
Summarize, and Generate outline. Local CLI detects Claude Code, Codex CLI and Pi,
including Claude accounts and advanced proxy/custom paths. API providers offers
connection presets, model discovery and text-model tests. UI key badges use
`has_secret`; key inputs are never prefilled. Connection addresses require HTTPS,
except loopback HTTP. Changing an address clears its key and cached models.

Named workspaces are stored in the fixed `<app config dir>/workspaces.json` managed by Rust; every change uses `updateWorkspaces`, which re-reads the file before writing. A native window registry tracks claims, owners and pending workspace windows. Last-session and named workspace restores share `restoreLayout`. The serialized,
versioned `window-sessions.json` stores window membership, layout references and
focus order. Migration leaves `bugtext.ui` intact. The old named-workspace `reopen`
list remains a compatibility input. Explicit native closes remove window membership.
General controls Workspace and Simple restoration independently. Recent files keep
bounded reading history, which is removed with the corresponding recent entry.

`window_quit.rs` waits for document windows to acknowledge recovery writes and
session flushes before quitting. On macOS the application delegate defers native
termination until the barrier finishes. Only windows that declared readiness are
asked; one that is still starting holds no edits and is skipped, and a window
destroyed during the wait stops counting. A failed write or a timeout cancels the
attempt so the user can retry. Opens queued for a window that closes before
acknowledging them are reported as failures. Simple windows load AI settings
shortly after their first document appears. Their AI panel starts closed (`startingUi`)
and shows only while an AI command has it open; Settings and that panel sit inside
`.workbench`, so the start screen hides `#editorarea`, never the workbench.
When WebKit stops a window's page, Tauri loads it again in the same window. The router
remembers the session each page runs (`Page`), so `take_window_session` returns it on a
restart, after clearing the old page's tabs and unfinished moves; the window comes back
with its documents and shows its waiting drafts. A second stop within 60 seconds starts
the window empty, because one of its documents may be the cause.
A draft's id comes from its file path, so a page overwrites or clears only drafts it owns
(`ownDrafts` in `recovery.ts`); a waiting one is set aside under its own id first.
The native window registry elects one ready document window to present recovery
and hands presentation to a surviving document window when the owner closes.
In the frontend, `startup-plan.ts` decides what a new window shows (explicit files and
folders, a handed-over or saved session, a named workspace), and `boot` in `main.ts`
carries it out. `window-closing.ts` handles close and quit, `window-session.ts` saves the
window's layout, and `tab-move.ts` gives up or installs a moved tab.
Cross-window tab moves use a target-scoped transaction in `tab_transfer.rs` and
preserve the tab ID, draft, clean baseline, view and reading position. The source
keeps its buffer until the recipient installs the tab and acknowledges ownership.
The recipient rolls back a staged tab if acknowledgement fails. Dirty text is
persisted to Recovery before commit. Pending saves and PDF
editing block a move, and the chooser warns about editor undo history.

The MCP bridge runs as `--mcp` on stdio and forwards tool calls over a private
Unix socket to the running app. It sends a request again only if it never reached the
app, or if the tool only reads (`replay_safe`); a broken connection after an
`update_note` or `create_note` was sent returns `unknown_outcome`. Rust confines every
path to reported open folders and eligible open tabs. A loose tab in Simple is
eligible while open. A Workbench tab outside its project's roots stays outside
that project's automation scope. Note requests go to the window that holds the document in the native ownership record
(`route`), not the one that last reported it, so they follow a moving tab. The bridge answers
file listings one page at a time (`mcp_list.rs`, opaque `cursor` / `next_cursor`).
Webviews read live tabs (`read_note` can return a line range, `line-range.ts`),
snapshot and save edits, and report recent activity. An edit to an open tab is applied
only if the tab's text still matches what the edit was computed from after the
snapshots are saved. A closed note is written only if the disk still holds that text
(`mcp_write_note`), and `create_note` creates only if nothing is at the path, by
hard-linking a full temporary file into place (`mcp_create_note`,
`files::create_atomic_at`; on disks without hard links an exclusive create claims the
name first). `update_properties` (`mcp/properties.ts`) goes through the same `changeNote` in
`handler.ts` as `update_note`, so revision, recovery copy, conflict checks and Undo are
one route. `get_backlinks` (`mcp/backlinks.ts`) is answered by the window with the widest
folder holding the note (`backlink_window`), not the one that has it open, from the link
index, without notes excluded from AI. A new note tool declares its access in `note_access`
and, if it only reads, in `replay_safe`.
Every refusal carries a stable code next to its message (`mcp_error.rs`,
`src/mcp/errors.ts`); `not_found` is given only where a create would be allowed, so a
refusal never tells whether a path outside the folders exists. The socket is available
only while `settings.json` has `mcp.enabled: true`; Settings ▸ AI ▸ MCP server also
manages terminal client registration.
`codex exec` requires per-tool approval before using MCP tools.

Review queue (`src-tauri/src/review_model.rs`, `review_store.rs`, `src/review/`): Rust alone
decides review state; the frontend renders the snapshot it gets back and sends mark,
later, dismiss and restore requests. State lives per folder in memory behind one mutex
and on disk under `<app config dir>/review/<folder-id>/` (`index.json`, plus
`blobs/<sha256>.txt` holding the text of each reviewed version). `review_open` loads the
index when a folder is set. Every full workspace refresh passes the folder's file list
(skipped while the list still belongs to another folder) and its context-excluded notes
to `review_scan` without awaiting it; a record is removed only when its note is gone
from disk (checked twice, 100 ms apart, since some apps save by deleting and writing again), no
longer tracked, or excluded, never because a list omitted it; an empty first list of a folder
that holds notes is not taken as the baseline; Rust stats
each tracked file, hashes only those whose size or modification time changed, and reads
and hashes with no lock held. `write_atomic_at` (and `create_file_at`, template and link
note creation) call a hook before and after the write, so a write BugText makes itself
counts as the owner's: the reviewed version moves only if the note was Reviewed before
the save, and a change on disk that no scan has seen yet is recorded first. The hook
covers every open folder that holds the file (folders can be nested), swallows every error and never blocks a save; the store writes its own files with
`write_atomic_raw` so it never re-enters the hook. A coding CLI run's summary card compares
before/after `FolderScan` values (`ai/run-summary.ts`: `state`, `failed`, `listed`,
`complete`); `diffScans` leaves out files either scan could not check and returns nothing
when a listing failed, and the card then says the list may be incomplete. Deleted files are
listed; changed files `isReviewTracked` rejects (such as `.txt`) are marked "not in review
queue". Its link to the unfiltered queue says "Open review queue". MCP saves and coding CLI runs leave a
route hint (`review_expect`, kept 60 s, taken back with `review_unexpect` when an MCP write fails) so their writes are labelled MCP or AI panel
run instead of owner; scans pause while a CLI run is active (at most 15 minutes). Line
counts are computed outside the lock with a 50 ms diff deadline; the hook stays idle
until a folder's first scan has baselined it; close and reset raise a per-folder
generation so a scan already running cannot bring the folder back. Each snapshot carries a rising
`seq`; the controller drops one older than what it shows. The Reading view
skips change marks when the two texts are too large for the line diff. The first scan of a folder
records every file as a baseline and queues nothing. Files over 2 MB (hashed as a
stream) or not UTF-8 keep a digest only. Later and Dismissed are dropped once a note
matches its reviewed version. Tracked: `.md`, `.markdown`, `.html`, `.htm`; not tracked: PDFs, paths with
a hidden component, and notes matched by `context.exclude`. Settings ▸ General ▸ Review
queue (`review.track`) turns it off.

Capture while reading (`src/capture/`): selecting text in a Markdown note shows a small
menu (Excerpt, Task, Ask AI, Copy link). `trigger.ts` and the tiny `link-quote.ts`,
`paths.ts` and `notes-button.ts` load at startup; the menu, sheet, note picker, writer and
`controller.ts` (the flow) load on first use. `selection.ts` reads the passage and its
source line from the preview (nearest `data-line`) or the editor. `format.ts` writes the
plain Markdown: an excerpt is a quote ending `> — [Title › Heading](path#anchor) · date`,
a task is `- [ ] text ([source](path#anchor))`. Targets (`targets.ts`) are the companion
note beside the document (`<stem>.notes.md`; an HTML page keeps its extension,
`page.html.notes.md`, or goes on in an older `page.notes.md` whose `about:` names the page:
`findCompanion` in `paths.ts`), today's `Daily/YYYY-MM-DD.md`, or a chosen
note, remembered per folder in `settings.json` under `capture.targets` (50 folders).
`write.ts` is the only writer, with three routes the review hook counts as the owner's:
a target open in a tab changes through `editor.appendText` (one undo step, no disk write);
a closed note gets a "Before capture" Recovery snapshot, then `append_note`; a missing note
is created with `create_from_template`, which never overwrites (a returned "<stem> 2.md"
is reported and opened). Following a capture link (`links/follow.ts` with `captureQuote`)
opens the source at the heading, then `capture/follow.ts` finds the quote again
(whitespace runs compare equal, from the heading's line onward, then the whole note) and
highlights it with the CSS Custom Highlight API (`::highlight(capture-quote)`, 4 s), so the
sanitized preview DOM is never changed; in editor-only view it selects the source range.
`open` returns the window it used, so a ⌘-click into the Sub pane jumps and highlights
there. The Notes button counts excerpt and note lines in the companion note.

Trust and resume (`src/lifecycle/`, `src/task-inbox/`, `src/overview/`): a note's
`status` (draft, current, superseded, case-insensitive), `superseded_by` (a relative path
or Markdown link) and `review_by` (YYYY-MM-DD) are read by `lifecycle/model.ts`, the one
piece loaded at startup. `main.ts` keeps `statusByPath` from the link index for the chip
after a tab's name (`lifecycle/chip.ts`, also on the properties card) and for AI folder
search. The Reading view bar (`bar.ts`, kept current per window by `bars.ts`) says "Superseded by <name>" with Open
(`open.ts` opens only `.md` notes inside the folder) and "Review was due <date>".
Mark as Superseded By… (`mark.ts`, lazy) writes `status` and `superseded_by` as one
change: through the editor for an open tab, else after a "Before mark superseded"
Recovery snapshot with `write_file_atomic` and the expected text. Folder search asks for
`k * 2` excerpts and `ai/superseded.ts` drops superseded ones (or tags them
`status="superseded"` when Settings ▸ AI includes them), so the context keeps `k`; the
context record lists what was left out. Task due dates (`due:` or `📅`) and the completion
stamp ` ✅ date` (`tasks.ts`, Settings ▸ Editing) feed Tasks in Folder, which groups by
due date and ticks through `task-inbox/write.ts`: an open tab through its editor, a
closed note after a "Before task edit" snapshot, refusing when the folder or note
changed. Project Overview is a virtual tab (`TabMeta.overview` = folder, not restored,
`isVirtualTab` in `tabops.ts`); `overview/model.ts` builds it from the link index and the
review snapshot on each change (key documents, `type: decision` notes, `#question` /
`#blocker` tasks, next actions, changes since review), `view.ts` renders text-only rows,
and Copy as Markdown links relative to the folder.

Saved actions are one list in the app (`docs/specs/one-actions-list.html`) with two ways to
run: at once on the selection or note (`quick-actions.ts`), or asking first. "Recipe" is only
the name in code and in the file for the second kind.
Recipes (`src/recipes/`, all lazy; spec 5.1–5.4): a recipe is a saved action in
`ai-actions.json` (now version 2; version 1 files parse and are written back as 2) with a
`recipe` field: one to six inputs, an output (`note` with a path pattern, `chat`, or
`properties`) and an optional template. `validRecipe` (`ai/actions-store.ts`) refuses at
Save what would fail after the AI was paid for. Recipes are not quick actions
(`runnableActions` leaves them out); they run from AI: Actions… (`list.ts`, which
lists every saved action) and their `AI: <name>` palette entries, marked Asks first. `main.ts` only passes a `RecipeHost` to `host.ts`, which
refreshes the link index first (scan stamps give `modifiedMs`) and builds the run's deps.
`run.ts` resolves the output path (`path.ts`: placeholders in one pass, ISO week-year with
`{{week}}`, inside-the-folder and `.md` checks), the inputs (`inputs.ts`: current note,
files, folder glob via `matchesContextGlob`, saved view, changed in N days, completed
tasks as one synthetic source; excluded notes never, superseded only when Settings
includes them, never its own output, notes it generated left out of glob/view/changed;
at most 200), builds the messages (`prompt.ts`: fixed system text, each source in a
`<context>` block sealed against closing and forged opening tags, `fitContext` budget),
shows the run sheet (`sheet.ts`), streams answer-only (`folder: null, write: false`, Stop
aborts), turns the reply into note text (`output.ts`: `generated_by`, `generated_at`,
`sources`; remote images become plain links and HTML that loads a resource is shown as
text, so a source cannot make preview fetch a URL carrying other sources' text; or the
reply's YAML as the note's whole front matter), and shows a diff when the
note exists. `write.ts` writes by the app's routes: open tab through its editor (one undo
step), closed note after a "Before action run" snapshot with `write_file_atomic` and the
expected text, new note through `create_from_template`; it refuses when the folder or the
note changed after the diff. Chat output goes through `AIPanel.runPrepared` (the
`runAction` answer path with prepared messages; the conversation keeps a one-line summary,
not the sources). Run digests (`runs.ts`, `hashText` per source) live in
`<app config dir>/recipe-runs.json` (`recipe_runs_read` / `recipe_runs_write`, 2 MB cap; the oldest records go first)
and give "N sources changed since last run". The editor is
`settings-screen/action-draft.ts` (what Reads and Result mean, and what is saved: a `recipe`
only when the action asks first) with `action-inputs.ts` for the input rows. A recipe that
sends only the current note to Chat opens as "Chosen notes", so saving it cannot make it stop
asking.

Import (`src/import/`, all lazy, plus `src-tauri/src/import_web.rs` and
`import_files.rs`; spec 5.5): File ▸ Import ▸ Web Page…, Word Document…, CSV… run
`importWeb` / `importFile` (`run.ts`) through `ImportDeps` (`host.ts`) and one sheet
(`sheet.ts`). Only Rust touches the network: `import_fetch_page` takes https only, no
userinfo, no `localhost`/`.local`/`.internal`/`.home.arpa`; each hop resolves the host
once, `vet`s every address against `public_ip` (IANA special-purpose ranges, IPv4 and
IPv6 including mapped, NAT64 and 6to4 forms) and pins the client to the first one with
`ClientBuilder::resolve`, so the HTTP client never looks the name up again. The client
has `https_only`, `no_proxy` and no automatic redirects; redirects are followed by hand,
each one checked like the first address, four requests in all. Bodies must be HTML
and are read up to 5 MB. A UTF-8 page comes back as text, any other as bytes that `charset.ts` decodes
(byte order mark, then header, then meta charset, else windows-1252). The HTML is cleaned in the webview (`clean.ts`) in an inert
`DOMParser` document, because Rust has no HTML parser and Pandoc's reader drops the
elements a filter would need: page chrome and active elements are removed, a few
attributes kept, links resolved against the final address (a `<base>` is ignored), non-http
links unwrapped and non-https images removed. A table whose cells hold block content is flattened into blocks, because `gfm-raw_html` would write it as a bare `[TABLE]`. Only the newest import owns the sheet (`sheet.ts`): starting another closes the older sheet, and a slower older import finishing later shows nothing. Closing the sheet while it shows progress (Cancel, Close, Esc) sets `ImportUI.cancelled()`; the sheet stays closed and the flow stops before converting, before Pandoc and before `create`. Pandoc then runs under a 60-second limit (`run_limited`) with fixed arguments and
no shell: `--from html --to gfm-raw_html --wrap=none --sandbox` on stdin, or
`--from docx --to gfm-raw_html --wrap=none --extract-media=<fresh temp dir> <canonical
path>`; `gfm-raw_html` keeps raw HTML out of the note. Word import refuses Pandoc
before 3.1.6 (`--extract-media` path escape, CVE-2023-35936 / CVE-2023-38745). A note is
not created when the open folder changed during the import. `place_media` copies only regular
image files whose bytes match their extension (200 at most, 25 MB each) from the temp dir
into `<note dir>/<images folder>/` and rewrites the links in one pass; the temp dir is
always removed. Originals go to `<images folder>/originals/` through `confined_dir`,
numbered, never overwritten. The note is written by `create_from_template` (never
overwrites) with `source`, `imported_at`, `source_digest` (and `title`) as JSON-quoted
YAML (`note.ts`). "Already imported" is a link-index lookup by `source` before fetching
and by `source_digest` after. CSV (`csv.ts`): RFC 4180, a table up to 500 rows and 50
columns, else a link to the original. Errors are fixed strings; no address, page text
or path is logged.

Settings changes broadcast the Tauri event `bugtext://settings-changed`
(`src/settings-sync.ts`, payload `{file, from}`). Other windows reload that file and
refresh the screen; the sender ignores its own event so reloads never re-broadcast,
and a file that no longer parses (half-edited JSON tab) leaves current settings
untouched. The General page's app-icon carousel sets the macOS Dock icon at runtime
(`src-tauri/src/dock_icon.rs`; `macos_dock.rs` is the Dock context menu; the choice persists in `settings.json`); `npm run icons:app`
regenerates the icon assets from the local-only `docs/design/logo-concepts/`.

Keyboard shortcuts are fully customizable. `keymap.ts` is the command registry
(ids match the native menu item ids in `menu.rs`; `menu-parity.test.ts` fails on a
difference outside its short allow-list); overrides persist in
`settings.json` under `keymap`. The Settings **Shortcuts** page (also View ▸
Keyboard Shortcuts) lists every command grouped by category with record / reset /
Restore Defaults. Menu-scoped accelerators are pushed to the native menu at
runtime via the `set_accelerators` command (`item.set_accelerator`); app-scoped
shortcuts (palette, AI send) and the JS fallback handlers match against the
resolved keymap.

Saves bind the initiating tab and its editor revision, serialize writes per path, and
leave newer edits dirty with an immediate recovery draft. The recovery strip and File ▸
Recover Unsaved Documents… open a per-document review with comparisons; discards move
to a seven-day store and can be brought back. Restores remain unsaved until explicitly
saved, and closing the review leaves undecided drafts in place.

Templates are `.md` files in one configurable folder (`settings.templates`; default
`<app config dir>/templates`, seeded once with three starters). An optional first-line
`<!-- template folder: … name: … -->` comment picks the folder and file name, and
`{{title}} {{date}} {{time}} {{weekday}} {{year}} {{month}} {{day}} {{cursor}}` are plain
substitution (`src/templates/placeholders.ts`, `plan.ts`). New from Template (⌥⌘N) and Quick
Note (⌃⌘N, in-app only) create and append through `templates.rs`, which confines every path
to the open folder (symlinks included), creates with create-new semantics and numbers
collisions (" 2", " 3"). Quick Note edits an open tab's buffer in one undo step instead of
writing behind it. Template names, titles and contents render with `textContent` only.
Quick Note's daily target is `dailyNotePlan` (`Daily/YYYY-MM-DD.md`), the same file as Open
Daily Note and capture; a "Daily log" template only supplies the starter text.

Quick Note from any app (`quick_note_anywhere.rs`, `src/quick-note-panel/`) is an opt-in
global shortcut (`tauri-plugin-global-shortcut`, registered from Rust when the primary
window syncs settings). It shows a hidden-between-uses, always-on-top `quick-note` window
(own entry `quick-note.html`, capability with events only). The panel never writes: Rust
picks the owning window (pinned folder, else the window focused last — the panel is
excluded from focus tracking and menu routing), emits `bugtext://quick-note-request`, and
waits for `quick_note_reply`; the window runs the normal Quick Note write through
`templateActions.remote`, which de-duplicates by request id. A pinned folder without a
window is opened first. The front app's pid is recorded on open and re-activated on close.

The Outline sidebar follows the focused window's Markdown tab and shares its heading
scanner with the command palette. Preview block `data-line` anchors support heading
jumps, place preservation and optional Sync Scroll between editor and preview; the
sidebar selection persists in view state and Sync Scroll in settings.json.

Standard relative Markdown note links support completion, Insert Link to Note (⌥⌘L),
preview/editor navigation and heading anchors (`data-anchor`, never `id`). The per-window
link index builds lazily off-thread, refreshes changed notes and supplies the Links tab
beside Outline (⇧⌥⌘O). Explorer rename/move offers a checked target-only review: open tabs
receive one undoable edit; closed notes are compared with the scan, snapshotted in Recovery
and written atomically inside the open folder. Settings ▸ Editing controls suggestions and
whether to ask on rename. Hover cards in preview and Links use saved text from the link index without reads; `links.hoverPreview` controls them. Unlinked mentions scan the index in slices while expanded and use the rename writer and review sheet to create links.

Markdown properties appear above the editor and edit only the active note’s YAML
frontmatter through the normal dirty and undo path. Invalid YAML is read-only;
frontmatter and inline tags share the per-window link index. The Filter sidebar and
folder search operators query that index for tags, properties, dates and paths.

Table view edits properties through the same writer, with isolated undo for open tabs
and Recovery snapshots plus checked atomic writes for closed notes. Bulk changes are
reviewed before writing; hidden columns and row selections are local to the table.

Callouts and footnotes are markdown-it rules (`preview-callouts.ts`,
`preview-footnotes.ts`) whose HTML passes through the sanitizer. Code copy buttons,
the diagram toolbar, fullscreen and the error card are built after sanitizing, in
note windows only (`preview-code-copy.ts`, `preview-mermaid.ts`,
`mermaid-fullscreen.ts`); export and presentation have no interactive controls.
`render-extras.ts` records each diagram's source, opening line and parser error.
Fix with AI is a quick action bound to one fenced block (`ai/fix-mermaid.ts`),
checked against the current source before sending and applied through the existing
diff review. Empty diagrams and diagrams inside lists or quotes cannot trigger
the action; an empty AI reply is rejected before opening the diff. Fullscreen
traps keyboard focus and closes when the note changes, its preview is hidden or
the view is destroyed, while same-note preview re-renders retain the overlay.

Markdown task markers are parsed from source lines outside code blocks
(`markdown-blocks.ts` is the shared line scanner); preview checkboxes are built after
sanitizing (`preview-tasks.ts`, never `<input>`) and toggle only the source marker
character, refusing when the preview is stale. Tables (`table.ts`, keys in
`table-keys.ts`, menu in `table-menu.ts`) are edited as plain Markdown source; each
command is one dispatch, so one undo step. Spreadsheet paste (`table-paste.ts`) reads
clipboard HTML through an inert DOMParser and cell text only. Paste as Plain Text needs
the `clipboard-manager:allow-read-text` capability. `⌘Enter` is the native
Table ▸ Insert Row Below accelerator; outside a table it inserts a line below.

Folder search runs text matching off the main thread, then searches PDFs progressively with cancellation and explicit limit and skipped-file notes. The AI workspace index is scoped to the current folder, cancels superseded builds, retries failures, and applies saves received during indexing.

Focus mode uses `body.focus-active` per native window and is never persisted; ⌃⌘Z or Esc exits, and only Markdown/plain tabs qualify. Typewriter scrolling uses a transaction extender for user edits and keyboard selections. Native check menu items accept accelerator overrides.

Live Preview (`src/editor-live-preview/extension.ts`, loaded on first use) only decorates the CodeMirror source and never edits it. Inline marks (`**`, `~~`, backticks, `[`, `](target)`) stay literal while a selection touches their node; heading marks stay literal while a selection is on their line, and the heading's size is a line class so revealing never changes the line's height. Hidden marks are atomic ranges. Links to a missing note get a dashed underline via `noteLinkMissing` (`links/follow.ts`), which says nothing until the link index is ready. Stage 2 draws bullets, task checkboxes, rules, callout labels and images as widgets that replace text inside one line, so the view plugin is enough (no block `StateField`) and every widget is also an atomic range. Quote, callout and code-fence styling are line classes, the same whether or not the caret is on the line. A checkbox toggles on mousedown through `taskToggleEdits` (one transaction, caret unchanged); images resolve through `liveImageUrl` (`preview-images.ts`: https as is, relative paths via `preview://` after `preview_allow`, anything else stays source). Front matter (found in the first 16 KB) is never decorated. Stage 3 (`blocks.ts`) draws tables, `$$` math and Mermaid fences as block widgets from a `StateField`, because block replacements that span lines cannot come from a view plugin. The field scans only the viewport plus one screen either side; a small view plugin reports viewport moves with an effect (dispatched in a microtask). A selection change only re-decides which blocks show source; the widgets compare by source, so they are not redrawn. Blocks render through `renderMarkdown` (sanitized) and `enhancePreview` for Mermaid (`render-block.ts`); inline `$x$` uses KaTeX through `sanitizeHtml`, cached. A footnote reference `[^label]` (a `Link` node with only its two marks) gets `cm-live-footnote` (superscript) with `[^` and `]` hidden, but only when the document has a `[^label]:` definition line, as markdown-it-footnote requires; the defined labels are read once per document `Text` (WeakMap) so caret moves do not rescan. Toggling Live Preview (and other editor toggles) adds `view.scrollSnapshot()` so the top line stays put. The editor's Markdown parser includes `@lezer/markdown`'s Strikethrough, TaskList and Table. `editor.livePreview` is saved and drives the View ▸ Live Preview check item. Spec: `docs/plans/2026-11-30-live-preview-spec.md`.

Empty-state builders live in `src/empty-states/`. `FRESH_SETTINGS_JSON` sets `onboarding.hintDismissed` to false only when settings are first created; existing or corrupt settings default to dismissed and are never rewritten by the hint code.

Workspace refreshes use a single-flight runner. Open tabs are checked every 3 seconds; automatic large-folder mode starts at 2,000 Markdown notes or the walk cap, ends below 1,800, and checks the folder every 10 seconds while focused. Unfocused large windows skip folder walks until focus. Link scans return deltas, `read_file_bytes` transfers raw bytes, and performance diagnostics remain in memory only.

Outside Replace, the Search panel is a list to act on (`search.ts`). A Files group (`search-files.ts`, ranked by `file-rank.ts` like the ⌘K palette, at most 5) comes from the in-memory file list as soon as a query runs, before the content search answers. One click or Enter opens a row: a file through `read_file` confined to the folder (so a pasted path the scan left out still opens only inside it), a content hit at its line as it is now (`resolveHitLine`, refusing a hit that moved) with the match selected (`line-match.ts`). Arrow keys move a selection that survives later results; the last opened row is marked. Binary files skipped by the content search are not reported. Right-click offers Open, Open to the Side, reveal and copy-path actions; a file's ▸ (or ←/→) collapses its hits. Search and the palette's file list walk the folder with `walk_search_files` (the `ignore` crate): `.gitignore`, `.git/info/exclude` and `.ignore` count only inside a git repository, and `node_modules`, `__pycache__` and dot-entries are always left out. The link index and MCP file list keep the plain walk. A visually hidden polite live region (`.search-announce`) carries one summary per finished or stopped search (`SearchRun.announcementFor`): match and file counts, the 500-match cap, and an "Incomplete" note when PDF searches failed. The visible status line keeps updating during the run; errors stay on the assertive alert. The query field is named "Find in Folder".

The Search panel’s Replace row previews folder-wide text changes with include/exclude globs and regex groups. Rust `replace_preview` confines paths and limits previews to 5,000 matches in 1,000 files. Open tabs change as unsaved edits; closed files receive Recovery snapshots and `write_file_atomic` checks. Undo replace checks current contents and applies inverse edits or Recovery-protected atomic writes.

Saved actions live in `<app config dir>/ai-actions.json` v1 and run from the palette,
editor AI menu or panel bar; Edit uses diff review, Answer replies in Chat, and both
send only their input without folder access. Their default engine follows `uses.chat`.
Named conversations live under `<app config dir>/conversations/<folder-id>/`, with
Rust hashing the canonical folder path (`no-folder` for null), atomic writes, a
400-message cap and seven-day trash. Earlier window history migrates to "Earlier chat"
and removes its old key only after a successful write. ⌥⌘J starts a new chat; the switcher supports rename,
Delete/Undo and cross-window updates with read-only streaming notices. Per-conversation
chips choose context; replies save Context sent. `agent.json`'s `context.exclude` globs
apply to indexing, mentions, attachment reads, note context and actions. Excluded notes
are locked off; folder-access CLI agents can still open those files themselves.

The AI panel is Chat only. Its engine/model picker reads and updates `uses.chat`.
Note/selection and Folder search chips default on; keyword retrieval adds up to
`workspaceContextK` chunks while search is on. The Unicode tokenizer keeps runs of
letters, digits and combining marks whole, normalizes composed accents, and adds
a diacritic-free second token (including `đ` to `d`) only for Latin-script words.
Query terms are de-duplicated before keyword scoring, and common English
words (`QUERY_STOP_WORDS`) are dropped from the query unless nothing else is left. Each chunk is indexed with its
note's file name and section heading as well as its body. Replies render through `ai/reply-markdown.ts` (markdown-it with
HTML and images off, then `sanitizeHtml`; the Markdown source is kept for saving and
copying; links open notes inside the folder or the browser). Replies show timing, model and
source links, with Copy, Insert at cursor, Replace selection (source-bound diff
review), and Save as new note. The compose input and running reply survive settings
refreshes. File references arrive via 📎, drag-drop or fuzzy `@`-mention. CLI agents
receive file paths; API connections inline text files and skip binary/image files.

Coding CLIs run through the typed `ai_run` spec. Rust builds arguments; prompts go
on stdin. On macOS every run uses a Seatbelt sandbox confined to the open folder,
per-run temporary directory, tool config/install paths and required system reads.
Sandbox paths are passed as parameters, with no unsandboxed fallback. No folder
means answer-only in a private temporary directory; Pi is always answer-only.
The child environment is cleared and rebuilt from an allowlist. The sandbox may read
but not write `~/Library/Keychains` (saving an item replaces `login.keychain-db`), so
Claude Code cannot renew its own sign-in in a run: an optional sign-in token
(`cli-claude-token`, from `claude setup-token`) is passed as `CLAUDE_CODE_OAUTH_TOKEN`
unless an API key is saved or a proxy is set, and a sign-in failure is reported with
the `claude auth login` command for the profile in use. Runs time out at
10 minutes, and cancellation stops the process group before file reconciliation.
Before a folder-writing run, dirty open tabs receive labeled Recovery snapshots;
afterward the changed-files card lists added/modified/deleted files, and affected
open tabs use the existing Reload / Keep mine conflict flow.

Quick actions (Proofread / Rewrite / Summarize / Generate outline) use their own
`uses` rows and are hidden when disabled. CLI quick actions always run answer-only
without folder access. Proofread and Rewrite review edits against the original
source binding; saved documents receive a Recovery snapshot before applying.
Summarize and Generate outline stream into Chat. The catalog and runner live in
`src/ai/quick-actions.ts`.

Connection requests live in `src/ai/connections.ts`: native Anthropic Messages or
OpenAI-compatible chat bodies, SSE streaming, and GET `/models` discovery. Keys
are fetched immediately before requests; keyed requests reject redirects and
errors omit response bodies. `ai-models-cache.json` stores
`{connectionId: {models, fetchedAt}}` beside settings; successful discovery replaces
the list, address changes/deletion drop it, and model menus load it on startup.

Document PDF/DOCX export requires Pandoc and Typst:

```bash
brew install pandoc typst
```

Export (`export/document-export.ts`) is document-aware: Markdown/plain documents offer rendered PDF/DOCX plus
PNG/SVG; HTML offers PNG/SVG; PDF is read-only.
Document export renders KaTeX and Mermaid before conversion. DOCX rasterizes SVG
diagrams as a best-effort compatibility step while retaining MathML for equations.
PDF/DOCX callouts fall back to blockquotes with bold labels; image captures retain
the styled callout. Export footnotes keep static reference numbers and note text;
in-page reference links and return arrows are removed.
Task marks are ☐ / ☑ text, except in PDF, where they are drawn as inline SVG pictures (Typst has no
font with ☐ on macOS).
Export presets and last-used choices live in `settings.json` under `export`; Settings ▸
Export manages presets and tool diagnostics. A sheet checks Pandoc, Typst, fonts and
missing local images before the save dialog. Rust validates preset values again and
passes title, author and date as Pandoc `-M` metadata, never raw Typst. Standard sends
no preset or metadata and retains the existing arguments. Tool diagnostics report paths
and versions and cache Typst fonts until Check again.

Combine Notes (`export/combine*.ts`, loaded on demand) joins notes of the open folder into one PDF or
DOCX. `combine-check.ts` reads each note for the sheet (title, links, missing pictures, reference file);
`combine-sheet.ts` holds the order; `combine-export.ts` reads the notes again, renders each with
`renderExportArticle` and sends one page. `combine.ts` does the joining on the rendered DOM, without file
access: only its own `chapter-N` / `chapter-N-K` ids stay, links to listed notes become `#id`, other note links
become text, and picture paths become relative to the folder, which is Pandoc's `--resource-path`; a picture
outside the folder is left out. Rust (`CombinedArgs` in `export.rs`) checks the title and contents choice, which
replace the preset's, adds a fixed Lua filter for the page breaks after the citation filter, and stops Pandoc's process
group after two minutes.

Citations use a note's `bibliography` property or the open folder's `references.bib` /
`references.json`. Preview formats Chicago author-date, APA or IEEE; PDF and Word
exports use Pandoc citeproc with bundled styles and a restricted citation filter.
The Insert Citation picker and completion load the bibliography lazily, and the
style is configured in Settings ▸ Export. Bibliography reads are confined to the
open folder and capped at 5 MB.

The webview runs under a strict CSP (`tauri.conf.json`). Rendered Markdown is
sanitized (`src/sanitize.ts`) before it reaches `innerHTML`. HTML file previews load
from `preview://localhost/__bugtext_doc__/<slot>/<version>` (`preview_set_doc`), not
`srcdoc`, so their scripts run under their own policy in the sandboxed frame. CSP is
only enforced in release builds; check policy changes with `npm run tauri build -- --no-bundle`.

Pasted and dropped images (Markdown notes only) go through `src/note-images.ts` to
Rust `assets.rs`, which writes into `<note dir>/<images.folder>` (default `assets`),
checks content signature and 25 MB, refuses folders resolving outside the note's folder,
and returns the relative link. The preview loads relative images via `preview_allow` +
`preview://` (`src/preview-images.ts`); Pandoc export gets `--resource-path=<note dir>`.

Heavy rendering engines are loaded on demand so the startup bundle remains
below the release chunk-warning threshold.

PDF OCR runs fully offline; its tesseract runtime lives under `public/vendor/`.
Rebuild steps: see the `vendored-assets` skill.

PDF annotations are stored in the config directory with revision checks and digest
re-matching after external moves. Highlights draw beneath the text layer. Copy Quote
rewrites links when pasted into a Markdown note, `#page` links return to the PDF, and
the annotations panel exports Markdown to a note or the clipboard. The export sheet
previews the first 20 lines ("First 20 of N lines" when longer) and returns focus to the
control that opened it on close.

PDF page organization keeps an undoable page plan in memory and loads its grid,
PDF inspection and writer on demand. In-place saves check the source digest and
create a Recovery snapshot and backup before writing; annotation pages and rectangles
are remapped. Copy and extraction write separately and leave the source untouched.

Update checks read `https://kael.io.vn/projects/bugtext/latest.json`
(`{version, release_url}`), fetched in Rust (`update_feed.rs`, the host sends no
CORS headers). The running build is compared as `<version>-build.<bundleVersion>`
(`appFeedVersion` in `updater.ts`), so a new build of an unchanged version is offered;
the feed publishes the same shape. The app never downloads or installs itself, so
there is no updater plugin or signing key. Settings ▸ General ▸ Check for updates
answers inline from one shared `UpdateCheck` (Check Now, Checking…, Retry with the
reason, Download <version> opening the `https` release page) and re-checks on open
when the answer is older than five minutes; Help ▸ Check for Updates… opens that page
and checks. Manual means no background checks; Automatic checks at most once per 24
hours and announces each new version once, as a toast with Download, never a dialog.

Guide links: `src/guide/guideLinks.ts` maps each Settings page (and AI ▸ Actions,
AI ▸ MCP) to a published guide slug. The page header's Guide link carries the slug
in `data-guide`; the settings screen opens it in the browser. The guide test checks
every linked slug against `docs/guide/published-slugs.txt`.

Source Control finds the installed Git executable like export tools and runs only explicit
user actions, with Rust-built arguments and an environment allowlist; BugText does not handle
credentials. Pull is fast-forward only; Merge is explicit and stops before commit or on
conflicts. Recovery snapshots protect dirty tabs before worktree changes, followed by the
Reload / Keep mine check. The Git log is redacted and kept only in memory.

The build number lives in `tauri.conf.json` as `bundle.macOS.bundleVersion`
(started at 249). Raise it by one for every build handed out, even when the version
is unchanged, and never reuse a number. `build.rs` bakes it in as `BUGTEXT_BUILD`
(the runtime config omits bundle settings) for Settings ▸ General and About.

Spell checking uses the system `NSSpellChecker` through async Rust commands in
`spell.rs`, with UTF-16 input limits. A CodeMirror field draws underlines for the
viewport and a margin using a per-line cache; the editor element keeps
`spellcheck="false"`. Suggestions appear in BugText's context menu. Ignore lasts
until quit; Learn uses the macOS dictionary. `editor.spellCheck` and Edit ▸
Check Spelling While Typing control the feature.

Writing goals use a `word_goal` note property read by a YAML-free scanner. Session
goals are per native window and live only in memory; reloads rebase their counts.
The goal popover and property writer load lazily and edit through the active editor.

Presentation mode snapshots a Markdown note when started. It splits at standalone
`---` breaks outside frontmatter and fenced code, or at headings when no break is
present; `present_split` can select rule or heading levels. `<!-- notes: … -->`
comments supply plain-text speaker notes. The slide overlay stays in the note's
window; `presenter.html` is a separate entry with only event and close permissions.
The running snapshot does not receive live updates.

The sidebar width (`resize.ts`) goes up to 70% of the window while the editor keeps 320 px. A narrower window shows the sidebar narrower without changing the saved width; double-clicking the edge resets it to 240 px. While the sidebar, AI panel or pane edge is dragged, preview iframes take no pointer events. Long file names in the Explorer cut in the middle (`appendMiddleEllipsisName`) so the end and extension stay visible, and a cut name shows its folder-relative path on hover.

The Dock menu (`macos_dock.rs`) lists pinned workspaces, then up to 5 recent folders (`recent_folders.rs`) that still exist. Each window sends the shared recent list through `set_recent_folders` when it is saved and when the window gains focus. Choosing a folder brings forward the window that last reported it (the MCP window registry), or opens a new window that takes the folder with `take_window_folder` at boot.

Workbench shell (`index.html`, `workbench.css`, imported last from `main.ts`). On macOS every document window uses an overlay title bar (`titleBarStyle: Overlay`, hidden title, traffic lights at 18,22 in `tauri.conf.json` and `native_windows::create`). `#titlebar` is a 48 px `data-tauri-drag-region` row: the sidebar toggle (Files, `aria-pressed`), the folder or workspace name, the palette field (Search files or commands, ⌘K), a drafts chip shown while recovery drafts wait (`setPendingDrafts`, cleared by the review's `onResolved`) and the Settings button. Below it a grid holds `#sidebar` (the labeled navigation from `activitybar.ts` over the panel: Search opens the palette, Find in Folder the Search panel, then Files, Outline, Source Control, Review, AI assistant, Export), the editor area and the AI panel. A fresh sidebar is 17 % of the window, kept within 212–290 px (`initialSidebarWidth`). Under 1100 px labels shorten; under 850 px the sidebar overlays the editor. Each group's header (`.window-status`) sits under its 46 px tab strip; the status bar is 31 px. Container queries on `.window` hide toolbar labels and the zoom group when a group is narrow. The editor/preview seam and the Main/Sub splitter are 7 px focusable separators (`divider-keys.ts`: a click or Tab focuses one, arrows step 3 %, Home/End go to 20/80 %, Enter or double-click resets). The toolbar's Second file opens a picker (`createPalette` without filters) listing other open tabs, then folder files; it moves or opens the file into Sub, never duplicating a buffer. The native title is still set, for the Dock and Window menus. The presenter window keeps the native title bar.

The ⌘K palette (`palette.ts`) has All, Files, Commands and Text filters (Tab cycles them). Text results come from `search_in_folder` on its own `palette` channel (`files.rs` `search_key`), so a palette lookup never cancels the Search panel's run; at most 20 hits, after a 180 ms pause in typing. A hit opens through `resolvePaletteHit` (`palette-hit.ts`): the line is checked with `resolveHitLine` against the open tab's text when the file is open (unsaved edits included), otherwise against the disk, and a line that changed is refused with a toast. The last row, Find in Folder "…", hands the query to the Search panel. Rows render with `textContent` only.

Chosen paths (`path_grants.rs`, spec `docs/specs/save-path-checks.html`). Rust keeps the files and folders the owner chose in `path-grants.json` (at most 2,000, least recently used go first). Only native events add to it: the panels in `pickers.rs`, Finder, Dock and argv (`window_router::opened`, `set_initial_paths`), drops (`WindowEvent::DragDrop`), and Allow in the question. A path that starts BugText arrives before `init`, so it waits (`List::Waiting`) and is added when the list loads. Never add from a path the window sent: `route_open_paths`, sessions, Recents and workspaces come from the window. A folder allows everything in it, an export's output file only until quit, a rename takes its entry along. The settings folder is always off the list except `templates`; BugText's own files that can be open in a tab (`settings.json`, `agent.json`, `ai-actions.json`, `workspaces.json`) are saved with `write_settings_file`, by name (`saveDocument` in `src/files.ts`). `path_grants_seed` fills the list once, from what earlier versions saved. Every command that changes a file at a path from the window is `async`, calls `path_grants::authorize` with an `Action` on a blocking thread (`files::off_main`), writes to the path it returns, and holds `begin_write` for quick writes, which also refuses a folder swapped for a link since; a test makes each new command declare which kind it is. A path off the list opens a native question (`path_question.rs`, its own `NSAlert`: only a press of Allow counts, Return does nothing, Esc refuses). Allow keeps that one path, never what is inside it; for adding files to a folder and for Git it covers that action until quit. One question at a time, and one refusal answers everything waiting behind it. Agents (`authorize_agent`, `save_file` with `agent: true`, and `update_note` before the window touches a tab) are refused, never asked about. Misses are still logged in `path-grants-log.jsonl` until step 3. Pick files with `src/pickers.ts`, never with the dialog plugin's `open` or `save`.

## State machines

A lifecycle with more than one phase lives in one value changed by one function
(see the rule in `CLAUDE.md`). Stale async work is dropped with a generation token
or by checking the state again after each await. Where each lifecycle lives:

Explicit (one value):

- Update check: `UpdateCheckState` in `updater.ts` (`idle | checking | up-to-date | update | failed`).
- Folder search: `SearchPhase` in `search-run.ts` (`idle | text | pdf | done | stopped | error`).
- Combine Notes sheet: `State` in `export/combine-sheet.ts` (`checking | ready | exporting | failed`), changed only by `show`; a turn number drops late checks.
- Link hover card content: `CardState` in `links/hover-state.ts`.
- AI settings load: `AISettingsLoad` in `ai/aisettings-write-guard.ts` (`loading | unreadable | keys-not-moved | ready`), held and changed only by `createAISettingsStore` in `ai/aisettings-store.ts`, which also owns the settings in use. Only `ready` may write `agent.json`; another window's change to the file reruns the full load when not `ready`.
- Lazily loaded panels and modules: `lazyLoad` in `lazy-load.ts` (not started, loading, loaded; a failed load goes back to not started). Used for the Filter panel and the Replace flow.
- AI request: `activeRequest` in `ai/panel.ts`, changed only through `setActiveRequest`, which also sets the Send/Cancel button. Chat and quick actions share it.
- Source Control availability: `GitAvailability` in `git/availability.ts` (`off | checking | none | error | repo`), changed only by `setAvailability` in `git/source-control.ts`, which also wires the panel to the window's tabs. A known repository stays offered while rechecked and after one failed check; `error` is retried on window focus.
- Window activity: `WindowActivity` in `window-activity.ts` (`idle | moving | receiving | closing`). `begin` succeeds only from `idle` and returns the one function that ends it; the page is inert meanwhile. Tab moves, closing, quitting, MCP edits, saves and menu commands all ask it.
- Window session: `phase` in `window-session.ts` (`starting | ready | closed`). Only `ready` writes; `end` goes back to `ready` when the window could not close.
- Presentation: `phase` in `present/controller.ts` (`idle | starting | active | leaving`). Leave pressed while starting (Escape included, caught by the controller until the stage takes the keyboard) is kept and run when the start ends; a failed start drops its presenter listeners. macOS drops key presses during the fullscreen animation, so while presenting `present_keys.rs` takes Escape first: an AppKit local event monitor turns a plain Escape for the presenting window (or for macOS's stand-in window during the animation) into `bugtext://present-escape`, which the controller's `escape()` handles like the key; for the first 2 s a thread also reads Escape's key state (`CGEventSourceKeyState`) and sends a press the monitor missed, only while BugText is the active app. Leaving refocuses the web view (`present_refocus`), which loses the keyboard when the window leaves full screen.
- Palette text lookup: `TextLookup` in `palette.ts` (`idle | waiting | loading | done | error`), keyed by folder, query and filter; a result is used only while `stillLoading(key)`.
- Sidebar panel beside the explorer: `SidebarPanel` in `main.ts` (`none | git | search | review`), changed only by `setSidebarPanel`; `setGitActive`, `setSearchActive` and `setReviewActive` are shorthands for it.
- Folder file list: `createFileListLoader` in `file-list.ts`. The newest listing wins; a failed listing keeps the last good list of the same folder.
- External file change on an open tab: `changeDecision` in `recovery-policy.ts` (`unchanged | reload | conflict | deleted`); `checkExternalChange` records a disk version as seen only when the tab accepted the reload (`mayReloadTab`). Checks and saves of one file share the `runSerialized` queue, so only one question about it is open. Before a save writes, `keepReplacedFile` in `recovery.ts` puts a disk version the tab never loaded in Version History; if it cannot, the save stops.

- Review & next: `Advance` in `review/bars.ts` (`idle | marking | opening | complete | failed`). `failed` means the mark is saved and only the opening is retried. Where the review started is kept by `createReviewSession` in `review/session.ts`, in memory only.
- Moving a tab to another window: `Step` in `tab-transfer.ts` (`choosing | waiting | confirming`); `waiting` is for a Workspace that is still opening, at most 15 s.
- Settings action editor: the edit session in `settings-screen/action-edit.ts` outlives the page, so an unfinished action survives a page change; it is never written to disk or logs. `saveActions` replaces the file only while it is the version the session read (`ActionsChanged` otherwise; Rust compares again under its lock).
- Folder link check: `State` in `links/check-view.ts` (`running | done | stopped | failed`). `links/check.ts` says "missing" only when the disk does; a skipped, capped or unreadable target is `unverified`.
- Rename heading: `Step` in `links/heading-rename-sheet.ts` (`naming | scanning | preview | applying | done`). The plan maps every anchor before to after, so same-named headings whose number shifts are covered. The note itself changes first in one transaction; if that is refused, no other note is touched.
- Saved excerpt report: `State` in `capture/excerpts-view.ts` (`running | done | failed`). `capture/excerpts.ts` compares source text first, then rendered text in an inert document, with the matcher that following an excerpt uses.
- Quick Note processing: `State` in `quick-entries/sheet.ts` (`loading | list | preview | writing | unsaved | partial | unreadable`). `quick-entries/run.ts` files the entry first and links it only when the destination file on disk holds the text. An entry is found again by its exact text, and only if that text is unique.

Hand-rolled but guarded (one owner each; keep the guard when changing them):

- Tab dirty state: `TabMeta.dirty` plus `cleanText`, `cleanReloads` and recovery's `diskStats`/`keptStats`. Saving, save failed and missing exist only as dialogs.
- Link index (`links/index.ts`): `ready`, `building`, `refreshing`, guarded by `generation`. Workspace index (`ai/workspace-index.ts`): same pattern.
- Git panel (`git/panel.ts`): action `busy`/`request` and the refresh `running`/`queued` loop share `generation`; `setFolder` with the same folder only refreshes.
- Conversation switcher (`ai/conversation-switcher.ts`): `streaming`, `pendingReload` (cleared when another chat opens), other windows' locks with a 15 s expiry. A delete from another window does not clear a chat this window is streaming into. The panel's Cancel stays enabled for its own request while another window holds the lock.
- Quick Note panel (`quick-note-panel/panel.ts`): each opening is a session (`openSeq`); the post-add close timer belongs to the session that added.
- Reading position (`windowview.ts`): `restoringPosition` with `positionGeneration`; the latest restore always clears it, also when it throws. Preview render: `previewRenderToken`.
- Keyboard focus (`windowview.ts`): `moveFocusWithEditor` runs on every render. When the editor pane hides (Reading view, graph, table, overview) it moves the focus and the text selection out of it, because WebKit types wherever the selection is, even in an element CSS hides; it gives focus back when the editor returns, unless focus went elsewhere. `focusContent` is the one place that decides what a window focuses.
- PDF view (`pdfview.ts`): save (`saveBusy` around the dialogs, `saving` while writing, set only by `setSaving`, which makes the pages and inspector inert and blocks edits), OCR (`ocrBusy`, set before the first await), OCR reads a copy of the page canvas (`copyCanvas` in `pdf-ocr.ts`), organizer (`organizerOpening`, then `organizer`), disk notice (`diskNotice` non-null only while shown, inside the sticky toolbar), tool and pending-* values. A render that another document replaces mid-way frees its listeners through `disposeSetup`, which `destroy()` also runs.
- Explorer pointer drag (`explorer.ts` `startPointerDrag`): ends once, on pointerup (drop) or on pointercancel, Escape or blur (no drop).
- Rust: MCP server (`mcp_server.rs`): `McpCore.enabled` plus the listener thread; a lasting accept error turns `enabled` off. Coding CLI runs (`ai.rs`) and Git runs (`git_run.rs`): request-id maps of child pids. Quick Note from any app (`quick_note_anywhere.rs`): `front_pid` and an `adding` count (an `Adding` guard per add). MCP connections: a `Connected` guard per connection keeps `connected` right through panics. Coding CLI cancel: the frontend awaits `ai_run` (pid registered) before `ai_cancel`, so the Rust map needs no starting state. Presenter owner (`presenter.rs`): set only after the window is built.

Known gaps not fixed yet, in order of value, are in the 2026-12-11 state-machine
review (BugMind `BugText/Reviews/2026-12-11-state-machines.html`; `docs/reviews/` is
local only). All items in it are fixed or checked as not reachable.
