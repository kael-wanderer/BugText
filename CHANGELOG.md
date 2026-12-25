# Changelog

All notable changes to BugText (formerly mdFlow) are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Combine Notes… (File ▸ Export, the Export menu, a folder's right-click menu, palette): joins up to 200 notes of the open folder into one PDF or Word file. Each note is a chapter on a new page, links between the notes go to the right chapter or heading, and pictures, footnotes and one reference list come along. Put the chapters in order by dragging or with ⌥↑ and ⌥↓, or add every note a note links to. The notes are not changed.

### Fixed
- The export sheet no longer says "All images found" when a picture in a folder above the note (`../`) is missing. (BUG-090)
- Two pages of the guide had properties BugText could not read, because of a colon in the summary.
- Project Overview shows a decision's summary without Markdown marks, like the tasks below it. Copy as Markdown keeps them. (BUG-089)

## [0.5.0] - 2026-12-25

Everything since 0.4.0. The main changes:

- **Simple and Workspace windows:** loose documents open in a simple window, folders in a Workspace with the new layout. Tabs move between them with unsaved text kept.
- **Live Preview** in the editor: headings, lists, tasks, tables, math and diagrams are drawn while you write.
- **Review queue** for notes changed outside your own editing, with the changes marked in the note.
- **Capture while reading:** save excerpts and tasks with a link back to their source, and check saved excerpts later.
- **Links:** follow, complete and check note links, and rename a note or heading together with the links to it.
- **Tasks, properties and Project Overview** for a whole folder, and Quick Note from any app.
- **AI actions and recipes** in one list, and tools for agents over MCP.
- **Import** from web pages, Word and CSV; citations; slides; PDF highlights, comments and page organization.
- **API keys** are kept in a file encrypted with this Mac's Secure Enclave, so updates no longer ask for a password.

### Added
- Process Quick Note Entries (palette): go through the entries of the inbox or a daily note one at a time and make each a task, add it to another note or start a note with it, with a preview first. The other note is on disk before the entry becomes a link; if the second step fails the entry stays and Retry link only adds nothing twice.
- Check Saved Excerpts (palette): lists the folder's saved excerpts as Matches, Found elsewhere, Needs review, Missing source or Unchecked, and shows each beside what its source says now. Read only.
- Rename Heading (Outline right-click, F2, palette): previews the heading and every link in the folder to it, also links to a same-named heading whose number shifts, then changes them. Notes that changed since the preview are skipped and named.
- Check folder links (Links panel, palette): lists links to missing notes and headings by note. What could not be checked is listed as not verified, never as broken. No web requests, no repairs.
- Find in Folder: recent searches for this session and saved searches for the folder, both with their options. They show while the field is empty.
- Review queue: Review & next marks a note and opens the next one, and Return to work goes back to the note, cursor and scroll position from before the review. Both are also in the View menu, without a shortcut.
- Move a tab to a Workspace that is not open yet: Choose Folder… in the move sheet opens the project folder, then asks before moving. A failed move offers Retry.
- The AI panel bar says what an action will send, how much and to which engine. The run sheet of an action says how many notes were left out and how much text was cut.
- The capture menu shows the shortcut of each choice, as set in Settings.
- MCP: three tools for agents. `get_backlinks` lists the links other notes have to a note, with the line each is on. `read_properties` returns a note's properties and revision without its text. `update_properties` changes or removes named properties and leaves comments, order and text as they are, with the same recovery copy, conflict checks and Undo as `update_note`.
- Simple windows for loose documents, with Continue, contextual document actions and tabbed PDF, Markdown, text and HTML. Opening a folder uses a separate Workspace window with the existing Workbench. General controls where new files open and which window types return on launch.
- Move an open tab between Simple and Workspace, or use Open Beside to bring it into a Workspace's Sub pane. Tab moves preserve unsaved text and reading positions through the existing recovery and document engines.
- Explicit file and folder launches bypass automatic session restoration. Window layouts are tracked independently, and quit waits for open windows to acknowledge their recovery writes.
- Workbench layout: a 48 px title row with a Files button that shows or hides the sidebar, the folder name, **Search files or commands** (⌘K), a "N drafts · Review" chip while recovery drafts wait, and Settings. The sidebar lists its places with names and shortcut hints (Search, Find in Folder, Files, Outline, Source Control, Review, AI assistant, Export). A new sidebar is 17 % of the window, between 212 and 290 px. Under 1100 px labels shorten; under 850 px the sidebar opens over the notes.
- ⌘K palette: All, Files, Commands and Text filters (<kbd>Tab</kbd> switches). Text lists up to 20 matching lines from the folder; picking one opens the note there with the match selected, and refuses a line that changed since. The last row, Find in Folder, runs the full search. Palette lookups no longer stop a search running in the Search panel.
- Window toolbar: labeled Single, Read and Preview modes, **Second file** (open another note in Sub, moving it if it is already open), and **Synced** for scroll sync while split. The bars between editor and preview and between Main and Sub are 7 px grips you can focus and move with the arrow keys, Home and End; <kbd>Return</kbd> or a double-click puts them back in the middle.
- Workbench theme (dark): navy editor and panels with a blue accent.
- MCP: errors carry a stable code next to the message (for example `conflict`, `stale_revision`, `not_found`, `exists`, `timeout`, `unknown_outcome`). `list_files` pages through large folders with `cursor` / `next_cursor`, `read_note` can read part of a long note with `from_line` and `line_count` (with `total_lines` and the whole note's revision), and `create_note` returns the new note's revision. Tool descriptions state absolute paths, the allowed extensions and the 1 MB limit. The MCP guide page has a section for agent authors.
- Coding CLI run summary: deleted files are listed, and changed files the review queue does not track (such as `.txt`) are marked "not in review queue" so you can check them by hand.
- Accessibility: the Search field is named "Find in Folder", and a screen reader hears the final result once ("12 matches in 4 files", "No matches", "Stopped at 500 matches — refine the search") instead of every progress update. A search where some PDFs could not be read says so instead of reporting zero matches.
- PDF annotation export: the sheet shows "First 20 of N lines" when its preview is cut, and returns focus to the Export button when it closes.
- Developer checks: `npm run test` and the new `npm run typecheck` stop with "Run npm install first." when local Vitest or TypeScript is missing, instead of fetching packages; `npm run feed-preview [-- <last build>]` prints the proposed update-feed entry; `npm run check:bundle` fails when the startup chunk passes 800,000 bytes after a build; a test checks native menu ids against the keymap.
- Live Preview: a footnote reference `[^1]` shows as a small raised label without its brackets, like the preview, when the note has a `[^1]: …` definition. A reference with no definition stays as text; definitions are unchanged. The brackets come back while the cursor touches the reference.
- Live Preview, stage 3: tables, `$$` math blocks and Mermaid diagrams are drawn with the preview's renderers (sanitized), and inline `$x$` math with KaTeX. They are for reading: clicking or moving the cursor into one shows its Markdown to edit. Prices like `$5 and $10`, `$$` inside code blocks and front matter stay as text. A link inside a drawn table does not open; the click edits the table. Only the visible part of the note and one screen around it are scanned, so typing stays fast in long notes.
- Live Preview, stage 2: bullets show as •, tasks as checkboxes you can click (one undo step, with the completion date when that setting is on; the cursor does not move), quotes get a side bar and callouts (`> [!warning]`) their colour and label, `---` shows as a rule, code blocks are tinted with their fence lines dimmed, and an image alone on its line is drawn (up to 360 px tall; a missing file shows "Image not found"). Only https and note-relative image paths are drawn; anything else stays as text. Front matter always stays as text. The marks come back on the line your cursor is on.
- Live Preview, stage 1: headings show at their size (the `#` marks hide except on the line you are on), `~~strikethrough~~` is drawn, a link to a note that does not exist gets a dashed underline, and link titles hide with the target. Arrow keys step over a hidden mark instead of stopping inside it. View ▸ Live Preview is now a check item and the setting is remembered after restart. `[text]` with no target is no longer drawn as a link.
- Links panel: **Show in Local Graph** at the top opens the graph centred on the open note. The palette commands and the graph tab are unchanged.
- Quick Note from any app: turn it on in Settings ▸ Editing ▸ Templates, then ⌃⌥⌘N (recordable) opens a small Quick Note panel over the app in front while BugText is running. It shows the destination before you type; Return adds the line and gives focus back to the app you were in, Esc closes. The line goes to the folder of the BugText window used last, or to a pinned folder (opened in a window if none shows it). The panel never writes files itself: the window that owns the folder adds the line, so an open daily note changes as one undo step. Unsent text is kept for the rest of the day.
- Pasting a web address over selected words in a Markdown note makes a link, `[words](address)`, as one undo step, with the cursor after the link and brackets in the words escaped. Code blocks, inline code, plain-text files and Paste as Plain Text paste the address as it is. (The editor's built-in version, which left the words selected, is turned off.)
- Fold a heading's section in the Markdown editor: a gutter arrow on hover, ⌥⌘[ to fold at the cursor and ⌥⌘] to unfold. Moving the cursor into a folded section opens it; the file is not changed.
- macOS: a Go to file button in the middle of the title bar opens the ⌘K palette and shows which folder the window has open. The title bar is now drawn by BugText (drag it to move the window, double-click to zoom); the window title still names the file and folder in the Dock and Window menus.
- The Dock menu lists up to five recent folders (right-click the BugText icon). Choosing one brings forward the window that already shows it, or opens it in a new window. Folders that no longer exist are left out.
- Each Settings page has a Guide link next to its title that opens the guide page explaining it (AI ▸ Actions and AI ▸ MCP open their own pages). The guide test checks every linked page is published.
- Settings ▸ General ▸ Check for updates answers in the row: Checking…, up to date, Retry with the reason a check failed, or Download <version> opening the download page. Opening the page checks again when the last answer is older than five minutes. Help ▸ Check for Updates… opens this row instead of a dialog.
- Help ▸ BugText Guide Online (also in the palette) opens the user guide at kael.io.vn/projects/bugtext/docs in the browser; HELP.md links to it too. The guide pages carry screenshots.
- User guide: 30 pages in `docs/guide/` (Start Here, Recipes, Write, Notes and folders, Read and review, PDFs, AI, Reference), published by kael.io.vn at `/projects/bugtext/docs`. `npm run test` checks it: every listed page exists, frontmatter matches `guide.json`, links and images resolve, no HTML but `<kbd>`, and every slug in `published-slugs.txt` still answers.
- File ▸ Import: Web Page…, Word Document… and CSV… (also in the palette) turn a web page, a `.docx` or a `.csv` into a new note with `source`, `imported_at` and `source_digest` properties. Web pages are fetched over https only from public addresses, cleaned of scripts, navigation and page chrome, and converted by Pandoc; tables whose cells hold paragraphs or lists become plain paragraphs instead of being dropped; images stay linked to the web. Word images are copied into the images folder; the original Word or CSV file is copied to `<images folder>/originals/` and linked from the note. A CSV up to 500 rows and 50 columns becomes a table. Importing the same address or file again offers to open the earlier note. Needs `brew install pandoc` (Word documents need Pandoc 3.1.6 or later).
- Recipes: save a repeated AI job once as inputs, an instruction and where the result goes. Inputs are the current note, chosen notes, a folder and glob, a saved view, notes changed in the last N days, or tasks completed in the last N days (up to 200 notes, excluded notes never sent). The result goes to a note at a path pattern (`{{date}}`, `{{week}}`, `{{title}}`…), to Chat, or to the current note's properties. A run sheet shows what will be sent and where before anything is sent; running again shows a diff against the existing note and writes nothing until Accept. AI: Recipes… lists them with how many sources changed since the last run. Starters: Meeting notes, Compare reports, Weekly review, File this note. Settings ▸ AI ▸ Actions has a Recipes section and editor. `ai-actions.json` is now version 2.
- Decision note type (`type: decision`, `date`, `status: current`).
- Project Overview (View menu, palette, Explorer folder menu): a generated tab with key documents, decisions, open questions and blockers, next actions and changes since review, each linked to its source. Tasks can be ticked there. Copy as Markdown.
- Tasks in Folder groups tasks by Overdue, Today, This week, Later and No date, and ticks tasks in closed notes after a Recovery snapshot.
- Tasks: checking a task adds ` ✅ <date>` and unchecking removes it (Settings ▸ Editing ▸ Add completion date, on by default). A task may carry `due:YYYY-MM-DD` or `📅 YYYY-MM-DD`.
- AI folder search leaves out notes with `status: superseded`; Settings ▸ AI ▸ Context ▸ Include superseded notes sends them tagged `status="superseded"`. The context record lists what was left out.
- Mark as Superseded By… (palette, File menu, Explorer) sets `status` and `superseded_by` in one step. The Filter panel has Draft, Current and Superseded chips.
- Document status: `status: draft | current | superseded` shows a chip on the tab and the properties card; Reading view shows "Superseded by … · Open" and "Review was due …" from `superseded_by` and `review_by`.
- Capture while reading: select text in a Markdown note and choose Excerpt, Task, Ask AI or Copy link. An excerpt is saved as a quote with a link back to its heading, a task as a checklist line; both go to the note's companion notes file, today's daily note or a note you choose, remembered per folder. Text selected in Reading view is saved with Markdown characters escaped, so the saved quote reads exactly as selected. A note that is closed gets a Recovery snapshot first; an open one changes as one undo step. Edit menu: Save Excerpt… (⇧⌘E), Task from Selection…. Ask AI on text selected in Reading view sends the whole passage, even when its source has inline formatting.
- Following an excerpt or task link opens the source at its heading and highlights the quoted passage. An excerpt whose passage is gone says it changed since it was saved; a task, which holds your own words, just opens at the heading. A missing image's placeholder is never saved as part of a quote.
- The Notes button in the window toolbar shows how many entries a document's companion notes file holds and opens it in the Sub pane, creating it when missing. HTML pages also get Add note, titled from the page's `<title>`. View menu: Open Notes.
- Review bar Show diff compares the note with the version you reviewed, and Explain changes asks the Summarize engine for a summary of the changes grouped by section. A coding CLI run that changed notes offers Review changes in its summary card.
- Review bar: a queued note opened in Reading view shows what changed since you reviewed it, marks the changed blocks and Outline sections, and offers Previous / Next change, Later and Mark reviewed. View menu: Mark as Reviewed, Next Change, Previous Change.
- Review sidebar: notes changed outside your own editing are listed under Changed, New and Later with when, how much and by what route, with Mark reviewed, Later, Dismiss and Mark All Reviewed. The Review button shows a count and Explorer marks queued notes with a dot. View ▸ Show Review Queue opens it.
- Review queue tracking: BugText records which notes in the open folder were changed by a coding CLI run, an MCP client or another app since you last reviewed them. Your own saves count as reviewed. Settings ▸ General ▸ Review queue turns it off.
- A diagram that fails to render shows the error, a Show source toggle and Fix with AI, which proposes a corrected diagram in the usual diff review.
- Diagram Fullscreen: opens the diagram over its note window with wheel zoom and drag to pan; Esc closes.
- Diagrams show a toolbar on hover: zoom out, zoom in, Fit, Copy as PNG and Copy as SVG.
- Code blocks in the preview show a Copy button on hover.
- Footnotes: `[^id]` references and `[^id]: text` definitions render as numbered notes with links in both directions.
- Callouts: a quote starting with `[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]` or `[!CAUTION]` renders as a labelled box. PDF and Word export show it as a quote with a bold label.
- Presentation mode: present a Markdown note as slides (⇧⌘P), with speaker notes, laser pointer, black screen and a presenter window.
- Writing goals: a word target per note (`word_goal` property) or per session, with progress in the status bar and focus mode.
- PDF page organization with reorder, rotation, deletion, insertion, extraction, and Recovery-backed in-place saves.
- Citations from BibTeX and CSL JSON, with insertion and completion, styled preview references, and Pandoc citation export.
- Table view property editing, column controls and reviewed bulk changes with Recovery snapshots.
- macOS spelling feedback in Markdown and plain text, with suggestions, session ignore, dictionary learning and a setting in Editing.
- Source Control sidebar for explicit Git commits, fast-forward pull, reviewed merge, push, and a redacted Git log.
- The Links tab finds unlinked mentions and lets you review and link them, with Recovery snapshots for closed notes.
- Large folders refresh less often while preserving open-file checks; Settings ▸ General controls the mode and performance diagnostics are available from the status bar and command palette.
- A status bar follows the focused Markdown or plain-text pane with cursor position, selection counts, document word count, reading time at 230 words per minute, and save/recovery state. Click the cursor to open Go to Line or the count to open writing goals; Settings ▸ Editing and View ▸ Show Status Bar control visibility.
- Graph view tabs from the command palette: local links and backlinks at depth 1 or 2, folder graphs capped at the 500 most-linked notes, folder/orphan filters, missing targets, keyboard navigation and zoom. Layout runs in a Web Worker with a fixed 300-step budget.
- Folder-scoped bookmarks capture the current note and line, with a keyboard-accessible list and safe Missing states. Add Bookmark (⌥⌘B), Show Bookmarks (⇧⌥⌘B), and per-window Go Back / Go Forward (⌃⌘Left / Right) are available from the palette and native menus; note navigation retains up to 100 entries.
- Read-only Table view from Filter and the command palette, with property columns, sorting, keyboard navigation and batches of 500 notes.
- Open Daily Note (⇧⌘D; ⌥⌘D is reserved by the macOS Dock) opens today's note in `Daily/` inside the open folder. On first use it creates the note with a `date` property and a heading. It never overwrites an existing note.
- New Tab (⌘T) creates an untitled document, the same as New File (⌘N).
- Filter sidebar (⇧⌥⌘F) and folder search operators for tags, properties, paths and dates.
- A properties card above Markdown notes shows and edits frontmatter values, with parse errors shown safely. Tags are indexed from frontmatter and inline `#tag` text.
- PDF highlights and comments, an annotations panel, linked Copy Quote and Markdown export to notes or the clipboard.
- Replace in Folder (⌥⌘F) previews selected text changes, supports include/exclude globs and regex groups, and offers Recovery-backed undo.
- PDF and Word export presets, with a pre-export sheet checking tools, fonts and missing images; manage presets and tool diagnostics in Settings ▸ Export.
- Named workspaces: Save Workspace As, automatic layout updates, and Close Workspace; Switch Workspace (⌃⌘O) groups Pinned, Workspaces and Recent folders. ⌘Enter or Open in New Window opens a separate window, with one window per workspace.
- A missing-files strip for workspace references, and pinned workspaces in File ▸ Workspaces and the Dock menu.
- Last-session restore of cursor, top line and PDF page; Reopen workspace windows and Manage workspaces in Settings ▸ General ▸ Session.
- My actions in Settings ▸ AI ▸ Actions: save Edit or Answer prompts, choose their input and engine, and run them from ⌘K, the editor AI menu or the panel bar. Actions send only their input without folder access.
- Named conversations per folder and a No folder group, with New chat (⌥⌘J), rename, Delete with Undo, cross-window updates, 400-message retention, seven-day trash and migration of earlier chat history.
- Context chips saved per conversation and a Context sent disclosure showing the note or selection, retained excerpts, files and trimming for each reply.
- Never send to AI patterns in Settings ▸ AI ▸ Context, enforced for indexing, mentions, attachment reads, open-note context and actions. Local CLI agents with folder access can still open those files themselves.
- Note-link completion after `](` and reference definitions, including heading suggestions.
- Insert Link to Note… (⌥⌘L) with fuzzy note filtering and optional headings.
- Follow note and web links from preview, or use ⌘-click / Open Link in the editor.
- Links tab beside Outline (⇧⌥⌘O), with backlinks, context and broken targets.
- Update links? review after Explorer rename/move, with checked target edits, one undo step in open tabs and Recovery snapshots before closed-file writes.
- Links settings under Settings ▸ Editing for suggestions and rename review.
- New from Template (⌥⌘N, File menu, ⌘K and the Explorer context menu): pick a template, type a title, and get a dated, named note in the right folder with the cursor ready. Three starter templates are created on first use.
- Quick Note (⌃⌘N): add a timestamped line to today's daily note or an inbox file without leaving your document.
- Templates settings under Settings ▸ Editing: templates folder, default folder, date format, and where quick notes go.
- Folder search shows text results first, PDF progress and Stop, and notes for limits and skipped files.
- Review unsaved documents individually after a crash, compare each with its file,
  and restore or discard selected drafts. A launch strip offers Review, Restore all,
  and Later; discarded drafts can be brought back for seven days or undone from a toast.

### Changed
- Window toolbar: the view modes are Edit, Read and Split in every window. In a narrow pane, controls that do not fit move into More, and tooltips show the shortcut in use.
- The properties card has Hide source, which folds the properties block away for as long as the tab is open. Show source, a search match or the cursor opens it again.
- Project Overview and Tasks in Folder show tasks without Markdown marks and date codes.
- Saved API keys no longer make macOS ask for your password after every update. They are now kept in a file encrypted with this Mac's security chip (the Secure Enclave) instead of the Keychain. Existing keys move over the first time they are used, and macOS may ask once more for each. On a new Mac, enter the keys again. Macs without that chip, or before macOS 14, keep using the Keychain.
- AI actions and recipes are one list, called actions. Settings ▸ AI ▸ Actions has one list you can reorder, one form and one **Start from…** menu; **Reads** and **Result** decide how an action runs. An action that reads chosen notes, or writes a note or properties, is marked **Asks first** and shows what will be sent before every run, as recipes did. In ⌘K every action is `AI: <name>`, and **AI: Actions…** (was AI: Recipes…) lists them all; a shortcut set for it keeps working. `ai-actions.json` is unchanged.
- BugText asks before it changes a file outside the files and folders you opened or saved to (`docs/specs/save-path-checks.html`), for example a note you reached through a link. The question is a macOS dialog that shows where the change really lands. Allow remembers that one file; Don't Save (or Esc) writes nothing and keeps your text and its recovery draft; Return does nothing, so typing cannot allow it. Agents are refused instead of asking, and BugText's own settings folder cannot be written from a document. Changes outside the list are also noted in `path-grants-log.jsonl` in the settings folder on this Mac (time, action and path; never contents).
- An HTML page has its own companion notes file, `page.html.notes.md`, apart from the notes of `page.md` beside it. A page whose notes are already in `page.notes.md` keeps using that file; nothing is moved or renamed.
- Settings: the pages are a row at the top with Back, the title and a search across every page; pages are centred up to 1150 px. AI's own pages are listed on the left of the AI page. General shows App, File Explorer, Editor and Sub Editor fonts in one table of font and size. Settings opens from the title row instead of the activity bar.
- Each pane's path and file-type line now sits under its tab strip, and the preview text is set in a column about 800 px wide.
- The coding CLI run summary's link to the review queue reads "Open review queue", because it opens the whole queue.
- User guide: "Your first five minutes" starts with writing and saving one note, then searching a folder.
- The review bar above a queued note is one row: what changed, a change stepper (‹ · "2 of 5" · Next change ›), Show diff, More (Explain changes, Later) and Mark reviewed. Mark reviewed is a fixed blue in every theme, so it reads as the main action in grey-accent themes too. Show diff is hidden when there is no reviewed version, and moves into More when the bar is narrower than 700 px. The More menu works with the arrow keys; Esc closes it and returns focus to the button.
- The Welcome to BugText card offers New Note first, then Open Folder and Show Shortcuts, so you can start writing at once.
- After an in-app Quick Note, the message names the note relative to the folder, for example "Added to Daily/2026-11-29.md", not only its file name.
- Settings ▸ AI ▸ API providers: Edit… moves the connection form into view and puts the cursor in its first field. Test Connection reads "Testing…" with "Checking the connection…" until the answer comes, and Test text model says it is testing.
- PDF: when a direct text replacement can't be written into the PDF's own text, Save and Save a Copy now ask first (Save Visual Replacement or Return to Edits) instead of saving it covered and retyped and saying so afterwards. Return to Edits writes nothing and keeps the edits.
- The window toolbar no longer has a Present button; View ▸ Present (⇧⌘P), Present from Current Slide and the ⌘K palette still start a presentation.
- The title bar button reads "Go to file or command — <folder>" after a folder opens, so it still says it runs commands.
- Settings ▸ Shortcuts names the command a duplicate shortcut clashes with ("Also used by Open…") under each clashing row, instead of only "another command".
- Dock ▸ Recent Folders adds the parent folder to names that repeat ("Notes — Work", "Notes — Home").
- Review sidebar: each note's name is a button that opens it, with a visible focus ring on it and on the row's buttons; the row itself is no longer a focus stop.
- The built-in Daily log template now places notes in `Daily/` (was `journal/`). Templates already in your templates folder keep their own folder.
- AI Chat and Answer actions show replies as Markdown (bold, lists, code, tables, links) instead of raw `**` and `-` characters. The model's text is untrusted: raw HTML is shown as text, images are never loaded, and links open a note inside the folder or the browser, never inside the app window. Copy, Insert, Save as new note and saved conversations keep the Markdown.
- The sidebar can be dragged up to 70% of the window (was 480 px), always leaving the editor at least 320 px; a narrower window shrinks it on screen without forgetting the chosen width. Double-click the edge to reset it to 240 px. Long file names in the Explorer are cut in the middle (`2026-11-26-cod…ex-skit.md`) so the end and extension stay visible, and hovering a cut name shows its full path.
- Search and the ⌘K file list skip what git ignores: in a git repository, files matched by `.gitignore`, `.git/info/exclude` or `.ignore` are left out, and `node_modules` and `__pycache__` always are (the sidebar still shows everything, and a pasted path to an ignored file still opens). Compiled Python files are no longer read as text. Search results have a right-click menu (Open, Open to the Side, Reveal in Finder, Reveal in Explorer View, Copy Path, Copy Relative Path), and each file's ▸ arrow, or ← / →, hides or shows its matches.
- Search panel: every query also lists matching file names at the top (at most 5, then Show all in ⌘K), as soon as you type, before the content search finishes. One click opens a result: a file opens with the editor focused, a matching line opens at that line with the match selected; the results stay so you can open the next one, and the last one opened is marked. ↑/↓ and Enter work from the search box, also while the search is still running. A pasted path (relative, absolute inside the folder, or a file the search leaves out) opens on Enter. Matched text shows in the theme's accent colour and a line separates each file's results. Binary files are no longer listed as skipped; files too large or unreadable are one collapsed line under the results. Replace keeps its preview box.
- ⌘K palette file results show the file name first in bold, with matched letters highlighted and the folder dimmed after it, so a long path no longer hides the name. An exact path or file name comes first (an exact path is marked *exact*), then names that start with the query, then fuzzy matches; spaces in the query are ignored. A pasted path may start with `./` or the open folder's full path and end in `:line`, which opens the file at that line.
- The window title names what the window shows: `file — folder` (the workspace name when one is open, `●` before the file when it has unsaved changes, the folder alone when no file is open). Two BugText windows now appear by name in the Dock menu and the Window menu instead of both as "BugText".
- Automatic update checks announce a new version once, as a notice with Download, instead of a dialog at launch.
- Builds are signed with the stable local identity "BugText Local Dev" (`npm run build:app`, which sets `APPLE_SIGNING_IDENTITY`), so after an update the macOS Keychain keeps "Always Allow" for saved API keys instead of asking for the login password again. The first build signed this way asks once per saved key.
- Mermaid 12 (12.3): diagrams keep the previous dagre layout and classic look, with the same strict security settings. Clears the bundled KaTeX advisory.

### Fixed
- Settings ▸ AI ▸ Actions keeps an unfinished action when you look at another page, and no longer overwrites changes made to the actions file in the meantime: it shows both versions to compare.
- A window opened while another one has unsaved text no longer says that text was recovered from the last session.
- Open Beside into a Workspace with no document open puts the tab in Main instead of failing.
- A folded heading on the first line stays folded, and the cursor stays in place, when you click or type elsewhere in the note.
- Process Quick Note Entries lists an entry that is a web link, or that has words after a link, and leaves out filed entries whose note title has square brackets.
- A quick action stops when the selection or note it was shown for has changed, instead of sending the whole note.
- Headings of closed notes with Windows line endings were missing from link checks and suggestions after the note changed on disk.
- Settings opens in a Simple window with no document. It was a blank area until you opened or created a note. (BUG-086)
- AI commands in a Simple window show their answer: the AI panel opens beside the document for New chat, Proofread, Rewrite, Summarize and your own actions, and closes with ×. The command ran before, but the panel stayed hidden. (BUG-087)
- A Workspace window left with the AI panel open brings the chat back after a restart. The panel came back empty until you closed and opened it. (BUG-088)
- Typing in Reading view no longer edits the note behind it. The hidden editor kept the text selection after you switched to Read, or opened the graph, a table or the project overview over a note, so typed text went into the note unseen. Switching back puts the cursor where it was. (BUG-084)
- PDF Pages panel: **Organize…** fits inside the panel, and the close button is beside the title. (BUG-085)
- Settings ▸ AI ▸ Actions: dragging an action to reorder it works in the app. The drop never reached the page, so the order did not change. (BUG-083)
- Opening a file or folder from Finder while BugText is not running counts as choosing it, so the first save or Git action there no longer asks for permission. (BUG-081)
- About, Settings and the update check use the build's real number again; build 304 took itself for 295, so it would have kept offering an update to itself. (BUG-082)
- PDF export: an open task prints as an empty checkbox instead of a boxed "?", and a done one as a matching ticked box instead of an emoji. (BUG-080)
- After a PDF, Word or image export, a short message names the file that was saved.
- MCP: an agent whose request arrives just as BugText closes is told that BugText isn't running, instead of "BugText couldn't complete the request." (BUG-079)
- Creating, renaming, duplicating or copying a file no longer writes through a link that leads nowhere, which could create a file outside the folder. (BUG-078)
- Review queue: with a folder and one of its subfolders open in two windows, a save in BugText counts as yours in both. Before, one of them could list your own save as a change from outside. (BUG-071)
- Review queue: a note another app saves by deleting and writing it again keeps its reviewed state, a folder whose first listing comes back empty no longer queues every note as new, an MCP write that fails no longer labels the next change "MCP", and an older state that arrives late no longer replaces a newer one. (BUG-071)
- Saving an excerpt or task to a note that is a link to a file outside the folder no longer copies that file's text into Recovery before the save is refused. (BUG-072)
- The Notes button's count follows a companion note you edit by hand. (BUG-072)
- ⌘K no longer opens the palette behind an open sheet or dialog. (BUG-073)
- Settings ▸ AI ▸ MCP server fits the window: the Register buttons were cut off at the right in a narrow window. (BUG-077)
- Recipes: a note title with dots (`report.final.md`) works in an output path; the editor says why Save is off and refuses a path a run would refuse; completed tasks include ticks not saved yet; a recipe cannot run twice at once; when Chat is off or busy you are told before the run sheet; a result put in an open tab says it still has to be saved; the run history drops its oldest entries instead of no longer updating at 2 MB; a reply that starts with a heading between two rules keeps it as text. (BUG-074)
- Import: web pages in encodings other than UTF-8 (Shift-JIS, windows-1252 and others) keep their characters, images without an address are left out, and a failed Word or CSV import says where the original was copied. More reserved IPv6 ranges are refused. (BUG-075)
- Settings ▸ AI ▸ API providers: a local server that answers with an error, such as a rejected key, shows that error instead of "Could not reach … — is it running?". (BUG-076)
- AI: a closing tag in capitals or with spaces inside a note can no longer end the block that marks the note as untrusted text. "Searched N notes" leaves out notes excluded from AI context.
- Export suggests the note's own name and folder instead of "Untitled". Disabled buttons in Settings look disabled.
- Only one question about a changed file is open at a time. Before, choosing Overwrite could bring up "File changed on disk" straight after, which took the next keystrokes, and ⌘S during that question could later save older text over a file you had just reloaded. (BUG-070)
- Saving a note over a version another app wrote, after Overwrite or Use draft, puts that version in Version History first ("Before overwrite"). Before, it was gone. If the copy cannot be stored, the note is not saved and BugText says so. (BUG-068)
- The draft comparison's left title is no longer covered by the macOS window buttons. (BUG-069)
- A window whose page stops (macOS can end a web page's process) comes back with its documents and shows waiting drafts right away. Before, it came back without its tabs and its unsaved text was not mentioned until the next launch. If it stops again within a minute it starts empty, since one of the documents may be the cause. (BUG-065)
- Typing in or saving a note no longer replaces its older unsaved draft while that draft still waits in Recovery, for example after a relaunch. Both are kept and listed. (BUG-067)
- MCP: an edit no longer overwrites what another app wrote to an open note before BugText reloaded it. A tab without unsaved text takes the new file first and the edit is checked against it; if the tab has unsaved text too, the edit is refused with `conflict` and nothing is written. (BUG-066)
- An edit from an MCP client could disappear when it arrived just as its note's tab moved to another window: it was written to the file, then overwritten by the next edit (a copy stayed in Version History). Edits now follow the tab as it changes windows, and one that arrives too late is refused so the client can retry.
- A Simple window that could not close after its last tab moved away keeps saving its layout.
- Native macOS Quit waits for pending recovery writes, including edits made immediately before quitting. A failed flush keeps the windows open.
- A cross-window move keeps the source tab until the destination has installed it. A failed installation rolls back the destination and keeps the source and its recovery draft.
- Quit no longer waits on, or is cancelled by, a window that is still starting or never finished starting. A window closed while Quit waits no longer holds it up for 15 seconds.
- A file queued for a window that closes before opening it is now reported instead of silently dropped.
- Settings → AI and selection AI actions work in Simple windows. Their saved state loads shortly after the document appears, so a Simple window still starts without AI work.
- Simple windows: a single PDF no longer shows an empty strip under the title row, and the ⌘K palette leaves out project-only commands such as Project Overview and Import.
- An unreadable saved window layout from an older version is reported once, not on every launch. Its original data is still kept.
- Unavailable files stay listed in saved workspace layouts until explicitly removed. A tab opened outside a workspace's roots stays outside its MCP automation scope.
- Light themes: hover shading on Explorer rows, the tab ×, Explorer and AI panel buttons and the Compare view was a fixed white tint, which hardly shows on a light background. It now comes from each theme's text colour, so hovers show in every theme.
- After changing an editor's font or size in Settings, its line numbers could sit out of line with the text until you clicked in it. The editors now measure their lines again whenever fonts, sizes or zoom change, and when Settings closes.
- Light themes: scrollbars (tab strip, preview, Explorer) were a fixed dark grey and showed as a heavy bar under a crowded tab strip. They now take a faint shade of each theme's muted text.
- In a narrow pane the active tab shortens too, so its close button stays inside the pane instead of running past its edge. Status chips on tabs are hidden there; the Properties card still shows the status.
- The formatting bar (Bold, Italic, … Context actions) is hidden in an editor pane narrower than about 400 px, instead of cutting off its last buttons. The formatting shortcuts and menus still work there, and the bar comes back when the pane is wider.
- A pane dragged down to its narrowest (the 20 % end of the Main/Sub bar) puts its toolbar on a second row under the tabs, instead of cutting the toolbar's buttons off at the edge.
- The bar between editor and preview, and the one between the Main and Sub panes, take keyboard focus when clicked, so the arrow keys move them right after a click or drag. Before, only Tab reached them.
- ⌘K palette: a text result whose line you changed in an open tab but did not save now says "This result changed since the search" instead of opening the line with nothing selected. Results are checked against the open tab's text, unsaved edits included, and against the disk only for files that are not open; a line that unsaved edits moved opens where it is now.
- Tabs that do not fit beside the toolbar shorten to "…" (down to about 120 px each) before the tab strip scrolls, instead of the last one being cut off mid-name; the active tab keeps its whole name, and hovering a tab shows its full path.
- Text drawn in the theme's accent colour is readable in every theme: the active tab, sidebar item, palette row and filter, the palette's matched words (now also semibold), Settings categories and the drafts chip. Themes with a faint accent (the default Dark, Ayu Light, Solarized, Everforest, Nord and others) now draw that text in a darker or lighter shade of the accent that reaches 4.5:1 contrast; borders and focus rings keep the original colour. A test checks every theme.
- Settings ▸ AI ▸ Use for: in a narrow window the effort menu no longer runs past the right edge of the page.
- Mermaid diagrams follow the theme: light themes draw them with light boxes instead of the dark palette, and switching between a light and a dark theme redraws the open preview. Exported PDF, Word and HTML files always use the light palette, since they print on a white page. (A diagram drawn in Live Preview takes the new palette the next time it is drawn.)
- Opening a folder with BugText when the app was not running (`open -a BugText <folder>`) opens one window on that folder. Before, an empty window stayed in front of the folder's window.
- MCP: an agent's edit is refused, and nothing changes, if you type in the note or open it while BugText saves the recovery copy, or if the note changed on disk since the agent read it. An edit with `edits` and a `revision` is refused when the note changed since that revision.
- MCP: two agents creating the same note at once can no longer both succeed; the second is told the note already exists. This also works on disks without hard links.
- MCP: when the connection to BugText breaks after an agent sent a change, the change is not sent a second time; the agent is told the outcome is unknown and to read the note again.
- After a coding CLI run, the summary card says when BugText couldn't check every file in the folder ("this list may be incomplete") instead of showing false additions or deletions or implying nothing changed.
- Presentation: Escape pressed right after starting (within about half a second, while the window animates into full screen) now leaves. macOS drops key presses during that animation, so BugText now catches Escape before the page does while presenting, and for the first two seconds also reads the Escape key directly. Escape still closes the speaker notes first.
- Presentation: after leaving, the keyboard works in the editor again at once. Before, keys such as ⌘K did nothing until you clicked in the window.
- Agent edits no longer go ahead without a recovery copy. An MCP edit or a Local CLI run used to carry on when the "Before … edit" snapshot could not be saved (for example on a full disk), and MCP still answered that a snapshot was taken; the 10-minute limit on snapshots of a clean note then skipped the next try too. Now the MCP edit is refused with "Could not save a recovery copy, so the note was not changed. Try again." and the CLI run does not start, naming the note. A failure to remove old copies after a new one is saved no longer counts as a failed snapshot (this also stops table, task, recipe and note-type edits being refused for it).
- MCP `search` with a `folder` now returns only notes inside that folder; it used to search the whole open folder and could return notes from sibling folders.
- Agent edit notices: two notes with the same file name edited by one agent within a few seconds share no notice anymore. Each note has its own notice and Undo (before, Undo could revert the first note while its button followed the second), and the notice names the parent folder while the names clash.
- Docs: the guide, Settings and tool descriptions now say that MCP agents can reach notes open in a tab outside the open folders, not only the folders.
- A note changed in another app while it had unsaved edits: choosing **Reload** in the "File changed on disk" dialog now loads the file. It used to keep the edits on screen while recording the new file as seen, so the next Save overwrote the other app's change without a warning. If the note was closed or changed during the dialog, nothing is reloaded and Save still warns.
- "File changed on disk" no longer asks twice for the same change when the window regains focus while a refresh is running.
- AI settings: when `agent.json` could not be read at launch, changes are refused with a message saying so (not one about the keychain), and fixing the file in another window lets this window save again without a restart.
- Source Control: changing a setting, or anything that rechecks the same folder, no longer unlocks the buttons and hides Cancel while a pull, push or commit is still running, and no longer clears the commit message.
- AI panel: while a quick action or recipe runs in Chat, the button says Cancel (it said Send but cancelled the action).
- AI panel: an error while filing a finished reply no longer leaves the button stuck on Cancel.
- Quick Note from any app: opening the panel again right after adding a line no longer closes it after a moment, and text typed after reopening is not cleared when the earlier line finishes adding.
- PDF: after **Keep Editing** on "This PDF changed on disk", later changes to the file are noticed again (before, the view stopped watching the file).
- Presentation: Escape pressed in the first moment after starting, before the slides appear, now leaves too.
- AI chat: **Cancel** works on your own request even after another window starts answering in the same chat.
- AI chat: a chat that another window deletes while this one is answering stays on screen and is saved again, instead of the answer disappearing mid-stream.
- Switching tabs no longer stops reading positions from being saved after a restore fails part-way.
- Closing a tab after a dialog no longer undoes tabs that opened, closed or moved while the dialog was open.
- Quick Note from any app: with two notes added at once, focus still returns to the app you came from.
- MCP: a request that fails badly no longer leaves the connected-clients count too high.
- Live Preview that fails to load turns itself off and loads again on the next try, instead of staying on with nothing drawn.
- PDF: OCR on a page you scroll away from while it runs now reads the page and places its text correctly (before, it could read an emptied page image).
- PDF: opening another document while a PDF is still loading no longer leaves the old one listening to every scroll and resize.
- OCR that finishes while the PDF is being saved now says its text was not added, instead of claiming it was.
- Source Control no longer disappears after one failed Git check; a folder whose check failed is checked again when the window comes back.
- A failed listing of the open folder keeps the last file list (palette, links, AI) instead of emptying it, and an older listing can no longer replace a newer one.
- AI connection editor: a typed API key survives switching the preset and a failed save, and typing a key after **Remove API Key** replaces the key instead of still saying it will be removed.
- Presentation: **Leave** pressed while the window is still going fullscreen now leaves once it gets there, and a presentation that fails to start says so and can be started again.
- PDF: an edit made while a save is writing the file is no longer lost. The pages and the Properties panel take no input until the save ends (before, the edit was wiped along with the saved ones without being written).
- PDF: the "This PDF changed on disk" bar now stays in view under the toolbar. It used to sit above the pages and slide out of sight under the toolbar once the PDF was scrolled, so an outside change to a PDF with unsaved edits went unnoticed until the view reloaded.
- PDF: pressing Organize Pages twice quickly opens one organizer, not two stacked ones.
- PDF: pressing Recognize Text twice while the page is still drawing runs OCR once instead of adding the text twice.
- Explorer: a drag ends cleanly when it is interrupted, Escape is pressed or the window loses focus; the drag label no longer stays stuck to the pointer.
- The Filter panel and the Replace review load again on next use after a failed first load, instead of staying broken until restart.
- MCP server: a passing error accepting a connection (too many open files, a client hanging up first) no longer stops the server, and a lasting one turns the server off in Settings instead of showing it on with nothing listening.
- Presenter window: a presenter window that failed to open no longer leaves the window that asked for it marked as presenting.
- Build scripts: the signing-identity checks no longer pipe `security` or `codesign` output into `grep -q` under `pipefail`, where an early exit of grep can fail the check through SIGPIPE, and they match the identity by its exact name instead of any name containing it (BUG-057). `npm run build:app` now also verifies nested code and `codesign --verify --strict --deep`, clears Apple ID and API key variables so it never notarizes, accepts `CODESIGN_IDENTITY` for another identity (Apple Development identities are refused), and puts a `Read Me First.txt` in the DMG that says the app is self-signed and not notarized and gives the Open Anyway steps. The guide's Terminal step now removes only the quarantine flag (`xattr -dr com.apple.quarantine`).
- A newly opened tab starts at its first line. It used to keep the scroll offset of the tab shown before it, so a short note could open with its first line hidden above the top; each tab now keeps its own top line when you switch back.
- Live Preview: a drawn table no longer shows blank rows between its parts, and a drawn math block no longer has a tall gap above and below it.
- Live Preview: turning it on at the top of a note no longer clips the first heading. Changing Live Preview, soft wrap or line numbers keeps the same text at the top of the editor.
- A tab's status chip (draft, current, superseded) follows unsaved edits to the note's `status` property. It changed only after saving, because it read the folder index, which follows saves. While the properties are half-typed and invalid, the chip keeps its last value.
- Project Overview names key documents in sub-folders by their folder-relative path (`a/notes.md`, `b/notes.md`) instead of the bare file name, so two notes with the same name can be told apart.
- The properties card summary no longer repeats a draft/current/superseded status that its chip already shows, and says "1 property" instead of "1 properties".
- Next change and Previous change in a reviewed note step from the change you are on and wrap at the ends. In a short note that could not scroll far enough, Next change kept landing on the same change.
- Clicking a search result now puts the cursor on the matching line (BUG-056). The note opened at its last reading position instead, usually the top, because restoring that position a frame later undid the jump. The same fix covers links, unlinked mentions, Overview task rows, table rows, palette heading results and Open to the Side from a search result.
- Opening a folder through macOS (`open -a BugText <folder>`) opens it in a window, like the Dock's recent folders, instead of showing "Is a directory (os error 21)" (BUG-055).
- Settings ▸ Editing ▸ Quick Note from any app: the Shortcut button now records keys (BUG-054). After a click it showed "Press keys…" but ignored every key, and Escape closed Settings, because the app's web view does not give a clicked button keyboard focus. A click elsewhere now also stops recording, and the button is dimmed while the feature is off.
- Quick Note's daily target and Open Daily Note now use the same file, `Daily/YYYY-MM-DD.md` (BUG-053). Quick Note followed the Daily log template's folder (`journal/` by default) and the date format setting, so a line could be saved to a note that Open Daily Note never opened. A Daily log template now only sets the text a new day starts with. Notes already in `journal/` stay where they are.
- AI Chat folder search ignores common words such as "the", "did" and "why" in a question, so a note that only shares those words no longer outranks the note the question is about. A question made only of such words still searches with them.
- Settings ▸ AI ▸ Local CLI: the Claude Code Account label no longer runs into its menu.
- AI Chat folder search now also matches a note by its file name and section headings, not only its body text. A question about "the booking provider" missed `decisions/Booking provider.md` when those words appeared only in its name and heading.
- Dragging the sidebar or AI panel edge wider stopped as soon as the pointer crossed an HTML or PDF preview; the preview frame no longer catches the drag.
- Claude Code runs no longer fail with "Failed to refresh OAuth token: can't save to the Keychain" without a way out (BUG-049). The sandbox still does not let a run rewrite the login keychain; instead Settings ▸ AI ▸ Local CLI ▸ Claude Code takes an optional sign-in token from `claude setup-token`, kept in the Keychain and never sent through a proxy, and a run that needs a new sign-in says so with the exact `claude auth login` command for the profile in use.
- Review sidebar: hovering a row no longer makes it taller and moves the rows below; its buttons now sit over the row's details line.
- AI run card: the lines for created and deleted files take their colours from the theme, so they are readable on dark themes.
- File ▸ New Window opens beside the window you are using, on that window's display, instead of in the middle of the primary display.
- AI chat: when BugText could not read an API key (for example after Deny on the Keychain request), the error now says so instead of "The key was rejected."
- File ▸ Import: Cancel was disabled while a page was fetched or converted, Esc did nothing, and closing the sheet did not stop the import, so the sheet came back with the result and the note was still created. Cancel, Close and Esc now stop a running import: no note is created and the sheet stays closed. A Pandoc conversion that runs longer than a minute is stopped with "Pandoc took longer than a minute and was stopped."
- Update checks compared the feed's `0.4.0-build.254` with a bare `0.4.0`, so no build of the running version was ever offered. The running build now compares as `<version>-build.<build>`.
- Settings: the General page's note about PDF zoom and the Check again buttons on the Export and Git pages sat at the left edge of the window, outside the settings column. They now line up with the rest of the page (Check again at the right, like other buttons).
- Settings ▸ AI ▸ Context: Include superseded notes now describes the tag as it is sent (`status="superseded"`), not as `[superseded]`.
- Reading view: a `superseded_by` that is not a note in the folder, such as a web address, shows in full ("Superseded by https://example.com/x.md") instead of only its last part.
- Mark as Superseded By…: a failed write shows "Could not mark this note." instead of the raw system error.
- Mark as Superseded By… on a note with broken properties says so before the note picker opens, not after a note is chosen.
- Filter panel: the pressed Draft, Current or Superseded chip now looks pressed.
- AI context record: with Include superseded notes on, an excerpt from a superseded note is marked "(superseded)".
- Ticking a task in an open, unsaved note from Tasks in Folder or Project Overview now updates the list at once instead of after saving.
- Project Overview Copy as Markdown writes tasks as plain bullets, so pasting it into a note in the folder no longer adds new open tasks.
- Review: the margin mark beside a changed one-line paragraph now runs the full height of the block instead of a few pixels.
- Review: a note that another tool replaces while BugText is saving it is no longer recorded as reviewed with the other tool's content.
- Review: a new note's line count no longer counts the final newline as an extra line, so an empty note shows +0 and a one-line note +1.
- Tabs: the tab strip keeps the open note's tab in view when there are more tabs than fit, instead of jumping back to the first tabs.
- Windows: a second window closes from its close button again.
- A diagram with a syntax error no longer leaves Mermaid's error graphic below the window, which pushed the layout on every re-render.
- Folder search for AI context now matches Vietnamese and other accented words, with or without their accents.
- Properties: closing a tab now clears its remembered expanded state instead of keeping it for the rest of the session.
- Security: a checked folder write now writes the exact file that was checked, so a link swapped in after the check cannot redirect the write outside the open folder.
- Security: updated the HTML sanitizer (DOMPurify 3.4.17), Markdown renderer, PDF engine and KaTeX to versions without known advisories.
- Help guide: the AI and Settings sections now describe the current Chat panel, quick actions and the seven Settings pages.
- Removed unused code: the `word_count`, `export_tools` and `export_html` commands and an unused image-to-PDF module.
- Opening a PDF or other binary file over 500 MB now stops with a "too large to open" message instead of freezing the app.
- Duplicating, copying (including drag-and-drop from Finder) or trashing a large folder no longer freezes the window: those commands now run off the main thread, and the Explorer ignores repeat duplicate, delete, rename, move or drop actions until the running one finishes (progress cursor meanwhile).
- Re-selecting a PDF tab no longer discards an open page organization plan.
- Spell checking no longer underlines entire lines when macOS returns language-detection results.
- Links panel shows note targets as readable paths ("Meeting Notes.md", not "Meeting%20Notes.md").
- Unlinked Mentions no longer draws a second divider above its heading.
- Source Control: the Commit button says "Commit" instead of "Commit 0 files" when nothing is checked, and the conflict banner offers Open file for the selected conflicted file.
- The status bar no longer shows through at the bottom of the Settings screen.
- Search: Preview replace and the empty-result buttons use the panel's button style, and an empty result no longer repeats "No results".
- Undoing back to the saved text marks the tab saved again and drops its recovery draft; it stayed marked unsaved.
- Shortcut hints list modifiers in the standard macOS order (⌃⌥⇧⌘), e.g. ⇧⌘D instead of ⌘⇧D.
- Search: the result count now matches the list when Files to include/exclude hide some results.
- After linking a mention in an open note, Undo or closing the note without saving also removes it from "Linked from"; the list kept showing the undone link.
- Unlinked mentions in the Links tab use the panel's styles: compact Line, Link and Skip buttons and a section heading matching the others; they showed as large unstyled buttons.
- Export sheet summaries and Explorer notices use the muted text color; they referenced an undefined color variable.
- A disabled Commit button in Source Control looks disabled; it kept the accent color.
- Settings ▸ Git uses the standard on/off switch for Show Source Control instead of a plain checkbox.
- Show Git Log opens as a dialog with Copy and Close always visible and Esc to close; the buttons were below the full log and Esc did nothing.
- The Source Control diff for the selected file updates after Git actions and refreshes; it kept showing the earlier content, such as conflict markers already resolved.
- Source Control error messages (for example conflict markers left in a file, sign-in or network failures) stay visible; they disappeared about a second after appearing.
- The Source Control conflict banner says the merge stopped; it said "Pull stopped" although only Merge can produce conflicts.
- The Save before committing prompt is a centered dialog sized to its text, with Esc to cancel; it no longer covers most of the window as an unstyled panel.
- Leaving Focus mode keeps the cursor and selection where they are; it no longer moves the cursor to the top visible line or back to where it was on entry.
- Choosing Keep mine when a file changed on disk no longer asks again each time the window regains focus; it asks again only if the file changes once more.
- Source Control checks dirty files inside selected untracked folders before committing.
- Reduced large-folder refresh request size by sending note paths relative to the open folder.
- Avoided redundant workbench renders while unchanged open files are checked.
- Reduced repeated folder refresh, backlink, graph layout and AI index work; file reads run off the native main thread and PDFs transfer as raw bytes.
- The window footer no longer repeats the word count and cursor position while the status bar is shown. Turning the status bar off restores them in the footer.
- Saved view "Update selected" saves the current filter under the selected view's own name, even when the View name field is empty. The "Enter a view name." message now appears beside the save buttons instead of below the list.
- The command palette input no longer capitalizes the first letter of the query (typing `alpha` showed `Alpha`), and no longer applies autocorrect.
- The Markdown preview no longer shows a note's YAML frontmatter as text; the properties card above the editor shows it instead.
- Opening Settings ▸ AI or Local CLI no longer asks for the macOS login password again each time you come back. Each saved key is read from the keychain once per app run.
- App shortcuts with Option, such as Replace in Folder (⌥⌘F) and AI: New chat (⌥⌘J), now work on macOS, and the Shortcuts page records them as the key pressed instead of the Option character.
- Replace in Folder's result lists files relative to the folder, and Undo replace reports "Restored N files" (and any files it could not restore) instead of "Replaced 0 matches in 0 files".
- PDF Comment closes the selection bar and opens the comment box below the selected text, instead of leaving the bar on screen and covering the text.
- The Annotations panel's color filters show their colors instead of empty boxes.
- A PDF highlight that crosses a page break covers only the selected lines instead of both whole pages.
- The Annotations panel's row menu opens as a small popover instead of squeezing the quote into a narrow column.
- The status bar shows a PDF's full page count ("Page 1 of 3") while its pages are still loading, instead of the number loaded so far.
- ⌘-click on a link in the Links panel's "In this note" list opens its target, the same as ⌘-click in the editor; a plain click still shows the link in the note.
- Renaming a PDF in the Explorer files its annotations under the new name; they were stored under the name with a trailing slash, so the renamed PDF could not find them by path.
- Text on rotated PDF pages can be selected where it appears, so highlights land on the text instead of an invisible unrotated copy of the page.
- The window title bar shows the active workspace name ("Blog — BugText"); the app lacked permission to set it, so it always read "BugText".
- Scrolling a Markdown note in Read mode no longer stops a workspace from saving: the reading position was stored as a fractional line, which the workspace file refused, so tabs, layout and positions stopped updating until the note left Read mode.
- "Save as workspace" on a recent folder no longer changes the folder of the window's current workspace: the folder now opens only after Save, so Cancel leaves the window and its workspace as they were.
- The Switch Workspace sheet closes with Escape after Pin, Delete or Undo was clicked, a second ⌃⌘O focuses the open sheet instead of stacking another, and the Delete message names the workspace.
- Export presets with a title from the first heading no longer number sections "0.1, 0.2": once the `#` title moves to the title block, `##` sections become the top level.
- AI edits (Proofread, Rewrite and Edit actions) no longer insert the model's leading blank lines or join words at the end of a selection: the reply keeps the original text's surrounding whitespace.
- Saved AI action replies now show the model and time under the reply, like Chat, so an action's engine override is visible.
- AI replies no longer start with a blank gap when the model opens with empty lines.
- Chat replies no longer say "Searched N notes" when Folder search is off.
- Settings ▸ AI ▸ Actions: action rows keep their name, summary and buttons aligned; the summary shows the connection name instead of an internal id; and the Delete toast names the action.
- Deleting a conversation shows its title in the Undo toast.
- Deleting an export preset in Settings ▸ Export now shows the "Deleted … · Undo" toast; it previously vanished as soon as the page refreshed after the save.
- The new AI settings pages load on demand to keep the startup bundle below the existing chunk-warning limit.
- Action reorder moves a row down by one correctly, and saving ai-actions.json from a document tab applies the actions immediately.
- Built-in action engine hints point to Use for, and selection labels use the correct singular or plural line count.
- Broken conversation files no longer hide other chats, and failed history migration leaves Chat usable and the old history available for retry.
- New chat does nothing while Chat is disabled.
- Clicking a link in the preview did nothing.
- Heading anchors now preserve underscores.
- Link updates skip a closed note if its Recovery snapshot cannot be saved.
- Note-link suggestions and the Insert Link to Note filter match a note's path inside the open folder, so the folder's own name no longer matches every note; broken links show in the error color.
- Folder search no longer freezes the window or reports an invalid regular expression as no results.
- AI folder context no longer uses a previous folder or stays unavailable after a failed index build.
- PDF documents are released after folder search.
- Folder search no longer lists images and other media as skipped files, says "No results"
  when nothing matches, and shows the full PDF progress in a narrow sidebar.
- Saves stay bound to the document and revision that started them, so edits made during a save remain unsaved and recoverable. Switching panes or saving through MCP no longer replaces another tab’s state. Restoring onto an open tab marks it unsaved, and the recovery strip no longer covers sidebar headers.
- Editing a restored document no longer leaves a second, older draft behind, and the preview
  refreshes after Save As changes the document type.
- The Undo button in a toast is clickable, and opening Recover Unsaved Documents while
  the review is already open no longer stacks a second sheet.

## [0.4.0] - 2026-10-28

### Added

- Hover or focus a note link in the preview or Links tab to see a plain-text preview; Settings ▸ Editing can turn it off.
- Focus mode (⌃⌘Z or Esc to exit) centers Markdown and text editing, with configurable column width and optional typewriter scrolling.
- Empty Explorer and search states offer relevant actions, and a dismissible first-run hint helps new users start a note or open a folder.
- Checklists: `- [ ]` items show as checkboxes in the preview. Clicking one (or Space
  on a focused box) ticks the item in the source as one undo step, without moving the
  cursor. Edit ▸ Toggle Task (⌘⇧X) turns the selected lines into tasks or flips them.
  Exported documents show ☐ / ☑.
- Tables: Tab / Shift-Tab move between cells, Enter moves down (adding a row at the
  end), Shift-Enter adds a line break in a cell, and ⌘Enter inserts a row below. Pipes
  line up as you edit, including wide CJK and emoji text. Insert, delete, align, format
  and delete-table commands live in Edit ▸ Table, the editor's right-click menu and
  the format bar's table button. Right-clicking outside the selection now moves the
  caret to the click first, so the menu acts on the cell you clicked.
- Pasting cells from Numbers, Excel or Google Sheets inserts a Markdown table (⌘Z
  undoes it). Edit ▸ Paste as Plain Text (⌥⇧⌘V) keeps the original text.
- Settings ▸ Editing ▸ Tables: format tables while editing, paste spreadsheet cells as
  a table.
- Outline navigation for Markdown notes, preview place preservation, and optional Sync Scroll.

- Paste and drop images into Markdown notes. ⌘V with an image on the clipboard saves it
  as a PNG in an `assets` folder beside the note and inserts `![](assets/…)` with the
  cursor ready for alt text. Dropping PNG, JPEG, GIF, WebP or SVG files on a Markdown
  editor copies them there and inserts a link per image at the drop point (hold ⌥, or
  change the setting, to open them instead). Untitled notes are saved first. Files are
  checked by content and size (25 MB) and never written outside the note's folder.
- The Markdown preview, PDF/DOCX export and PNG/SVG image export now show images linked
  relative to the note; a missing one shows "Image not found · path" in the preview.
- Save As to another folder offers to copy the note's linked images along.
- Settings ▸ Editing ▸ Images: image folder, pasted image name and drop behavior.

### Fixed

- Reject traversal paths before applying reviewed note-link edits.
- Close link previews when the rendered document changes.
- A pending preview refresh no longer replaces the newly selected tab's preview.
- Outline no longer drops a heading that has an HTML comment on the same line.
- Heading search ignores fenced code, front matter, comments and indented code, and recognizes setext headings.
- An edit made just as BugText regained focus could be replaced by the file on disk
  (BUG-037).
- PNG and SVG export of a Markdown note works again: notes with images failed with
  "Could not rasterize preview", and notes with diagrams came out blank (BUG-038).

### Changed

- The app now runs under a strict Content-Security-Policy: pages can load scripts only
  from BugText itself and images only from the app, `data:`/`blob:` and HTTPS, so script
  injected through a document would still be blocked even if it got past the preview
  sanitizer. HTML file previews are served from BugText's own `preview://` address, so
  their own scripts and buttons keep working inside the sandboxed preview.

## [0.3.5] - 2026-10-27

### Added

- Show Hidden Files: Settings ▸ General and the Explorer's ⋯ menu hide or show names
  starting with a dot, along with everything inside dot folders. It stays on by default,
  so nothing changes until you turn it off. The files themselves, search and the MCP
  bridge are unaffected, and the choice syncs across windows.

### Changed

- Settings ▸ General has one Typography section: App, File Explorer, Editor and
  Sub Editor each get a size and a font. A font picker offers System, curated
  families and Custom… with a live preview; a custom name applies on Enter or when
  leaving the field, Escape restores the saved font, and names that are empty, too
  long or contain CSS characters are refused. A note explains that PDF pages follow
  zoom while App Font Size changes PDF toolbars and panels. Settings ▸ Editing now
  covers wrapping and links to General ▸ Typography instead of repeating font rows.
- The activity-bar Export button works for PDFs: it offers Save a Copy…, and
  File ▸ Export ▸ PDF… on a PDF saves a copy.
- PDFs open in Read mode with one toolbar row: Pages, Find, Edit PDF, a Save menu
  (Save Changes, Save a Copy…) and More (OCR, Review OCR Text, OCR language, Check
  Text Edits, Editing Support). Edit PDF adds a second row with icon tools (Select,
  Add Text, Replace Text, Cover, Image), Undo/Redo, an Actions menu (Replace Selected
  Text, Try Direct Rewrite, Reflow, Snap), Delete and Review with a pending count.
  Leaving Edit keeps every pending edit and the undo history.
- Each toolbar row fits the pane width on its own: labels collapse to icons first,
  then Find and Delete move into menus. Rows no longer wrap.
- The PDF toolbar shows the page in view with Previous/Next and an editable page
  number: Enter jumps to that page, a number outside the document is refused
  without moving, and Escape puts the current page back. The status bar shows
  "Page 3 of 12".
- PDF zoom lives in the PDF toolbar: − / + and a menu with Automatic, Fit Width,
  Fit Page and Actual Size. PDFs open in Automatic, which fits the widest page to
  the pane but never enlarges past 100%. Fit modes follow pane resizes, explicit
  zoom switches to a percentage, ⌘0 returns to Automatic, and zooming keeps the
  same spot of the page in view. The generic zoom buttons are hidden for PDFs.
- While editing, V, T, R, C and I pick a tool. Toolbar presses keep the PDF text
  selection, and Escape closes an open toolbar menu before any panel.
- PDF side panels share one right-hand inspector: Properties, Replace Text, Review,
  Check Text, OCR Review and Editing Support. Opening one replaces the last, and the
  Pages rail can stay open beside it. The inspector docks beside the pages (which
  refit, keeping the page in view) and becomes an overlay drawer when the pane is
  too narrow. Escape closes the menu, then the inspector, then Pages, one per press,
  returning focus to the control that opened it.
- Text and cover styling moved from the extra toolbar row into Properties, shown
  when an edit is selected, with its text, Reflow and Delete. Covers state that the
  hidden text stays in the file and is not redacted.
- Replace Text starts from selected words. Without a selection it asks for one
  instead of creating an empty replacement; with one, the inspector shows the
  original text, the replacement and the method: visual replacement, or a direct
  replacement offered only on pages simple enough to try it. The Actions menu's
  separate Try Direct Rewrite item is gone.
- Recognize Text opens its own inspector page: choose bundled languages (English,
  Vietnamese) instead of typing codes, see the page it will read, and follow its
  running, done, no-text and failure states. OCR still runs offline, one page at a
  time; results that arrive after the PDF closes are dropped.
- When a direct replacement can't be written into the PDF's own text, saving now
  says so: it was saved as a visual replacement instead.
- Choosing the open PDF as the Save a Copy destination now runs Save Changes, with
  its backup and changed-on-disk checks, instead of refusing.
- ⌘E (Reading View) toggles Edit PDF when a PDF is open.

### Fixed

- Markdown preview and export no longer run scripts or event handlers embedded in a document; raw HTML such as <details> and <kbd> still renders. Mermaid diagrams render in strict mode. (BUG-033)
- Saving writes to a temporary file and swaps it in, so a failed or interrupted save leaves the original intact; saving through a symlink keeps the link and the file keeps its permissions. (BUG-034)
- Clearing or shortening a search while a slow search is running no longer shows the old results. (BUG-035)
- PDF export works for documents with Mermaid diagrams: diagrams are embedded as valid SVG with plain text labels, and Typst can find the images Pandoc extracts. (BUG-036)

- A narrow PDF toolbar no longer shows its status squeezed to a few letters ("S…");
  the text hides until there is room for it.
- Typing while a PDF was shown could save a stray text draft for it, which brought
  back a "1 unsaved document(s)" banner whose Restore did nothing. PDF tabs no longer
  create text drafts, and leftover ones are removed at startup.
- PDF panel text (Review, Check Text, Review OCR Text, Editing Support, Pages and
  the Find count) now follows App Font Size; it stayed at a fixed small size before.
- After clicking a PDF edit, Delete, ⌘Z and tool keys now reach the PDF view.
- Pressing Save or Save a Copy again while its dialog is open no longer starts a
  second save.
- The Replace Text tool no longer blocks selecting text on the page.

- Undo and redo hide text and cover style controls left from the cleared selection.
- PDFs wider than the pane no longer open cut off at the right edge.

## [0.3.4] - 2026-10-27

### Changed

- General now has explicit Editor and Sub Editor Font Size controls, separate from
  App Font Size and File Explorer Font Size. Reading view honors document size
  without a hidden minimum.
- Themes now offers the shared catalog of 10 dark and 10 light palettes, independent
  saved selections, full-width appearance controls, scrollable searchable lists,
  selection counts and a live sidebar preview matching the reference settings.

- Activity bar uses the shared gear, AI spark and export-tray glyphs.
- General exposes interface font size/family and independent file explorer text
  controls, with taller explorer rows for larger text.
- Theme follows the shared settings pattern: System/Dark/Light appearance,
  remembered dark palette, searchable theme lists, and Default/Match Panel/Tinted
  sidebar appearance. Existing theme and explorer preferences are preserved.

- PDF Save As is now Save a Copy and works on unchanged PDFs too (it copies the
  opened bytes). The open file keeps its pending edits, and a copy onto the open
  PDF itself is refused; Save writes the original with a backup.
- The PDF thumbnail button is named Pages.

### Fixed

- PDFs and plain-text files no longer show the Editor / Editor + Preview mode
  buttons or Line numbers: explicit button display styles overrode `hidden`.
- App Font Size now scales the per-window status bar; its rule targeted a class
  the status bar does not use.
- General's File Explorer Font Size Reset gave 15 px while the default (and
  Editing's Reset) is 13 px. Every font-size Reset now reads the settings defaults.
- Choosing a theme no longer jumps its list back to the top or drops keyboard
  focus, and the theme search survives settings refreshes.
- Every settings change rebuilt the open Settings page and dropped keyboard focus;
  the focused control is now restored after each refresh.
- The status bar's quick theme picker clipped its text at larger App Font Sizes.
- Escape closes the open PDF panel (Review, Proof, OCR review, editing support,
  then Pages) and returns focus to its button.


## [0.3.3] - 2026-10-24

### Changed

- New app icon: the bT Lettermark (a lime "b" with antennae and a white "T" on
  black). The previous Page Bug icon stays in Settings ▸ General's icon picker.

## [0.3.2] - 2026-10-24

### Fixed

- A PDF that reloads after another app changes it stays at the same scroll
  position instead of jumping back to page 1.

### Added

- A build number, starting at 249, appears beside the version in Settings ▸
  General and in About BugText.

## [0.3.1] - 2026-10-24

### Fixed

- Saving PDF edits checks the file on disk first. If it changed after BugText
  opened it, BugText asks before replacing it, and the history snapshot now holds
  the newer file rather than the copy BugText opened.
- Unsaved PDF edits remember which version of the file they were made on. When the
  file has changed since, BugText asks whether to apply or discard them instead of
  drawing them over different content.
- History ▸ Restore on a PDF now redraws the pages straight away instead of showing
  the old pages until the tab is reopened.
- Dragging the PDF color or opacity control, or typing in a Proofread or OCR text
  box, now makes one undo step instead of one per change. Proofread text boxes keep
  focus while you type.
- Esc while editing PDF text in place now cancels the change instead of keeping it.
- OCR Page reads the page that fills most of the view, not whichever page's top edge
  is nearest the toolbar.
- Text and covers have separate color and opacity controls, so restyling a
  replacement's text no longer repaints its cover.
- Limits ▸ Cover places its patch correctly on rotated and cropped pages.
- Direct text edits only rewrite text on the page you edited, and fall back to an
  overlay when the page's subset font may not contain the new letters.
- PDF edit drafts with inserted images take about a third of the space, and BugText
  says so when a draft can't be kept instead of dropping it silently.
- OCR Page falls back to the nearest page when no page is in view.
- The app compiles for Windows again: the MCP server, which needs Unix sockets, is
  reported as unavailable there instead of breaking the build.
- With nothing selected, the PDF style controls show the color and opacity the next
  new edit will use, instead of the last selected edit's.

### Added

- An open PDF notices when another app changes it. A view without edits reloads on
  its own; with unsaved edits, a bar offers Reload (which asks whether to keep the
  edits) or Keep Editing.
- Direct text edits now rewrite text stored in hex strings and two-byte (CID) fonts,
  such as fonts embedded by most PDF tools, using the font's own character map.
  When the font lacks a letter of the new text, the edit is drawn over the page as
  before.

### Changed

- Update checks read the feed at kael.io.vn/projects/bugtext/latest.json. When a
  newer version is listed, BugText offers to open its download page in the
  browser instead of installing in place, so releases no longer need an updater
  signing key.
- The PDF toolbar wraps instead of scrolling sideways, and its style controls moved
  to a second row that appears only while they apply: text style for text edits and
  the Text/Replace tools, cover color and opacity for covers.
- Long PDFs open faster and use far less memory: pages are drawn only near the
  view and freed when you scroll away, so Retina sharpness no longer drops on long
  documents. Thumbnails and the Review panel render their own small previews.
- Unsaved PDF edits are kept in files under the app's config folder
  (`pdf-drafts/`) instead of browser storage, so large drafts (images) no longer hit
  a storage limit. Drafts from earlier versions move over the first time they open.

## [0.3.0] - 2026-10-24

### Changed

- AI settings now has Use for, Local CLI and API providers pages, with an engine,
  model, effort and enabled flag for each feature. Coding agents are sandboxed to
  the open folder; Pi and runs without a folder stay answer-only.

- The AI panel is Chat only, with automatic note context, per-feature engines, and
  a changed-files summary after folder-confined coding-agent runs.

- AI connections now validate server addresses, discover models without generating text,
  cache model lists locally, and use native provider formats for custom Anthropic endpoints.
  Keyed requests reject redirects and never include server response bodies in errors.

- Renamed the app from mdFlow to BugText. The bundle identifier is now
  `com.kael.bugtext`, so this is a clean break: settings, recent files, UI state and
  keychain API keys from mdFlow are not carried over. The GitHub repository and the
  updater feed moved to `kael-wanderer/BugText`.
- New app icon ("Page Bug": a document page with a ladybug on blue). Source SVG at
  `docs/design/bugtext-icon.svg`; all icons in `src-tauri/icons/` regenerated from it
  with `tauri icon`. Other concepts kept in `docs/design/logo-concepts/`.
- Settings is now a full-window screen (`⌘,`) with General, Editing, Theme, Shortcuts
  and AI pages and a search box, replacing the settings popover. Your editor state
  (tabs, unsaved text, split) is untouched while it is open.

### Added

- MCP server for Claude Code and Codex: terminal clients can list, search, read,
  update and create notes through the running app. Paths are confined to open
  folders, edits snapshot before saving, and Settings ▸ AI ▸ MCP server controls
  the socket and client registration.
- App icon picker in Settings ▸ General: choose among icon designs and the Dock icon
  changes immediately. `npm run icons:app` regenerates the icon assets.
- BugText ▸ Settings… menu item (`⌘,`).
- Soft wrap and workspace context controls in Settings (Editing and AI pages).

### Removed

- Agent Console, Runs tab, embedded/external terminal launchers, xterm and the
  native PTY dependency. Interactive coding agents can run in a separate terminal.

- Excalidraw boards and jsMind mindmaps. `.excalidraw` and `.mind` files now open as plain text.
- Dead code: the unused `saveFile` helper in `src/files.ts` (the save path goes
  through `pickSavePath` + `writeFile`) and the unused `toCanvas` export in
  `src/capture.ts`.

### Fixed

- A pane no longer shows a PDF over its active tab after relaunch. A PDF tab restored
  in the background, or one switched away from while still loading, used to finish
  loading and draw over the document that had taken its place. A PDF tab with
  unsaved edits now shows its unsaved dot as soon as it is restored, so closing it
  asks first even if it was never opened.

- PDF pages are sharp on Retina displays; they used to be drawn at 1x and scaled up.
  Very long PDFs step back toward 1x to cap canvas memory at about 1 GB.

- Switching away from a PDF tab now frees the loaded document, and a PDF that is
  still drawing stops when another document takes its pane. Every PDF visited used
  to stay in memory until the window closed.

- Saving PDF edits with Vietnamese or other non-Western text no longer fails with
  "WinAnsi cannot encode". Such text is drawn with the matching macOS system font
  (Arial, Times New Roman or Courier New, falling back to Arial Unicode), and a
  character no installed font has is named in the error.

- PDF edits on rotated or cropped pages are saved where they were placed and read
  upright; they used to land offset or turned with the page.

- The MCP bridge now reports when the server switch is off after a refused socket connection.
- MCP now resolves live editor reads and edits through the pane that owns the tab.
- MCP now matches open tabs through the path reported by their owning window, including symlinked roots.
- MCP now checks hidden paths relative to the open folder, allowing folders inside hidden ancestors.
- MCP Undo now restores the first pre-edit text after merged edits and follows the latest edit state.
- The MCP bridge now reuses its socket connection across requests and reconnects after transport failures.
- MCP activity now reflects actual snapshots, search returns retrieval scores, and selection works without a focused window.
- Accepted MCP socket connections now use blocking reads and writes on macOS.
- MCP bridge now reports the app as not running when its socket closes before replying.
- Malformed or unsupported AI settings files remain untouched at startup, and saves stay blocked until key migration succeeds.
- The engine letter badge now sits beside the select text, keeping engine names readable in Use for.
- AI settings saves now wait for successful keychain migration, v1 backups omit plaintext keys, key ids are normalized in the keychain, and unsupported explicit settings versions preserve the last good state.
- Version 1 AI migration leaves engine uses empty when no engine exists so runtime CLI fallback can work.
- CLI chat now inlines readable attachments outside the run folder and explains when an attachment cannot be opened inside the sandbox.
- AI commands now run asynchronously, cancellation schedules its forced kill off-thread, Node.js sandbox roots are limited to JavaScript shims, and exited process groups are cleaned up before output readers join.
- Local CLI settings now describe Pi as answer-only and clear the saved CLI key when a proxy address changes.
- AI Use for controls now share a fitted grid with room for engine badges and gaps.

- Startup persists completed v1-to-v2 AI settings migration after all legacy API
  keys transfer successfully. Malformed files and failed key transfers keep the
  original file intact for a later retry, with the v1 backup preserved.

- Custom Anthropic endpoints use native Messages format. IPv6 loopback server
  addresses survive settings reloads. Native agent argument construction keeps
  quoted paths and prompts intact.

- Changed-file checks after cancelling a coding-agent run wait for the process group
  to stop, so late writes are included before open tabs reload or show a conflict.

- API connection key badges now read the OS keychain. Changing a server address
  clears its saved key and model cache before the updated connection is saved.

- Coding CLI runs use a folder sandbox with private temporary files, restricted
  environment variables, and the system reads required for CLI sign-in and startup.

- Changing a setting in one window no longer gets undone when another window saves; all
  windows pick up the change.
- Workspace context settings stay in sync across windows. Chat now includes note
  context automatically.
- Open files now reload from disk when another process changes them: the 3-second
  auto-refresh and the window-focus refresh compare the file's text instead of a
  cached mtime/size, so a stale or failed stat can no longer leave a tab showing
  old content until it is closed and reopened.
- The explorer's Refresh button now refreshes the whole workspace — expanded
  folders, the file index, and the contents of open, unmodified files — instead of
  only re-listing the root folder.

## [0.2.9] - 2026-07-20

### Added

- SQL files (`.sql`): syntax highlighting in the editor and a read-only Reading
  View (⌘E) / split preview that renders the same highlighted SQL.
- Explorer: drag a file or folder onto another folder (or the tree root) to
  move it there. Moving a folder into itself or a descendant is rejected, and
  dropping onto its current folder is a no-op.

### Fixed

- Explorer: symbolic links that point to a directory now appear as an
  expandable folder instead of an unusable file (directory type is resolved by
  following the link). Broken links are still listed.

## [0.2.8] - 2026-07-18

### Changed

- **Renamed to mdFlow** — the application reverts to the name mdFlow (bundle
  identifier `com.kael.mdflow`, repository
  `https://github.com/kael-wanderer/mdFlow`). Local storage keys, backup folders,
  and settings paths use the `mdflow` prefix again.

- **Interactive HTML preview** — the HTML preview iframe now runs the document's
  own JavaScript (buttons and other in-page interactions work). It uses an
  opaque-origin `sandbox="allow-scripts"`, so scripts stay isolated and cannot
  reach the app or Tauri APIs. Because the frame is now cross-origin, zoom-fit
  falls back to pane-size measurement instead of reading the document.
- **HTML preview relative resources** — opened HTML files now load their
  relative scripts, stylesheets, and images (e.g. `<script src="data.js">`)
  through a new native `preview://` protocol. A `<base>` tag pointing at the
  file's folder is injected into the preview, and the protocol only serves
  files under folders of HTML documents the user actually opened.
- **HTML preview charset + cross-folder pages** — `preview://` now serves text
  responses with `charset=utf-8` (fixes mojibake like `â€"` in embedded pages)
  and allows HTML page navigations outside the opened file's folder (e.g. a
  status board embedding `../../project/docs/diagram.html`), registering each
  served page's folder for its own subresources. Non-HTML files stay scoped.
- **HTML file association** — the macOS bundle now declares `.html`/`.htm`
  (Viewer, alternate rank), so Finder's Open With lists mdFlow for HTML files.
- **Offline OCR** — the tesseract.js worker, core wasm, and English/Vietnamese
  language data are now vendored into the app (`npm run vendor:tesseract`,
  assets in `public/vendor/tesseract/`), so PDF OCR no longer downloads from a
  CDN at runtime and works without a network connection. To add a language:
  `npm i -D @tesseract.js-data/<lang>`, add it to `LANGUAGES` in
  `scripts/build-tesseract-vendor.mjs`, rerun the vendor script (guideline also
  in `CLAUDE.md` and the script header).

### Fixed

- **Explorer stale on folder switch** — opening a different folder (or refreshing)
  updated the header but the file tree kept painting the previous folder's
  children. The DOM was correct; WKWebView was holding a stale compositor tile for
  the scrollable tree. The previous layout-only flush (reading `offsetHeight`)
  could not invalidate a compositor tile; the tree is now briefly promoted to its
  own layer and dropped the next frame to force a fresh paint.
- **PDF editing at zoom** — placing, dragging, and resizing PDF edits (and
  selection-based Edit Text / Direct rects) now use the on-screen page scale, so
  they land where clicked at any preview zoom. Previously all pointer math assumed
  100% zoom and edits were offset by the zoom factor.
- **PDF Replace tool** — no longer relies on `window.prompt` (not implemented in
  Tauri's WKWebView, so the tool silently did nothing). Clicking with Replace now
  creates the cover + replacement and opens inline editing directly.
- **PDF save feedback** — save errors (and "Edited PDF saved") are no longer
  immediately overwritten by the routine "Unsaved PDF edits" status, so a failed
  save is visible instead of appearing to do nothing.
- **Excalidraw pan/zoom lag** — board changes are now debounced before
  serialization. Excalidraw fires a change on every pointer frame while panning,
  and serializing the whole scene each frame stalled large boards. Debounced
  writes also target the board's own tab, so a trailing write can't land in
  another tab.

## [0.2.7] — 2026-07-02

### Added

- **PDF editing** — PDFs are no longer read-only. An edit toolbar above the page
  offers Select / Text / Cover / Replace tools: add text boxes (font size and color),
  add cover boxes (color and opacity), and Delete annotations. Selected PDF text can
  be replaced visually (Edit Text) or rewritten in the document itself (Direct) via
  pdf-lib.
- **Per-page OCR** — scanned pages can be recognized in place with tesseract.js, with
  a configurable language (for example `eng` or `eng+vie`). A status line reports each
  document's edit capability (text vs. scanned vs. mixed).
- **Safe saves** — the original file is copied to a hidden `.mdflow-pdf-backups/`
  folder (new `backup_file` command) before Save / Save As. PDF edits are drafted to
  local storage per file and cleared when the tab is saved or closed, and the tab's
  dirty indicator tracks unsaved PDF edits.

### Fixed

- **Open Folder in multiple windows** — menu and Finder-open events are now scoped to
  the window they target, so opening a folder (or a file) in one window no longer
  triggers a duplicate dialog/open in every other open window.
- **Explorer refresh on folder switch** — opening a different folder now updates the
  file tree immediately. Previously the tree kept showing the previous folder's files
  (a stale WebView paint) until the window was minimized/restored or the tree
  collapsed/expanded.
- Editor text selection no longer highlights matching words elsewhere in the
  document, avoiding confusion where the caret appears on one line while green
  selection-like highlights appear on other occurrences.

### Changed

- The background workspace auto-refresh interval is now 3 seconds (was 5) so
  externally changed files appear a little sooner.

## [0.2.6] — 2026-06-24

### Added

- **Preview zoom** — the Markdown, HTML, and PDF previews share zoom in / out / reset
  controls, from the preview toolbar or `⌘+` / `⌘−` / `⌘0`. Each document opens at
  100%, and scrollbars appear when it is zoomed past the pane.
- **Workspace context retrieval** — a "Use workspace context" toggle in the AI panel
  (default on) retrieves the most relevant chunks from the open folder into chat
  context using a local lexical (BM25) ranker — no model, network, or API key. The
  index is built in memory and refreshed as files change; retrieved chunks are added
  as untrusted `<context>` blocks subject to the context budget, and the sources are
  listed in the panel.
- **Native Anthropic provider** — HTTP model providers can target Anthropic's
  Messages API directly (`api: "anthropic"`): `/v1/messages` with `x-api-key` and
  `anthropic-version` headers, a top-level system prompt, and native streaming. The
  bundled Anthropic preset now uses this path with a current model id.
- **AI context controls** — Agent ▸ Models now includes a configurable inline
  context character cap (120,000 by default, approximately 30,000 tokens).
  Oversized document/selection and text-attachment context is trimmed
  deterministically, preserving the document/selection first, and the AI panel
  reports the exact number of dropped characters before sending.
- **CLI permission profiles** — CLI agents can define named permission profiles that
  select which command template runs, generalizing the previous ask/bypass switch.
  Profiles can require confirmation on every run, and the legacy `bypassRun` is
  migrated to a built-in full-access profile. (mdFlow selects the command template;
  per-capability enforcement remains the CLI agent's own responsibility.)
- **In-session AI Runs view** — the AI panel lists CLI agent runs with status
  (running / done / failed / cancelled), a Cancel action for a running agent, and the
  post-run changed-files summary per run. The list is per-session (not persisted).

### Fixed

- Explorer folders and clean open files now refresh from disk every 5 seconds, so
  files moved or edited by other apps appear without restarting mdFlow.
- HTML previews now size the iframe canvas from measured document pixels, so wide
  standalone HTML files show real pane scrollbars and the wheel scrolls the preview.

### Security

- Untrusted AI context now seals closing-delimiter sequences inside document,
  attachment, and retrieved-context block bodies, so embedded `</document>` /
  `</attachment>` / `</context>` text can no longer break out of the untrusted
  boundary.

## [0.2.5] — 2026-06-23

### Added

- **AI inline quick actions** — Proofread, Rewrite, Summarize, and Generate
  outline, invokable from the command palette (`⌘K`) and the editor right-click
  menu. They act on the current selection, or the whole document when nothing is
  selected. Proofread and Rewrite return revised text through the source-bound
  diff review and replace in place; Summarize and Generate outline stream into
  the AI Chat panel with Copy / Insert.
- **Run safety** — applying an AI edit to a saved document now records a labeled
  snapshot first, so the change is one-click revertible from the Version History
  panel. After a CLI agent run in the open folder, a changed-files summary
  (added / modified / deleted, click-to-open) appears in the panel.
- **Quick actions model** setting (Agent ▸ Models) selects the provider used for
  quick actions, defaulting to the default provider.

## [0.2.4] — 2026-06-23

### Fixed

- Excalidraw boards no longer lag when panning or zooming. Viewport state
  (scroll position, zoom, and container size) is now excluded from the saved
  document, so navigating the canvas no longer rewrites the editor buffer on
  every frame.
- The PDF viewer renders again under the macOS webview. Added a `ReadableStream`
  async-iterator polyfill (WKWebView lacks it, which made PDF.js text extraction
  throw `undefined is not a function`) and made per-page text extraction
  non-fatal, so a page always displays even if its text layer fails.

## [0.2.3] — 2026-06-22

### Added

- Crash-recovery drafts for dirty saved and untitled documents, with a launch banner
  to restore or discard interrupted work without changing the explicit-save model.
- External file-change detection on focus, tab activation, and save, including clean
  reloads, dirty-buffer comparison, deleted-file recovery, and overwrite protection.
- Per-file local snapshots on changed saves, manual snapshots from the command
  palette, retention pruning, and a version-history panel with Compare and Restore.
- Provider connection testing, an updated Anthropic model preset, and safer
  untrusted document/attachment prompt boundaries.
- Edit-mode replies bound to their originating tab and selection, with stale/closed
  source rejection instead of applying to whichever document is currently active.
- Single-run approval bypass with confirmation on every run, plus process-group
  cancellation so CLI-agent child processes do not survive a cancelled reply.
- Mindmap multi-selection with shift/⌘-click and marquee selection, theme-aware
  highlights, Escape-to-clear, and safe bulk subtree deletion.
- Stage 7: PDF page-text search and page navigation; advanced folder-search toggles,
  highlighted snippets, and per-file counts.
- `⌘F` now searches directly inside Markdown Reading mode and text-based PDFs, with
  highlighted matches and next/previous navigation.
- HTTP-model vision attachments, cancellable streaming replies, and per-window chat
  history persistence.
- Live terminal theme updates and a restart action after terminal process exit.
- Terminal programs can now launch in Embedded mode, Apple Terminal, Ghostty, or
  cmux; Pi is included in the built-in interactive program list.
- Clarified terminal terminology: **Agent command** identifies what runs, while
  **Terminal app** identifies where it runs; the AI tab is now **Agent Console**.
- Increased the Agent Console resize ceiling from 560px to a responsive maximum of
  80% of the mdFlow window, while preserving minimum document space.
- Markdown table/task-list toolbar actions, command-palette heading navigation, Open
  Recent files/folders, and export dependency preflight guidance.

### Changed

- GitHub Actions now use Node 24-native majors (`checkout@v6`, `setup-node@v6`,
  `upload-artifact@v7`, and `download-artifact@v8`) so release runs no longer emit
  Node 20 action-runtime deprecation warnings.
- Help now includes a checked **Automatically Check for Updates** item synchronized
  with Gear → General → Updates.
- Markdown tables now size each column to its content and scroll horizontally when
  wider than the pane, instead of wrapping/squeezing columns and headers.

### Fixed

- Opening Gear → Agent → Models no longer prompts for the macOS login Keychain
  password. Saved-key presence is tracked locally, so the Keychain is only read
  when a key is actually used.
- Switching from a resized split to Editor-only now fills the pane instead of
  leaving a blank gap where the preview was.

## [0.2.2] — 2026-06-21

### Changed

- CI: release workflow actions received their preliminary v5 compatibility update.
  The action runtime warning is fully resolved by the Node 24-native majors listed
  under Unreleased.

## [0.2.1] — 2026-06-21

### Changed

- **Signed updater feed is live.** Releases now publish signed update artifacts and a
  valid `latest.json`, and the app ships with the updater endpoint and public key, so
  in-app **Check for Updates** can detect, download, and install new versions.

### Fixed

- Removed an upstream Excalidraw public Firebase key from the vendored board bundle
  (it was never a mdFlow credential; only third-party config dead to mdFlow).

## [0.2.0] — 2026-06-21

### Added

- **Customizable keyboard shortcuts** — a **Keys** tab (also **View → Keyboard
  Shortcuts**) lists every command by category with record / reset / Restore
  Defaults; rebindings apply to the native menu and app shortcuts and persist in
  `settings.json`.
- **Find in Folder** (`⌘⇧F` or the activity-bar Search button) — content search
  across text files and the text inside `.mind` / `.excalidraw` drawings, with
  results grouped by file; click to open at the line. Plus **in-editor find**
  (`⌘F`).
- **AI file attachments** — reference files in Chat via a 📎 picker, drag-drop onto
  the panel, or `@`-mention (fuzzy over the open folder). CLI agents receive file
  paths and run with the open folder as working directory; HTTP models get
  text-file contents inlined.
- **Terminal improvements** — a live terminal picker in the Terminal tab, a
  **Terminals** editor (add/edit/remove + default) with **Font / Size**, a default
  **Shell** (zsh) entry, and terminal colors drawn from the active theme.
- **Inline edit** for saved CLI agents in settings.
- **Enter sends** in AI Chat (Shift+Enter inserts a newline).
- **New Window** in the **File** menu.

- **Native multi-window support** — create independent mdFlow windows from
  **View → New Window** (`⌘⇧N`) or **New Window** in the macOS Dock context menu.
  Each native window has its own tabs, Explorer workspace, AI panel, and optional
  in-window Main/Sub split.
- **Native file drag and drop** — drop files onto a Main/Sub document pane to open
  them there, or onto Explorer to copy them. Folder targets expand after a short
  hover; file targets copy beside the file; an add badge shows the destination.
- **Type-aware document modes** in both Main and Sub panes: Markdown and HTML support
  Editor, Read, and Editor + Preview; PDF is Read-only; code/config formats are
  Editor-only.
- **Syntax highlighting** for TypeScript/JavaScript, JSON, YAML/YML, and expanded
  HTML token coloring.
- **File-language status** — file-type icons in tabs/status bars plus live cursor
  line and column.
- **Quick theme picker** in each window status bar.
- **Mindmap document controls** — Open, Save, Reset, zoom in/out/reset, and
  `⌘+` / `⌘−` / `⌘0` support.
- **AI panel** (right side, ✦ button) with two tabs:
  - **Chat** — provider and permission-mode (Ask / Bypass approvals) selectors,
    document and selection context, streamed replies, and Copy / Insert-at-cursor /
    Apply-as-diff actions.
  - **Terminal** — an embedded terminal (xterm.js + a Rust PTY) running a configured
    agent CLI interactively.
- **Configurable AI providers** via `ai.json`: `http` (OpenAI-compatible servers,
  local such as Ollama / LM Studio or hosted API endpoints) and `command` (headless
  agent CLIs — Claude Code, Codex, OpenCode, Pi — with optional `bypassRun`).
- **Command palette** (`⌘K`) for fuzzy file quick-open and running commands;
  a Search button in the activity bar.
- **Excalidraw boards** — open/edit `.excalidraw` files in a focused full-pane canvas.
- **Mindmap boards** — open/edit `.mind` files (jsMind) with an on-board toolbar to
  add / rename / delete nodes, and per-node formatting: shape (rect / rounded / pill /
  circle), fill & text color (swatches + custom), font size, and bold — all stored in
  the `.mind` file. Dedicated activity-bar buttons create untitled boards.
- **Native View menu** — Show/Hide Explorer (`⌘B`), Show/Hide Preview (`⌘P`),
  Reading View (`⌘E`), Show/Hide Line Numbers, Soft Wrap (Off / Window Width / Page
  Guide), zoom, and Font / Text Size / Explorer Text Size / Theme submenus.
- **Native Window menu** — Enter Full Screen (`⌃⌘F`), Move to Left/Right Half (tiles
  to the active monitor).
- **Set mdFlow as Default** (app menu) — register as the Markdown/text editor or PDF
  viewer via macOS LaunchServices; the bundle declares those document types so Finder
  opens route into the app.
- **Update modes** — Manual or Automatic (once-daily) update checks; both always
  confirm before installing.
- **In-app settings panel** from the gear: Theme, Font, Size, Session, and Agent, with
  Open `settings.json` / `ai.json` as advanced actions.
- **Themes**: System, Light, Dark, Catppuccin Mocha, Everforest Dark, Nord — including
  themeable editor syntax; per-zone (Explorer / Main / Sub) fonts and sizes; and a
  restore-last-session toggle.
- **Split windows**: a Main and optional Sub window, each with its own tabs and view mode.
- **Tab context menu**: pin/unpin, reveal, split right, split & move between windows,
  close variants (others / to the right / saved / all), and copy path variants.
- **Explorer context menu**: open preview / to the side, reveal, compare, add file to
  chat, copy path, rename, duplicate, delete-to-trash.
- **Compare**: select two files and view a synchronized side-by-side diff.
- **Rich preview**: mermaid diagrams, KaTeX math (`$…$`, `$$…$$`), and raw HTML.
- **PDF reader**: open `.pdf` files rendered with pdf.js.
- **Export**: PDF and DOCX via pandoc (PDF uses typst as the engine), HTML, and PNG /
  JPG of the rendered preview.
- **Editor zoom** in / out, persisted.
- New explorer activity-bar icon.

### Changed

- New mindmap nodes default to text-only; rectangular, rounded, pill, and circular
  blocks remain optional per-node styles.
- Mindmap drag feedback is now a borderless, light theme-aware gradient.
- Native menu events and Finder-open requests are routed only to the focused native
  window. Secondary windows start fresh and do not overwrite the primary
  restore-session snapshot.
- The gear button now opens the in-app settings panel instead of directly opening
  `settings.json`.
- Agent settings now use two tabs: **CLI Agents** and **Models**, combining local and
  hosted HTTP providers with per-provider key and removal actions.
- API keys are now stored in the macOS Keychain via the `keyring` crate. `agent.json`
  no longer holds secrets, and existing plaintext keys migrate automatically.
- The agent config file was renamed `ai.json` → `agent.json`; an existing `ai.json`
  is migrated automatically on first run.
- Editor gains selection, range-replace, and set-text APIs to support AI apply / insert.
- The command palette is now **`⌘K` only**; `⌘P` is the View ▸ Show/Hide Preview toggle.
- New app icon (the "roomy" mdFlow mark); new activity-bar icons for the AI panel,
  Excalidraw, and Mindmap.

### Fixed

- Mindmap parent-child connectors remain visible across themes, and central-node
  connectors now start at the node border instead of crossing the text.
- Mindmap nodes can be dragged to reorder siblings or reparent them.
- Markdown and HTML can once again show editor and preview simultaneously.
- Mindmap Save is available directly from the board toolbar.
- Agent `command` providers (e.g. `pi`, `opencode`) failed from the packaged app with
  "No such file or directory" — mdFlow now resolves the login-shell `PATH` so
  Homebrew/npm-installed CLIs are found.
- The Agent settings "Add local/API model" button could sit below the panel fold; the
  provider list now scrolls so the button stays visible.
- File ▸ Open Folder (and other menu actions) and Check for Updates no longer fire in
  every open window — menu events route to the focused window only.
- Check for Updates worked only in the primary window (secondary windows hit an ACL
  error); the updater capability now covers all windows.
- The Terminal tab failed with "command not found" — it now launches through the login
  shell so `PATH` (and aliases) resolve.
- "Close Others" on many tabs no longer freezes; tabs close in a single render.
- The preview no longer keeps a wide right margin; it fills the pane (Page Guide
  soft-wrap centers it into a readable column).

### Notes

- Export requires `pandoc` and `typst` on the system (`brew install pandoc typst`);
  they are located at runtime, not bundled.
- API keys are stored in the macOS Keychain, not in `agent.json`.

## [0.1.0] — 2026-06-19

### Added

- Initial lean core (M1): open/save `.md` / `.markdown` / `.txt`, CodeMirror 6 editor
  with markdown highlighting and soft-wrap, live markdown-it preview with syntax
  highlighting, split / editor-only / preview-only view modes, native menu bar, word
  count, and persisted view mode + zoom.
- File explorer with create / rename / duplicate / delete-to-trash, multi-document tabs,
  and session restore.
