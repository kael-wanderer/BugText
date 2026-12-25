# BugText Help

BugText is a lightweight document workspace for Markdown, HTML, code/config files,
and PDFs.

The full guide, with step-by-step pages for every feature, is online at
<https://kael.io.vn/projects/bugtext/docs> (**Help → BugText Guide Online**).

## Windows and panes

Choose **View → New Window** or press `⌘⇧N` to create an independent native window.
On macOS, you can also right-click the BugText Dock icon and choose **New Window**.
Each native window has its own tabs and Explorer workspace.

Inside any native window, the Main/Sub control creates an optional second document
pane. Main and Sub have independent tabs and view modes.

## Document modes

- **Markdown and HTML:** Editor, Read, or Editor + Preview.
- **PDF:** opens in Read mode; Edit PDF (`⌘E`) adds editing tools (see PDFs below).
- **TypeScript, JavaScript, JSON, YAML/YML, and other text/config files:** Editor-only.

## Preview zoom

The preview toolbar has **zoom out / reset / zoom in** controls (`−` / the percentage /
`+`), and `⌘−` / `⌘0` / `⌘+` do the same from the keyboard. Zoom applies to the
Markdown and HTML previews; the reset button shows the current percentage and
returns to 100%. When a document is zoomed in past the pane, scrollbars appear. PDFs
have their own zoom controls in the PDF toolbar.

## PDFs

- **Reading:** the PDF toolbar has Pages (thumbnails), Previous/Next and a page number
  field (Enter jumps, Escape puts the current page back), zoom − / + with Automatic,
  Fit Width, Fit Page and Actual Size, Find, Edit PDF, Save and More. Automatic fits the
  widest page but never enlarges past 100%; `⌘0` returns to it. Narrow panes collapse
  labels to icons.
- **Editing:** Edit PDF (`⌘E`) adds a second row: Select, Add Text, Replace Text, Cover
  and Image (keys V, T, R, C, I), Undo/Redo, text actions, Delete and Review with the
  number of pending edits. Leaving Edit keeps pending edits.
- **Inspector:** Properties, Replace Text, Review, Check Text, Recognize Text, Review OCR
  Text and Editing Support open in one panel on the right. In a narrow pane it opens
  over the page instead; click outside or press Escape to close it.
- **Replace Text:** select text with the Replace tool or choose Replace Selected Text…;
  pick a visual replacement, or a direct rewrite when the PDF allows it safely.
- **Recognize Text (OCR):** runs offline with bundled English and Vietnamese.
- **Saving:** Save Changes writes the file (the original is backed up first); Save a
  Copy… writes elsewhere and keeps the open PDF as it was. If a direct rewrite could not
  be applied, the save tells you it used a visual replacement instead.

## Opening and dropping files

Use **File → Open**, `⌘O`, the Explorer, or the command palette (`⌘K`).

You can also drag files from Finder:

- Drop on a Main/Sub document pane to open the file in that pane.
- Drop on an Explorer folder to copy into that folder.
- Drop on an Explorer file to copy beside that file.
- Hover over a closed Explorer folder briefly to expand it.

Existing destination files are not overwritten.

**File → Import** turns a web page (https), a Word document or a CSV into a new note
that records where it came from. Word and CSV originals are copied beside it. Needs
`brew install pandoc`.

## Editing and saving

Markdown documents show formatting controls for Bold, Italic, Heading, Link,
Inline Code, Quote, Bullet List, and Horizontal Rule. HTML, TypeScript/JavaScript,
JSON, and YAML use language-aware syntax highlighting.

Use `⌘S` to save or `⌘⇧S` for Save As. Tabs show a dirty marker for unsaved changes.

BugText keeps crash-recovery drafts outside the document itself while you edit. After
an interrupted session, use the launch banner to restore or discard the recovered
buffers. The real file still changes only when you explicitly save.

When a file changes in another app, BugText reloads a clean buffer or asks before
discarding unsaved work. Saving over newer disk contents also requires confirmation.

Use `⌘K` and choose **Snapshot Now** or **Show Version History** for saved files.
History can compare an older snapshot with the current buffer or restore it as
unsaved edits.

## Markdown reading

Start a quote with `[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]` or `[!CAUTION]`
to show a callout. Markers accept either case. Add a title after the marker or leave
it blank for the default label:

```markdown
> [!WARNING] Before you sync
> Save your changes first.
```

Write a footnote reference as `[^source]` and its definition on a separate line as
`[^source]: The source details.` References become numbered links to the notes at
the end; use the return arrow to jump back.

Hover over a code block to reveal **Copy**, which copies its code text.

### Mermaid diagrams

Use a fenced code block with `mermaid` after the opening fence. Hover over a diagram
for **Zoom out**, **Zoom in**, **Fit**, **Fullscreen**, **PNG** and **SVG**. Fit resets
the inline zoom. PNG copies an image; SVG copies the diagram's SVG markup as text.
Fullscreen covers the diagram's note pane: use the wheel to zoom, drag to pan, and
**Close** or `Esc` to return.

If a diagram fails, the preview shows its error and a **Show source** toggle.
**Fix with AI** appears when Rewrite is enabled with an available engine and the
diagram has source text. Diagrams inside lists or quotes cannot be fixed with
this action. It sends only that diagram's source, then shows a diff for
you to review. If the source changed since the preview rendered, wait for the
preview to update before trying again. An empty diagram needs source text first.

## Search

- **Find in the current document:** `⌘F` opens the editor find bar, or a Reading-view
  find bar when viewing rendered Markdown or a text-based PDF. Enter/Shift+Enter
  moves forward/backward through highlighted matches.
- **Find in Folder:** `⌘⇧F` (or the activity-bar Search button) searches the contents
  of every text file in the open folder, plus PDFs. Use the Aa, whole-word, and `.*`
  controls for case-sensitive, whole-word, or regular-expression matching. Results show
  highlighted snippets and counts per file; PDF hits open at the matching page.

## AI assistant

Toggle the right-side panel with the activity-bar agent button. The panel is a chat.

- **Engine and model:** the picker at the top chooses what answers: a local coding CLI
  (Claude Code, Codex CLI or Pi) or an API connection. It is the same choice as
  **Settings → AI → Use for → Chat**.
- **Context chips:** *Note/selection* sends the open document or your selection;
  *Folder search* adds the most relevant passages from the open folder using a local
  keyword search (no extra service or key). Both start on. Each reply records the
  context that was sent, with links to the source files. Accented words match with
  or without accents, including Vietnamese `đ`/`d`.
- **Sending:** **Enter** sends; **Shift+Enter** inserts a newline. Click **Cancel** to
  stop a streaming reply.
- **Attachments:** use the 📎 button, drag files onto the panel, or type `@` to mention
  a file from the open folder. CLI engines receive the file paths; API connections
  receive text files inline and skip binary and image files.
- **Reply actions:** Copy, Insert at cursor, Replace selection (reviewed as a diff
  first) and Save as new note.
- **Conversations:** chats are named and kept per folder. Use the switcher at the top
  of the panel to start, rename, delete or reopen one; a deleted conversation can be
  brought back for seven days.

**Quick actions** (Proofread, Rewrite, Summarize, Generate outline) and your own
**saved actions** run from the command palette, the editor's AI menu or the panel bar.
Proofread and Rewrite show a diff to review before anything changes; Summarize and
Generate outline answer in Chat. Each one can be switched off or given its own engine
under **Settings → AI → Use for**.

A saved action can also read **chosen notes and tasks**, or put its result in a note or in
the note's properties. It then **asks first**: a sheet shows what will be sent and where the
result goes, and a change to an existing note is shown as a diff. **AI: Actions…** lists all
your actions. Make and edit them under **Settings → AI → Actions**.

When a coding CLI runs in the open folder it is sandboxed to that folder. Unsaved tabs
get a Recovery snapshot first, and afterwards a card lists the files it added, changed
or deleted. With no folder open, a CLI can only answer.

**Settings → AI** has these pages:

- **Use for:** engine, model and effort for Chat and each quick action.
- **Actions:** your saved actions.
- **Context:** how many folder-search excerpts to add, the maximum context characters,
  and files to exclude from AI context.
- **Local CLI:** detected Claude Code, Codex CLI and Pi installs.
- **API providers:** connections to Anthropic or OpenAI-compatible endpoints, with
  model discovery and **Test Connection**. Addresses must use HTTPS, except on this
  Mac (localhost).
- **MCP server:** lets a terminal AI client read and edit the open folder through
  BugText.

API keys are stored in the macOS Keychain, never in `agent.json`. Document text and
attachments are sent as untrusted user context, never as system instructions.

## Settings

Open Settings with `⌘,` or **BugText → Settings…** (or the activity-bar gear). It fills
the window with seven pages: General, Editing, Export, Git, Themes, Shortcuts and AI. The search box
jumps to any setting. Leave with `Esc`, `⌘[`, the Back button, the gear, or `⌘,` again; your
tabs, unsaved text, cursor and split are exactly as you left them. Changes apply
immediately and show up in every open window. General has Typography — a size and a
font for the app, File Explorer, Editor and Sub Editor; choose Custom… to type any
installed font (Enter applies, Escape cancels). PDF pages follow zoom, not these sizes.
Show Hidden Files (also in the Explorer's ⋯ menu) hides names starting with a dot.
General also has the app-icon picker, which changes the Dock icon, and buttons to edit
`settings.json` / `agent.json` as text.

## Keyboard shortcuts

All shortcuts are customizable: **View → Keyboard Shortcuts** (or the **Shortcuts** page in
Settings) lists every command and lets you rebind, reset, or restore defaults.

| Shortcut | Action |
|----------|--------|
| `⌘⇧N` | New window |
| `⌘N` | New file |
| `⌘O` | Open file |
| `⌘⇧O` | Open folder |
| `⌘S` | Save |
| `⌘⇧S` | Save As |
| `⌘W` | Close active tab |
| `⌘K` | Command/file palette |
| `⌘F` | Find in document |
| `⌘⇧F` | Find in folder |
| `⌘B` | Show/hide Explorer |
| `⌘P` | Show/hide Preview |
| `⌘E` | Reading View (Edit PDF in a PDF) |
| `⌘+` / `⌘−` / `⌘0` | Zoom in / out / reset |
| `Enter` | Send AI chat message (Shift+Enter = newline) |

## Themes and status

Use the theme dropdown in the bottom status bar for quick switching. The status bar
also shows the file type, cursor line/column, and word count where applicable.

## Updates

Choose **Help → Check for Updates…** for a manual check: Settings → General opens and
the Check for updates row shows the answer. When a newer version exists the button
reads **Download <version>** and opens the download page in your browser; it never
installs anything itself. Enable automatic checks from Settings → General → Update
checks or **Help → Automatically Check for Updates**. BugText then checks at most once
per 24 hours and shows a notice once for each new version.

Each Settings page has a **Guide** link at the top that opens the matching page of the
online guide.

## Export

Export options depend on the active document. For a PDF, Export offers Save a Copy….
Rendered PDF/DOCX export requires:

```bash
brew install pandoc typst
```

BugText checks these tools before asking where to save and shows the missing install
command when setup is incomplete. PDF and Word export show callouts as quotes with
bold labels. Exported footnotes retain their numbers and text without in-page
links or return arrows. Image exports retain the coloured callout boxes. Export and
presentation mode omit the preview copy buttons and diagram controls.

**File > Export > Combine Notes…** joins notes of the open folder into one PDF or Word
file, a chapter per note. Drag the chapters into order, or press ⌥↑ and ⌥↓. Right-click
a folder to start with all its notes.

This help document is itself Markdown and opens as a normal BugText tab.
