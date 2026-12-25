# BugText — Bug Log

Bugs found during manual testing (see [`test-cases/`](test-cases/)). Add a row to the
table and a detail block below. Reference the failing test-case ID.

| ID | Date | Feature | Severity | Test case | Summary | Status |
|----|------|---------|----------|-----------|---------|--------|
| _example_ | 2026-06-20 | Export | Major | EXP-02 | DOCX export produced an empty file | open |
| BUG-001 | 2026-06-21 | AI settings / Keychain | Minor | — | Opening Gear ▸ Agent ▸ Models prompts for the Keychain password (once per HTTP provider with a saved key), and re-grants don't stick in dev builds | fixed |
| BUG-002 | 2026-06-21 | View modes | Minor | — | After resizing a split, switching to Editor-only leaves a blank gap where the preview was (editor keeps its split width); Preview-only is unaffected | fixed |
| BUG-003 | 2026-06-22 | AI / HTTP models | Minor | — | The bundled **Anthropic** preset (a preset, not the default — default is Ollama) ships a **retired** model `claude-3-5-haiku-latest`, so requests 404. Anthropic's OpenAI-compat endpoint (`/v1/chat/completions` + Bearer) is otherwise valid, so the integration isn't broken — just the stale model. Update presets to current IDs and add a "Test connection" action | fixed |
| BUG-004 | 2026-06-22 | AI / Apply edit | Major | — | "Apply (diff)" writes to whichever editor is active when clicked, with no binding to the file/selection the reply was generated from — switching tabs first applies the edit to the wrong document | fixed |
| BUG-005 | 2026-06-22 | AI / context | Minor | — | Attached files and the document/selection context are sent as `role:"system"` messages, elevating untrusted file content to system priority (prompt-injection seam) | fixed |
| BUG-006 | 2026-06-22 | AI / cancel | Minor | — | Cancelling a CLI agent sends `SIGTERM` to only the parent PID on macOS/Linux (`kill -TERM <pid>`), leaving child processes orphaned; Windows tree-kills via `taskkill /T` | fixed |
| BUG-007 | 2026-07-09 | PDF editor | Major | PDFE-00-05 | All PDF edit pointer math (place/drag/resize/selection rects) divided by the fixed `RENDER_SCALE` only, so at any preview zoom ≠ 100% edits landed offset by the zoom factor (verified 1.5× offset in a browser harness) | fixed |
| BUG-008 | 2026-07-09 | PDF editor | Major | PDFE-02-02 | Replace tool used `window.prompt`, which Tauri's WKWebView doesn't implement — the tool silently created nothing | fixed |
| BUG-009 | 2026-07-09 | PDF editor | Minor | PDFE-03-06 | Save/Save As error status was immediately overwritten by "Unsaved PDF edits" in `updateToolbarState`, so failed saves looked like the button did nothing | fixed |
| BUG-010 | 2026-07-09 | Excalidraw (since removed) | Major | — | Excalidraw fires `onChange` every pointer frame during pan/zoom; the board serialized the whole scene (pretty-printed JSON incl. base64 files) per frame to dedupe, stalling space+drag panning on large boards | fixed |
| BUG-011 | 2026-07-20 | Workspace sync | Major | — | An open file kept showing stale content after another process edited it (renumbered from the duplicate BUG-007) | fixed |
| BUG-012 | 2026-10-23 | PDF / session restore | Major | — | After relaunch a pane showed a background PDF over its active tab: `renderPdf` drew into the shared preview pane after its async load without checking the render token (5a91ca5) | fixed |
| BUG-013 | 2026-10-24 | PDF / tabs | Major | — | A restored background PDF tab with an edit draft showed no unsaved dot, so closing it dropped the draft unasked; regression from the BUG-012 fix before release (dd1ea15) | fixed |
| BUG-014 | 2026-10-24 | PDF editor / save | Major | — | Saving text outside WinAnsi (Vietnamese, arrows, CJK) failed the whole save with `WinAnsi cannot encode`; now uses macOS system fonts (616895b) | fixed |
| BUG-015 | 2026-10-24 | PDF editor / save | Major | — | Edits on rotated or cropped pages were written offset or turned: the writer ignored `/Rotate` and the crop box (616895b) | fixed |
| BUG-016 | 2026-10-24 | PDF reader | Minor | — | Pages were blurry on Retina: canvases ignored `devicePixelRatio` (11aaf92) | fixed |
| BUG-017 | 2026-10-24 | PDF reader | Major | — | Parsed pdf.js documents were never destroyed, so every visited PDF stayed in memory; superseded renders kept drawing (11aaf92) | fixed |
| BUG-018 | 2026-10-24 | PDF editor / save | Major | — | Save applies edits to the bytes read at first render, overwriting changes another app made since (backup keeps them) | fixed (0.3.1) |
| BUG-019 | 2026-10-24 | PDF editor / drafts | Major | — | Edit drafts are keyed by path only, so a PDF replaced on disk gets the old file's edits | fixed (0.3.1) |
| BUG-020 | 2026-10-24 | PDF / history | Major | — | Restoring a PDF snapshot may leave the old version on screen; a later Save would overwrite the restore (from code reading, reproduce first) | fixed (0.3.1) |
| BUG-021 | 2026-10-24 | PDF editor / undo | Minor | — | Color/opacity inputs and Proof/OCR review textareas push one undo step per change, evicting real edits (limit 80) | fixed (0.3.1) |
| BUG-022 | 2026-10-24 | PDF editor | Minor | — | Esc during inline text editing keeps the change instead of cancelling | fixed (0.3.1) |
| BUG-023 | 2026-10-24 | PDF / OCR | Minor | — | OCR Page picks the page whose top is nearest the toolbar, so it can OCR the wrong page | fixed (0.3.1) |
| BUG-024 | 2026-10-24 | PDF editor | Minor | — | Text color and cover color share one control (opacity too) | fixed (0.3.1) |
| BUG-025 | 2026-10-24 | PDF editor / Limits | Minor | — | Limits panel Cover is misplaced on rotated pages (object inspection ignores rotation) | fixed (0.3.1) |
| BUG-026 | 2026-10-24 | PDF editor / Direct | Major | — | Direct rewrite matches text across the whole file, not the selected page, and subset fonts may lack replacement glyphs | fixed (0.3.1) |
| BUG-027 | 2026-10-24 | PDF editor / drafts | Minor | — | Inserted images are stored in the localStorage draft as JSON number arrays; past ~5 MB the draft silently stops saving | fixed (0.3.1) |
| BUG-028 | 2026-10-24 | PDF editor / Proofread | Minor | — | Typing in a Proofread suggestion box lost focus after each character: every keystroke rebuilt the proof panel | fixed (0.3.1) |
| BUG-029 | 2026-10-24 | PDF / reload | Minor | — | A clean PDF that reloads after another app changes it jumps back to page 1 | fixed (0.3.2) |
| BUG-030 | 2026-10-27 | PDF / panels | Cosmetic | — | PDF panel text (Review, Check Text, OCR review, Editing Support, Pages, Find count) ignored App Font Size | fixed (0.3.5) |
| BUG-031 | 2026-10-27 | PDF / toolbar | Cosmetic | — | Cramped PDF toolbar showed its status as a sliver ("S…") | fixed (0.3.5) |
| BUG-032 | 2026-10-27 | Recovery / PDF | Minor | — | Typing on a PDF tab saved a text draft; startup banner offered a Restore that did nothing | fixed (0.3.5) |
| BUG-033 | 2026-10-27 | Preview / security | Major | — | Markdown preview ran scripts and event handlers embedded in a document | fixed (0.3.5) |
| BUG-034 | 2026-10-27 | Save | Major | — | Saves truncated the file before writing, so an interrupted save could destroy it | fixed (0.3.5) |
| BUG-035 | 2026-10-27 | Folder search | Minor | — | Clearing search during a slow search could still show the old results | fixed (0.3.5) |
| BUG-036 | 2026-10-27 | Export / PDF | Major | — | PDF export fails on Mermaid diagrams: Typst cannot find the SVG Pandoc wrote (doubled temp path) | fixed (0.3.5) |
| BUG-037 | 2026-10-27 | Editor / external changes | Major | — | An edit made just as BugText regains focus could be replaced by the file on disk | fixed (unreleased) |
| BUG-038 | 2026-10-27 | Export / PNG, SVG | Major | — | Image export of a Markdown note failed with images, or came out blank | fixed (unreleased) |
| BUG-039 | 2026-11-01 | Editor / Spell check | Minor | — | Spell check underlined whole lines of correctly spelled text | fixed (unreleased) |
| BUG-040 | 2026-11-14 | Preview / Mermaid | Minor | — | A diagram with a syntax error left Mermaid's error graphic below the window and pushed the layout | fixed (unreleased) |
| BUG-041 | 2026-11-14 | Tabs | Minor | REV runs (28-review-queue) | With more tabs than fit, the tab strip showed the first tabs while a later note was open; the active tab was scrolled out of view | fixed (unreleased) |
| BUG-042 | 2026-11-14 | Windows | Major | REV-16 (28-review-queue) | A second window did not close from its close button | fixed (unreleased) |
| BUG-043 | 2026-11-14 | Windows | Minor | REV-16 (28-review-queue) | New windows open on the primary display, not on the display of the window they came from | fixed (unreleased) |
| BUG-044 | 2026-11-14 | Review queue | Minor | REV-08 (28-review-queue) | Hovering a queue row shows its buttons inside the row, which makes it taller and moves the rows below | fixed (unreleased) |
| BUG-045 | 2026-11-14 | AI panel / run card | Minor | REV-03 (28-review-queue) | The "+ new-file" line in a run's changed-files card is dark green on the dark panel and hard to read | fixed (unreleased) |
| BUG-046 | 2026-11-16 | Updates | Major | Code review (Bugler update parity) | A new build of the running version was never offered: the app compared the feed's `0.4.0-build.254` with a bare `0.4.0` | fixed (unreleased) |
| BUG-047 | 2026-11-23 | Import | Major | Manual run (IMP) | Cancel could not stop a running import: Cancel was disabled while busy, and Esc closed the sheet but the import went on, reopened the sheet and created the note; a hanging Pandoc left "Converting…" forever | fixed (unreleased) |
| BUG-048 | 2026-11-23 | AI | Minor | Manual run (guide screenshots) | Denying BugText's Keychain request made chat say "The key was rejected." although no key was sent | fixed (unreleased) |
| BUG-049 | 2026-11-23 | AI | Minor | Manual run (guide screenshots) | Claude Code as the chat engine failed with "Failed to refresh OAuth token: can't save to the Keychain" inside the sandbox | fixed |
| BUG-050 | 2026-11-26 | AI / folder search | Minor | Manual run (guide screenshots) | Chat folder search missed `decisions/Booking provider.md` when asked about "the booking provider": a note's name and headings were not searched | fixed (unreleased) |
| BUG-051 | 2026-11-26 | AI / folder search | Minor | Manual run (guide screenshots) | Common words in a question ("the", "did", "why") let unrelated notes outrank the note the question was about | fixed (unreleased) |
| BUG-052 | 2026-11-26 | Settings / AI | Minor | Manual run (guide screenshots) | Settings ▸ AI ▸ Local CLI: the Claude Code "Account" label ran into its menu with no space | fixed (unreleased) |
| BUG-053 | 2026-11-29 | Templates / daily note | Major | Product review (2026-11-28) | Quick Note wrote today's line to `journal/<date>.md` while Open Daily Note opened `Daily/<date>.md`, so the line looked lost | fixed (unreleased) |
| BUG-054 | 2026-11-29 | Settings / Quick Note from any app | Major | In-app test of build 262 | The Shortcut recorder showed "Press keys…" but ignored every key; Escape closed Settings | fixed (unreleased) |
| BUG-055 | 2026-11-29 | Open file / folders | Minor | In-app test of build 262 | `open -a BugText <folder>` shows "Open file: Is a directory (os error 21)" instead of opening the folder | fixed (unreleased) |
| BUG-057 | 2026-12-06 | Build / code signing | Minor | Signing audit | Identity checks in the build scripts piped into `grep -q` under `pipefail` (SIGPIPE can fail them) and matched the identity name as a substring; the DMG did not say it is self-signed and not notarized | fixed (unreleased) |
| BUG-056 | 2026-11-29 | Search | Major | In-app test of build 265 | Clicking a search result opens the note at the top (Ln 1) instead of on the matching line, whether the note was closed or already open | fixed (unreleased) |
| BUG-058 | 2026-12-12 | MCP / Local CLI / Recovery | Major | UX/AX/DX review 2026-12-12 | An agent edit or CLI run went ahead when the "Before … edit" snapshot could not be saved; MCP still answered `snapshot: true` and the throttle skipped the next try | fixed (unreleased) |
| BUG-059 | 2026-12-12 | MCP / search | Minor | UX/AX/DX review 2026-12-12 | MCP `search` with `folder` ignored the folder and returned notes from sibling folders | fixed (unreleased) |
| BUG-060 | 2026-12-12 | MCP / agent notices | Minor | UX/AX/DX review 2026-12-12 | Two same-named notes edited by one agent shared one notice; Undo could revert the first note while its button followed the second | fixed (unreleased) |
| BUG-061 | 2026-12-18 | Presentation | Minor | VM test of build 280 | Escape pressed within about half a second of starting a presentation was lost while the window animated into full screen | fixed (unreleased) |
| BUG-062 | 2026-12-18 | Presentation | Minor | VM test of build 280 | After leaving a presentation the editor took no keys (⌘K, Escape) until the window was clicked | fixed (unreleased) |
| BUG-063 | 2026-12-18 | Open file / folders | Minor | VM test of build 280 | On the very first launch (fresh profile), `open -a BugText <folder>` showed an empty window with "No folder"; the same command with the app running opened the folder | fixed (build 283) |
| BUG-064 | 2026-12-22 | MCP / tab moves | Major | A10 (window-modes), VM test of build 296 | An MCP edit accepted while its note's tab moved between windows was lost from the note | fixed (unreleased) |
| BUG-065 | 2026-12-22 | Windows / Recovery | Major | VM test of build 296 | A window came back empty after its web page stopped, without its tabs and without mentioning the waiting draft | fixed (build 298) |
| BUG-066 | 2026-12-22 | MCP | Major | Code reading (BUG-064) | An MCP edit to an open note overwrote a change another app had made to the file | fixed (build 298) |
| BUG-067 | 2026-12-22 | Recovery | Major | VM check of BUG-065 | Typing in or saving a note replaced or cleared its older draft that was still waiting for review | fixed (build 298) |
| BUG-068 | 2026-12-22 | Save / Recovery | Minor | VM test of build 298 | Saving over a file another app had changed (Overwrite, or Use draft) kept no copy of the replaced version | fixed (build 299) |
| BUG-069 | 2026-12-22 | Recovery | Cosmetic | VM check of BUG-065 | The macOS window buttons covered the left title of the draft comparison | fixed (build 299) |
| BUG-070 | 2026-12-22 | Save / external changes | Major | VM check of BUG-068 | Two questions about the same changed file could be open at once: after Overwrite a reload question took the next keystrokes, and ⌘S during a reload question asked to overwrite the reloaded file with older text | fixed (build 299) |
| BUG-071 | 2026-12-22 | Review queue | Minor | Review-queue backlog (2026-11-14) | A save in one of two nested open folders was listed as an outside change in the other; records were lost or mislabelled after a delete-and-write save, an empty first listing or a failed MCP write | fixed (build 300) |
| BUG-072 | 2026-12-22 | Capture / Recovery | Minor | Fable review of capture (2026-11-15) | Saving an excerpt to a symlink that leaves the folder copied the outside file's text into Recovery before the write was refused | fixed (build 300) |
| BUG-073 | 2026-12-22 | Palette / sheets | Minor | Import run (2026-11-15) | ⌘K opened the palette under an open sheet | fixed (build 300) |
| BUG-074 | 2026-12-22 | Recipes | Minor | Fable review of recipes (2026-11-15) | Eight small faults: dotted titles refused, bad paths accepted at Save, unsaved ticks missed, history stuck at 2 MB, double runs, late Chat refusal, "Wrote" for an unsaved tab, a heading read as front matter | fixed (build 300) |
| BUG-075 | 2026-12-22 | Import | Minor | Fable review of import (2026-11-15) | Pages not in UTF-8 lost their characters; a failed file import did not say the original was copied; some reserved IPv6 ranges passed | fixed (build 300) |
| BUG-076 | 2026-12-22 | Settings / AI | Minor | S4 native check (2026-10-28) | A local AI server that rejected the key was reported as not reachable | fixed (build 300) |
| BUG-077 | 2026-12-22 | Settings / MCP | Minor | VM check of BUG-071 to 076 | The MCP server page was wider than a narrow window, so the Register buttons were cut off | fixed (build 300) |
| BUG-078 | 2026-12-22 | Files panel | Minor | Review during save-path checks, step 2 | Creating, renaming, duplicating or copying to a name held by a link that leads nowhere did not see the name as taken, so the write could create a file outside the folder | fixed (build 302) |
| BUG-079 | 2026-12-22 | MCP | Minor | Rust test `closed_without_reply_says_not_running`, about 1 run in 50 | A request sent just as BugText closed failed with "couldn't complete the request" instead of "isn't running", and was not tried again | fixed (build 303) |
| BUG-080 | 2026-12-22 | Export / PDF | Minor | Any note with `- [ ]`, exported as PDF on macOS | An open task printed as a boxed "?" and a done one as a colour emoji | fixed (build 304) |
| BUG-081 | 2026-12-24 | Save / chosen paths | Major | VM check of the Source Control split | A file or folder opened from Finder while BugText was not running was not put on the chosen-paths list, so the first save or Git action there asked for permission | fixed (build 305) |
| BUG-082 | 2026-12-24 | Updates / build | Major | Building 305; About in build 304 | Build 304 showed and compared build number 295, so the update check would have offered 304 to itself for good | fixed (build 305) |
| BUG-083 | 2026-12-24 | AI / Settings | Minor | VM check of the one-actions-list work | Dragging an action in Settings ▸ AI ▸ Actions never changed the order | fixed (build 306) |
| BUG-084 | 2026-12-24 | Editor / Reading view | Major | Guide screenshots, build 306 | With the cursor in a note, switching to Reading view leaves the keyboard in the hidden editor: typed text goes into the note unseen | fixed (build 307) |
| BUG-085 | 2026-12-24 | PDF viewer | Cosmetic | Guide screenshots, build 306 | In the Pages panel, **Organize…** sticks out past the panel's edge and the close button wraps to a second row | fixed (build 307) |
| BUG-086 | 2026-12-24 | Simple window / Settings | Major | Setting the omlx key in the installed build 307 | With no document open, the gear shows a blank area instead of Settings | fixed (build 308) |
| BUG-087 | 2026-12-24 | Simple window / AI | Major | Same session | AI: New chat shows nothing in a Simple window; answers and edit reviews of the AI actions go to the same hidden panel | fixed (build 308) |
| BUG-088 | 2026-12-24 | AI panel / restart | Minor | VM check of build 308 | A Workspace left with the AI panel open comes back with an empty panel: only the word Chat and × | fixed (build 308) |
| BUG-089 | 2026-12-25 | Project Overview | Cosmetic | Guide screenshots, build 311 | A decision's one-line summary shows Markdown marks, such as `**TableNow**`; tasks on the same page show clean text | fixed (unreleased) |
| BUG-090 | 2026-12-25 | Export | Minor | Prototype of Combine Notes | The export sheet says "All images found" when a picture linked with `../` is missing | fixed (unreleased) |

> Delete the example row once real bugs are logged.

**Severity:** Blocker · Major · Minor · Cosmetic
**Status:** open · in-progress · fixed · wontfix · cannot-reproduce

---

## Bug details

### BUG-001 — Keychain password prompt when opening the Models settings tab

- **Feature / test case:** AI settings ▸ Agent ▸ Models / —
- **Severity:** Minor
- **Environment:** macOS, dev build, commit `326ad33`
- **Steps to reproduce:**
  1. Save an API key for one or more HTTP model providers.
  2. Open Gear ▸ Agent ▸ Models.
- **Expected:** The tab opens without asking for the login Keychain password.
- **Actual:** macOS prompts "BugText wants to use your confidential information"
  once per HTTP provider that has a saved key. Clicking **Always Allow** does not
  stop it on the next open in dev builds.
- **Cause:**
  1. The "Key saved" badge called `has_secret` for every HTTP provider on each
     render. The macOS `apple-native` keyring backend reads the secret via
     `find_generic_password`, which *decrypts* the item — and decryption is the
     operation gated by the Keychain ACL, so it prompts. (Attributes-only lookups
     would not prompt, but this backend has no such path.)
  2. "Always Allow" binds the grant to the app's exact code signature. Dev builds
     are re-signed on every rebuild, so each build is a new, untrusted app to the
     Keychain and the grant never persists. A stable signed release keeps it.
- **Fix:** Stopped reading the Keychain just to show the cosmetic badge. Key
  presence is now tracked in a small `localStorage` marker (`bugtext.savedKeys`),
  updated on save/remove and during the legacy-key migration. The Keychain is now
  only read when a key is actually *used* (sending to an HTTP provider) — one
  expected prompt at point of use instead of N prompts every time settings open.
- **Notes:** The signing-identity behaviour (point 2) is inherent to macOS; the
  signed release build remembers "Always Allow". Existing keys saved before this
  change won't show the badge until re-saved (cosmetic only).
- **Status:** fixed (commit `1e330e4`, v0.2.3).

### BUG-002 — Blank gap after switching from a resized split to Editor-only

- **Feature / test case:** View modes (Editor / Preview / Split) / —
- **Severity:** Minor
- **Environment:** macOS, dev build, commit `5cfd9d2`
- **Steps to reproduce:**
  1. Open a document in Split mode (Editor + Preview).
  2. Drag the seam to resize the panes.
  3. Switch to Editor-only (⌘E or the Editor toolbar button).
- **Expected:** The editor expands to fill the whole pane area.
- **Actual:** The editor keeps its split width; the area where the preview was
  shows blank. Preview-only does not have this problem.
- **Cause:** Dragging the seam sets an inline `flex: 0 0 X%` on the editor pane.
  Switching to Editor-only hides the preview (`display: none`) but the editor
  keeps that inline width, so it doesn't grow to fill. Preview-only is fine
  because the seam also sets the preview pane to `flex: 1 1 0`, which fills.
- **Fix:** When the active mode is not `split`, clear the inline `flex` on both
  panes so the single visible pane fills via CSS (`windowview.ts`).
- **Status:** fixed (commit pending, v0.2.3).

### BUG-003 — Bundled Anthropic preset ships a retired model

- **Feature / test case:** AI ▸ HTTP models / —
- **Severity:** Minor
- **Environment:** all platforms, commit `4b7380a` (found by code review, not a test run)
- **Steps to reproduce:**
  1. Gear ▸ Agent ▸ Models, select the bundled **Anthropic** preset, set an API key.
  2. Send a Chat message with that provider selected.
- **Expected:** A streamed reply from Claude.
- **Actual:** The request 404s because the preset's model `claude-3-5-haiku-latest`
  (`aisettings.ts:68`) is a **retired** model (Haiku 3.5 was retired 2026-02-19).
- **Cause:** Stale default model ID. The request *shape* is fine: Anthropic provides an
  OpenAI-compatibility layer at `…/v1/chat/completions` that accepts
  `Authorization: Bearer <key>` and the OpenAI body BugText sends, so the integration
  itself is not broken — only the model string is dead. (Earlier note that the endpoint
  itself was wrong was incorrect; corrected.) Anthropic is a bundled **preset**, not the
  selected default — `defaultProvider` is `ollama` (`aisettings.ts:107`).
- **Fix:** Update the bundled preset to a current model (e.g. `claude-haiku-4-5-20251001`,
  or an Opus/Sonnet 4.x id) and review the other presets' model strings. Add a per-provider
  **"Test connection"** action so a dead model/endpoint surfaces immediately instead of
  failing only at send time. (A native `/v1/messages` adapter is a later nice-to-have for
  full feature parity — thinking blocks, etc. — but is not required for basic chat, since
  the compat layer works.)
- **Notes:** Part of the "AI Trust & Agency" milestone; logged now so it isn't lost.
- **Status:** fixed (AI trustworthy plumbing, v0.2.3).

### BUG-004 — "Apply (diff)" can write to the wrong document

- **Feature / test case:** AI ▸ Apply edit / —
- **Severity:** Major
- **Environment:** all platforms, commit `4b7380a` (code review)
- **Steps to reproduce:**
  1. In tab A, ask the AI for an edit (Edit mode) and get a reply.
  2. Switch to a different tab B.
  3. Click **Apply (diff)** on the tab-A reply.
- **Expected:** The edit applies to the document it was generated from (tab A), or is
  refused if that document is no longer active/has changed.
- **Actual:** The diff (computed from tab A's request-time text) is applied to the
  **active** editor (tab B) via `onApply` — corrupting the wrong file. There is no
  binding to the source file, selection range, or a content revision/hash.
- **Cause:** `panel.ts` snapshots the request-time text only as the *diff base*; the
  write target is always the currently focused editor, with no source check.
- **Fix:** Bind each reply to `{ filePath, selectionRange, contentHash }`; on Apply,
  verify the target document still matches (warn / refuse if it changed or a different
  tab is active); add per-hunk accept/reject and a one-click undo. Can reuse the
  content-hash + snapshot infrastructure from the Recovery milestone.
- **Status:** fixed (AI trustworthy plumbing, v0.2.3).

### BUG-005 — Untrusted attachments sent at system-message priority

- **Feature / test case:** AI ▸ context / —
- **Severity:** Minor
- **Environment:** all platforms, commit `4b7380a` (code review)
- **Steps to reproduce:** Attach a file (or rely on doc/selection context) and send a
  chat message to an HTTP model.
- **Expected:** File/document content is treated as untrusted data, clearly delimited,
  never at system priority.
- **Actual:** `conversation.ts` pushes the selection/document context and each text
  attachment as `role:"system"` messages, so a malicious instruction inside an opened
  file is elevated to system authority (prompt-injection seam).
- **Fix:** Move document/selection/attachment content to `role:"user"` (or a clearly
  delimited data block); reserve `system` for BugText's own instructions.
- **Notes:** Lower real-world risk for a single-user local tool, but a clean correctness
  fix and cheap.
- **Status:** fixed (AI trustworthy plumbing, v0.2.3).

### BUG-006 — Cancel leaves orphaned child processes on macOS/Linux

- **Feature / test case:** AI ▸ cancel / —
- **Severity:** Minor
- **Environment:** macOS/Linux, commit `4b7380a` (code review)
- **Steps to reproduce:** Start a CLI agent that spawns children (e.g. a wrapper that
  launches the real model process), then cancel the in-flight reply.
- **Expected:** The whole process tree is terminated.
- **Actual:** `ai.rs` runs `kill -TERM <pid>` against only the parent PID, so children
  keep running. The Windows path already tree-kills via `taskkill /PID <pid> /T /F`.
- **Fix:** Kill the process group (e.g. spawn in its own group and signal `-<pgid>`, or
  enumerate and signal children) so cancel reaps the tree on Unix too.
- **Status:** fixed (AI trustworthy plumbing, v0.2.3).

### BUG-011 — Open file keeps showing stale content after another process edits it

- **Feature / test case:** Recovery / external-change sync
- **Severity:** Major
- **Environment:** macOS, release build 2026-07-20, commit `c76f0fe`
- **Steps to reproduce:**
  1. Open a `.md` file and leave it unmodified
  2. Change the same file from another process (another editor, an agent session)
  3. Wait past the 3-second auto-refresh, then click Explorer ▸ Refresh
- **Expected:** The tab and preview show the new content.
- **Actual:** Stale content until the tab is closed and reopened.
- **Notes:** Two causes. The auto-refresh decided "changed?" from a cached
  `mtime`/`size` pair, so a stale or failed `file_stat` left the tab looking
  unchanged forever (and a transient failure marked the tab dirty, which excluded
  it from every later pass). The Explorer Refresh button only re-listed the root
  folder — it never touched expanded subfolders or open documents.
- **Status:** fixed (0.3.5) — clean tabs now compare the file's actual text,
  refresh also runs on native window focus, and the Refresh button runs the full
  workspace refresh.

### BUG-033 — Markdown preview allows active content

- **Feature / test case:** Markdown preview and export / —
- **Severity:** Major
- **Environment:** macOS, dev build, commit ``
- **Steps to reproduce:**
  1. Open a Markdown file containing an image with an `onerror` handler or a script tag.
- **Expected:** Document content is rendered without executing scripts or event handlers.
- **Actual:** Raw HTML was inserted into the app without sanitization.
- **Notes:** Raw HTML support remains available for safe elements; Mermaid uses strict mode.
- **Status:** Fixed in 0.3.5.

### BUG-034 — Interrupted saves can damage files

- **Feature / test case:** Save file / —
- **Severity:** Major
- **Environment:** macOS, dev build, commit ``
- **Steps to reproduce:**
  1. Save a document while the target is a symlink or the write is interrupted.
- **Expected:** The save swaps in a complete file, preserves the link and keeps existing permissions.
- **Actual:** Direct writes truncated the target, while the prior atomic path replaced symlinks and dropped permissions.
- **Notes:** Save commands now share a temporary sibling and rename path.
- **Status:** Fixed in 0.3.5.

### BUG-035 — Clearing search can show stale results

- **Feature / test case:** Folder search / —
- **Severity:** Minor
- **Environment:** macOS, dev build, commit ``
- **Steps to reproduce:**
  1. Search a folder, then clear or shorten the query before the search completes.
- **Expected:** Results from the old query are discarded.
- **Actual:** The old search could still publish results after an early return.
- **Notes:** Each run now invalidates prior searches before checking the query.
- **Status:** Fixed in 0.3.5.

### BUG-036 — PDF export fails on Mermaid diagrams

- **Feature / test case:** Export / PDF
- **Severity:** Major
- **Environment:** macOS, BugText 0.3.4 release and 0.3.5 dev build; Pandoc 3.11, Typst 0.15.1
- **Steps to reproduce:**
  1. Open a Markdown note containing a ```mermaid``` diagram (e.g. `graph TD; A-->B`).
  2. File ▸ Export ▸ PDF and save.
- **Expected:** PDF is written with the diagram.
- **Actual:** "Error producing PDF." Typst reports `file not found (searched at <TMPDIR>/<TMPDIR>/media-<hash>/<sha>.svg)`; the generated `.typ` uses an absolute path that Typst resolves against its project root, so the temp prefix appears twice.
- **Notes:** Present before 0.3.5 (not caused by the sanitizer). The SVG lands in Pandoc's own `media-<hash>` folder, not the `bugtext-export-media` folder passed with `--extract-media`. A standalone Pandoc run with small or large inline SVGs did not reproduce it, so the trigger is specific to BugText's export HTML. Two causes: Pandoc re-serialized the inline Mermaid SVG as HTML (an empty `style=""` became a bare `style` attribute, invalid XML for Typst), and Typst read Pandoc's absolute image paths relative to its project root. Mermaid's HTML labels (`<foreignObject>`) would also not render in Typst.
- **Fix:** Mermaid uses plain SVG text labels; PDF export embeds each SVG as an `XMLSerializer` data-URI image; `export_pdf_html` passes `--pdf-engine-opt=--root=/` (HTML input cannot carry raw Typst, so this grants the document no file access).
- **Status:** fixed in 0.3.5.

### BUG-037 — Edit lost when BugText regains focus

- **Feature / test case:** Editor / external-change reload
- **Severity:** Major
- **Environment:** macOS, 0.3.5 dev build (found while testing M4 paste images)
- **Steps to reproduce:**
  1. Paste an image into an untitled note, choose Save… and save it.
  2. The image link is inserted right after the save panel closes.
- **Expected:** The link stays in the editor.
- **Actual:** The editor shows the saved (empty) file; the link is gone while the preview still shows it.
- **Notes:** On focus, BugText re-reads clean open files. The loop captured each tab's `dirty` flag before the asynchronous read and reloaded afterwards without checking again, so anything typed or inserted during the read was replaced. The focus-check reload path had the same gap. Present before M4; M4's save-then-insert flow made it reliable to hit.
- **Fix:** Both reload paths re-check the tab's current dirty state (and, for the focus check, the buffer text) after the read and keep the edit.
- **Status:** fixed (unreleased).

### BUG-038 — PNG/SVG export of Markdown notes fails or is blank

- **Feature / test case:** Export / Image (PNG, SVG)
- **Severity:** Major
- **Environment:** macOS, release build of main (7e25d07)
- **Steps to reproduce:**
  1. Open a Markdown note with an image (or a Mermaid diagram).
  2. Export ▸ Image ▸ PNG Image…
- **Expected:** A PNG of the rendered note.
- **Actual:** "Could not rasterize preview"; after that was fixed, a blank image (85×163, or 1280×1024 white).
- **Notes:** Three causes, all older than M4: the capture SVG embedded `body.innerHTML`, which is HTML (`<img …>`), not XML, so the SVG image failed to load; the slide "artboard" detection took a Mermaid diagram as the page size; and the exported page kept the renderer's off-screen `position: fixed; left: -10000px`, which Pandoc ignores but the capture draws.
- **Fix:** Serialize foreignObject content with `XMLSerializer`; skip artboard detection for Markdown captures; drop the render-only style before serializing.
- **Status:** fixed (unreleased). Remote https images still show alt text in captures (an SVG image cannot fetch remote files).

### BUG-039 — Spell check underlined whole lines

- **Feature / test case:** Editor / Spell check
- **Severity:** Minor
- **Environment:** macOS, citations branch native check (before 922a5cb)
- **Steps to reproduce:**
  1. Turn on Edit ▸ Check Spelling While Typing.
  2. Type a correctly spelled paragraph (for example a citation line).
- **Expected:** Only misspelled words are underlined.
- **Actual:** The whole line was underlined.
- **Notes:** `NSSpellChecker` text checking also returns an orthography result covering the whole range; it was treated as a misspelling.
- **Fix:** Keep only results of type `NSTextCheckingType::Spelling` (b476f78, merged in 922a5cb).
- **Status:** fixed (unreleased).

### BUG-000 (example — delete me)

- **Feature / test case:** Export / EXP-02
- **Severity:** Major
- **Environment:** macOS, dev build, commit `abc1234`
- **Steps to reproduce:**
  1. Open a `.md` file
  2. File ▸ Export ▸ Markdown ▸ Word (DOCX), choose a path
- **Expected:** A valid .docx with the document content.
- **Actual:** Empty/0-byte file.
- **Notes:** Pandoc installed? Console error?

<!--
Copy this template for each new bug:

### BUG-00N — short title

- **Feature / test case:**
- **Severity:**
- **Environment:** macOS, dev/release build, commit ``
- **Steps to reproduce:**
  1.
- **Expected:**
- **Actual:**
- **Notes:**
-->

### BUG-040 — Broken Mermaid diagram left an error graphic below the window

- **Feature / test case:** Preview / Mermaid (docs/test-cases/27-reading-pack.md)
- **Severity:** Minor
- **Environment:** macOS, release build of the reading pack branch (before 9095602); the same code was on main
- **Steps to reproduce:**
  1. Open a note with a Mermaid block that has a syntax error.
  2. Type in the note so the preview re-renders a few times.
- **Expected:** The error shows inside the preview only.
- **Actual:** A large "Syntax error in text" graphic appeared below the app, one more per re-render; the page scrolled and clipped the header and status bar. The graphics stayed after switching notes.
- **Notes:** A failed `mermaid.render` leaves its temporary element in `document.body`.
- **Fix:** `suppressErrorRendering: true`, and `enhancePreview` removes the two per-render element ids after each render (9095602, merged in dbc0f67).
- **Status:** fixed (unreleased).

### BUG-041 — Tab strip hid the active tab

- **Feature / test case:** Tabs (seen during the review-queue manual run, docs/test-cases/28-review-queue.md)
- **Severity:** Minor
- **Environment:** macOS, release build of main (a62b10b)
- **Steps to reproduce:**
  1. Open a folder and open eight notes as kept tabs in a window whose tab strip is narrow (sidebar open, split view).
  2. Look at the tab strip while the last note is open.
- **Expected:** The active tab is visible.
- **Actual:** The strip showed the first one or two tabs; the open note's tab was off to the right, so the strip looked like another note was open.
- **Notes:** Every render rebuilt the strip with `innerHTML = ""`, which resets its horizontal scroll to 0, and nothing scrolled the active tab into view.
- **Fix:** The render keeps the strip's scroll position and then scrolls just enough to show the whole active tab (`revealScroll` in `src/tab-reveal.ts`).
- **Status:** fixed (unreleased).

### BUG-042 — Second window would not close

- **Feature / test case:** Native windows (seen during REV-16, docs/test-cases/28-review-queue.md)
- **Severity:** Major
- **Environment:** macOS, release build of main (a62b10b)
- **Steps to reproduce:**
  1. File ▸ New Window (⇧⌘N).
  2. Click the new window's red close button.
- **Expected:** The window closes.
- **Actual:** Nothing happens; the window stays until the app quits.
- **Notes:** Secondary windows register `onCloseRequested` so a window closed by hand is not reopened at startup. With a handler registered, Tauri closes the window from JavaScript with `destroy()`, which needs `core:window:allow-destroy`; `core:default` does not grant it, so the call was refused.
- **Fix:** New capability `secondary-window.json` grants `core:window:allow-destroy` to `window-*` only; the main window, which has no close handler, does not get it.
- **Status:** fixed (unreleased).

### BUG-043 — New windows open on the primary display

- **Feature / test case:** Native windows (seen during REV-16)
- **Severity:** Minor
- **Environment:** macOS with two displays, release build of main (a62b10b)
- **Steps to reproduce:**
  1. Put the BugText window on the second display.
  2. File ▸ New Window (⇧⌘N).
- **Expected:** The new window opens on the display of the window it came from.
- **Actual:** It opens on the primary display, at (730, 323) in screen points.
- **Notes:** `create` in `native_windows.rs` centred every new window on the primary display. It now cascades 28 pt from the focused window and keeps the window inside that window's display (`cascade`, unit-tested). Checked on one display in build 255: the new window opened at (438, 116) beside its source at (410, 88). Not re-run on two displays (the Mac has one now).
- **Status:** fixed (unreleased).

### BUG-044 — Hovering a review queue row moves the rows below

- **Feature / test case:** Review queue sidebar (REV-08)
- **Severity:** Minor
- **Environment:** macOS, release build of main
- **Steps to reproduce:**
  1. Have two or more notes in the Review sidebar.
  2. Move the pointer over the first row.
- **Expected:** The row shows Mark reviewed, Later and Dismiss without the list moving.
- **Actual:** The buttons appear inside the row on a new line, the row grows, and every row below moves down; moving the pointer down the list keeps reflowing it, and a click aimed at a row can land on a different one.
- **Notes:** `.review-actions` switched from `display: none` to `display: flex` on hover, adding a line to the row. The buttons are now laid over the meta line (`position: absolute`, one line, `visibility` toggled), so the row keeps its height. Checked in build 255: rows below stay put on hover.
- **Status:** fixed (unreleased).

### BUG-045 — Low-contrast new-file line on the AI run card

- **Feature / test case:** AI panel run card (REV-03)
- **Severity:** Minor
- **Environment:** macOS, release build of main, Nord theme
- **Steps to reproduce:**
  1. Ask the AI panel's coding CLI to create a note.
  2. Look at the run's "Changed N files" card.
- **Expected:** Every file line is readable.
- **Actual:** The "+ <file>" line for a created file is dark green on the dark panel and barely readable; the "~ <file>" line for an edited file is fine.
- **Notes:** the colours were fixed `#2e7d32` / `#c62828`, 2.2–3.3:1 on dark themes. Created files now use the theme's `--tok-string` (4.0–11:1 across all 20 themes) and deleted files a red mixed half with `--text`. Not seen in the app: the coding CLI could not run in the check (see BUG-049).
- **Status:** fixed (unreleased).

### BUG-046 — New builds of the running version were never offered

- **Feature / test case:** Update check (Settings ▸ General, Help ▸ Check for Updates…)
- **Severity:** Major
- **Environment:** macOS, 0.4.0 (build 253)
- **Steps to reproduce:**
  1. Publish `{"version":"0.4.0-build.254", ...}` in the kael.io.vn feed.
  2. In 0.4.0 (build 253), check for updates.
- **Expected:** Build 254 is offered.
- **Actual:** "BugText 0.4.0 is the latest version." The app compared against `0.4.0` without its build, and a release outranks its own prereleases, so no build of the running version could ever be newer.
- **Notes:** Fixed by comparing the running build as `<version>-build.<bundleVersion>` (`appFeedVersion` in `src/updater.ts`), as Bugler does. Merged 1bb8cfb.
- **Status:** fixed (unreleased).

### BUG-047 — Cancel could not stop a running import

- **Feature / test case:** File ▸ Import (web page, Word, CSV) / IMP
- **Severity:** Major
- **Environment:** macOS, 0.4.0 (build 254), commit `fed826f`
- **Steps to reproduce:**
  1. File ▸ Import ▸ Web Page…, enter an address on a slow server, click Import.
  2. While "Fetching the page…" shows, try Cancel, then press Esc.
- **Expected:** The import stops, the sheet closes and no note is created.
- **Actual:** Cancel was greyed out. Esc (or the header Close) closed the sheet, but the import kept running: when the fetch finished the sheet opened again with "Imported …" and the note was created. A Pandoc conversion that hung left "Converting…" with no way out.
- **Notes:** `busy()` in `src/import/sheet.ts` disabled Cancel (as the plan asked), and nothing told the flow the sheet had closed; `show()` then opened a new sheet for the result. Fixed: the sheet records a close during progress as a cancel (`ImportUI.cancelled()`), stays closed, and `src/import/run.ts` stops before converting, before Pandoc and before creating the note. A Word import cancelled after its original was copied leaves that copy in `originals/`. Esc also did nothing while busy: replacing the sheet's content removed the focused field, so focus fell to the page outside the sheet's Escape handler; `busy()` now focuses Cancel. Pandoc runs under a 60-second limit (`run_limited` in `import_files.rs`). Verified in the signed build 255: Cancel and Esc during "Fetching the page…" close the sheet, and it stays closed after the fetch ends. Deferred minor 4 of the import review.
- **Status:** fixed (unreleased).

### BUG-048 — Denied Keychain access reported as a rejected key

- **Feature / test case:** AI chat with an API connection that uses a key
- **Severity:** Minor
- **Environment:** macOS, signed build 255, omlx connection
- **Steps to reproduce:**
  1. With a new build, send a chat message; macOS asks for the login Keychain password.
  2. Click Deny.
- **Expected:** A message saying the key could not be read.
- **Actual:** "The key was rejected." The refused read returns no key, the request goes out without one, the server answers 401, and the app blames the key.
- **Notes:** `request` in `src/ai/connections.ts` now reports a 401 on a bearer connection sent without a key as "BugText could not read the API key for <name>…". A connection without a key still sends its request, since some local servers need none.
- **Status:** fixed (unreleased).

### BUG-049 — Claude Code cannot refresh its sign-in inside the sandbox

- **Feature / test case:** AI chat with Claude Code as the engine
- **Severity:** Minor
- **Environment:** macOS, signed build 255, Claude Code sign-in due to end 2026-11-25..28
- **Steps to reproduce:**
  1. Pick Claude Code in the chat engine picker and ask a question when its sign-in token needs refreshing.
- **Expected:** An answer, or a clear message to sign in again.
- **Actual:** The reply shows "Failed to refresh OAuth token: can't save to the Keychain… If sandboxed, use `claude setup-token`".
- **Notes:** The sandbox allows reading `~/Library/Keychains` but not writing it. Tested 2026-11-24: saving an item needs write and unlink on `login.keychain-db` itself (macOS replaces the file), so allowing it would let any sandboxed run delete or replace the login keychain. Not done. Instead, Settings ▸ AI ▸ Local CLI ▸ Claude Code has an optional sign-in token (from `claude setup-token`), kept in BugText's Keychain entry `cli-claude-token` and passed as `CLAUDE_CODE_OAUTH_TOKEN`, so Claude Code never needs to refresh. A saved API key still wins, the token is never sent when a proxy is set, and it is redacted from output. Without a token, a sign-in failure now reads "Claude Code needs you to sign in again" with the exact `CLAUDE_CONFIG_DIR=… claude auth login` command for the profile in use. Workaround used 2026-11-24: `CLAUDE_CONFIG_DIR=~/.claude claude auth login`. Verified 2026-11-24 in signed build 256: with the config directory set to an empty profile (`loggedIn: false`), Claude Code Test answered using the saved token.
- **Status:** fixed (unreleased).

### BUG-050 — Folder search missed a note named in the question

- **Feature / test case:** AI chat with Folder search on
- **Severity:** Minor
- **Environment:** macOS, signed build 257, Café demo folder
- **Steps to reproduce:**
  1. Open a folder with `decisions/Booking provider.md` (heading "Booking provider", body "Use TableNow…").
  2. Ask chat "What did we decide about the booking provider?".
- **Expected:** The decision note is among the excerpts sent, and the answer names TableNow.
- **Actual:** The note ranked 6th, chat sends 5 excerpts, and the answer said no decision was recorded.
- **Notes:** `buildIndex` in `src/ai/retrieval.ts` scored only each chunk's body; "provider" appeared only in the file name and heading. Each chunk is now indexed with its note's name and section heading as well. Verified in signed build 258: the note is a source and the answer names TableNow.
- **Status:** fixed (unreleased).

### BUG-051 — Common words outranked the words that matter

- **Feature / test case:** AI chat with Folder search on
- **Severity:** Minor
- **Environment:** macOS, build 258, Café demo folder
- **Steps to reproduce:**
  1. Ask "Which booking provider did we pick, and why?".
- **Expected:** The booking notes rank first.
- **Actual:** `Launch talk.md` ranked first because it holds "why", "did" and "we".
- **Notes:** `queryTerms` in `src/ai/retrieval.ts` drops common English words from the query (the index keeps them); a question made only of such words still searches with them. Checked against the demo folder: the booking notes now rank first.
- **Status:** fixed (unreleased).

### BUG-052 — Account label ran into its menu

- **Feature / test case:** Settings ▸ AI ▸ Local CLI, Claude Code with more than one account
- **Severity:** Minor
- **Environment:** macOS, signed build 257
- **Expected:** "Account" and its menu in one row with space between them.
- **Actual:** "Accountdefault" with no gap.
- **Notes:** The label and the select were appended to the card separately. They now sit in one `label.st-cli-account` row with a 10 px gap. Verified in signed build 260; guide screenshot `ai/set-up-ai/local-cli.png` retaken.
- **Status:** fixed (unreleased).

### BUG-053 — Quick Note and Open Daily Note used different files

- **Feature / test case:** Quick Note (⌃⌘N) with "Quick notes go to: Daily note", then Open Daily Note (⇧⌘D)
- **Severity:** Major
- **Environment:** macOS, build 260
- **Steps to reproduce:**
  1. Open a folder. Run Quick Note and add a line.
  2. Run Open Daily Note.
- **Expected:** Today's note holds the line.
- **Actual:** Quick Note wrote to `journal/<date>.md` (the Daily log template's folder, named with the date format setting); Open Daily Note and capture's daily target opened `Daily/YYYY-MM-DD.md`.
- **Notes:** Found by the 2026-11-28 product review. `resolveTarget` in `src/templates/quick-note.ts` now takes the path from `dailyNotePlan` (`src/notes/daily.ts`); a Daily log template only supplies the starter text. The built-in Daily log template's folder is now `Daily`. Unit tests cover the path, the ignored date format and the starter without a template.
- **Status:** fixed (unreleased).

### BUG-054 — Quick Note shortcut recorder ignored keys

- **Feature / test case:** Settings ▸ Editing ▸ Quick Note from any app ▸ Shortcut
- **Severity:** Major
- **Environment:** macOS, build 262
- **Steps to reproduce:**
  1. Turn on Quick Note from any app.
  2. Click the Shortcut button, then press ⌃⌥⇧K.
- **Expected:** The button shows ⌃⌥⇧K and settings save `Ctrl+Alt+Shift+K`.
- **Actual:** The button stayed on "Press keys…" and nothing saved. Escape closed Settings instead of ending the recording.
- **Notes:** WebKit on macOS does not focus a button on click, so keydown went to the body and the button's own listener never ran. `anywhereRows` in `src/settings-screen/templates-section.ts` now listens on the document (capture phase) while recording, like the Shortcuts page, and stops on a click elsewhere. `quick-note-anywhere-settings.test.ts` sends keys at the body.
- **Status:** fixed (unreleased).

### BUG-055 — Opening a folder through macOS "open" shows an error

- **Feature / test case:** Open a folder from outside the app (`open -a BugText <folder>`, or another app asking macOS to open it in BugText)
- **Severity:** Minor
- **Environment:** macOS, build 262
- **Steps to reproduce:**
  1. With BugText running, run `open -a /Applications/BugText.app "/Users/Shared/BugText Demo/Cafe Website"`.
- **Expected:** The folder opens, as with File ▸ Open Folder.
- **Actual:** An alert "Open file — Is a directory (os error 21)".
- **Notes:** `RunEvent::Opened` in `src-tauri/src/lib.rs` sends every path to the window's `open-path` handler, which reads it as a file. Folders are not a declared document type, so the Dock does not accept a dropped folder; only `open -a` and similar requests reach this path.
- **Status:** fixed (unreleased). `RunEvent::Opened` now checks `recent_folders::opened_folder` and sends a folder to `open_folder_window` (brings forward the window that shows it, or opens a new one). Rust unit test covers directory, file and missing path.

### BUG-056 — Search result opens the note at the top, not on the match

- **Feature / test case:** Search panel, click a result line
- **Severity:** Major
- **Environment:** macOS, build 265
- **Steps to reproduce:**
  1. Open the demo folder `/Users/Shared/BugText Demo/Cafe Website`, no note open.
  2. Search "Ask Minh" and click the line 33 result in `Project plan.md`.
- **Expected:** The note opens with the cursor on line 33 and the match selected.
- **Actual:** The note opens at Ln 1, Col 1. Clicking the result again with the note open moves the view one line and the cursor stays on line 1.
- **Notes:** Showing a tab calls `restoreReadingPosition()` without waiting; it applies the saved cursor and top line one animation frame later. `onOpenHit` moved the cursor right after `doOpenPath` resolved, so the restore undid it. Links, unlinked mentions, Overview and table rows, palette heading results and Open to the Side used the same pattern. Opening through history already waited (`openNavigationNote`).
- **Status:** fixed (unreleased). New `openThenMove` (`src/open-at.ts`) opens, waits for the restore, then moves, and skips the move if the user changed tabs meanwhile; `main.ts` uses it for every open-then-move path. Unit tests in `src/__tests__/open-at.test.ts`.

### BUG-057 — Signing checks in the build scripts can fail through SIGPIPE; DMG silent about signing

- **Feature / test case:** `npm run build:app`, `scripts/sign-and-run.sh`, `scripts/make-local-signing-cert.sh`
- **Severity:** Minor
- **Environment:** macOS, build 273 scripts
- **Steps to reproduce:**
  1. Read the identity check: `security find-identity -v -p codesigning | grep -q "$NAME"` under `set -o pipefail`.
- **Expected:** The check depends only on whether the exact identity exists.
- **Actual:** When grep exits at the first match while `security` is still writing, `security` dies of SIGPIPE and pipefail makes the whole check false. In the cert script that would try to create a second identity; in the build it stops the build. The name was also matched as a substring, so "BugText Local Dev 2" would count. The DMG gave no note that the app is self-signed and not notarized. Not seen to fail in practice (the identity list is short and fits the pipe buffer).
- **Notes:** The post-build Authority check already read `codesign -dvv` into a variable first, so it was not affected.
- **Status:** fixed (unreleased). New `scripts/signing-identity.sh` reads the list into a variable and matches `"<name>"` exactly; all three scripts use it. The build checks nested code and `--verify --strict --deep`, and adds `Read Me First.txt` to the DMG.

### BUG-058 — Agent writes went ahead without a recovery copy

- **Feature / test case:** MCP `update_note`, Local CLI write runs, Recovery snapshots
- **Severity:** Major
- **Environment:** build 279, found by reading the code (Codex Astra review, 2026-12-12)
- **Steps to reproduce:**
  1. Make the Recovery snapshot fail (for example, a full disk).
  2. Have an MCP agent update a note, or start a Claude Code / Codex run with a folder.
- **Expected:** The write does not happen without a copy to restore from.
- **Actual:** `manualSnapshot` was called without `required`, so the failure was swallowed; the write went ahead and MCP answered `snapshot: true`. The 10-minute throttle for clean notes recorded the time before the snapshot, so the next edit skipped it too. A required snapshot also failed when only pruning old copies failed.
- **Status:** fixed (unreleased). The MCP adapter and CLI guard pass `required`; the handler refuses the edit ("Could not save a recovery copy, so the note was not changed. Try again."), the CLI run does not start and names the note. The throttle has `due`/`record`, recorded only after a saved copy. Pruning runs after the save and never fails it. Tests: `mcp-handler`, `mcp-snapshot-throttle`, `agent-run-guard`, `recovery-required-snapshot`.

### BUG-059 — MCP search ignored the requested folder

- **Feature / test case:** MCP `search` with `folder`
- **Severity:** Minor
- **Environment:** build 279, found by reading the code
- **Steps to reproduce:**
  1. Open a folder with subfolders `a/` and `b/`, both holding a matching note.
  2. Call `search` with `folder` set to `a/`.
- **Expected:** Only notes in `a/`.
- **Actual:** Rust checked and forwarded `folder`, but the webview handler dropped it and searched the whole window folder.
- **Status:** fixed (unreleased). The handler passes `folder` to `searchIndex`; `retrieveScored` skips chunks outside it before taking the top k. Tests: `mcp-handler`, `retrieval-rank`.

### BUG-060 — Same-named notes shared one agent notice

- **Feature / test case:** Agent edit notice and Undo
- **Severity:** Minor
- **Environment:** build 279, found by reading the code
- **Steps to reproduce:**
  1. Have one agent edit `work/Plan.md` and then `home/Plan.md` within six seconds.
- **Expected:** Two notices, each undoing its own note.
- **Actual:** Notices were keyed by client and file name, so the second merged into the first: Undo reverted `work/Plan.md` while its availability followed `home/Plan.md`.
- **Status:** fixed (unreleased). Notices are keyed by client and full path; while names clash the notice shows the parent folder, and the full path is its tooltip. Test: `mcp-notice`.

### BUG-061 — Escape lost while a presentation enters full screen

- **Feature / test case:** Presentation, Leave with Escape
- **Severity:** Minor
- **Environment:** build 280, macOS 27.2.1 VM, key presses posted as CGEvents (each held 80 ms)
- **Steps to reproduce:**
  1. Open a Markdown note in a window that is not in full screen.
  2. Press ⇧⌘P, then Escape 0.1–0.5 s later.
- **Expected:** The presentation leaves.
- **Actual:** It stayed. An on-screen key log showed no keydown for that Escape at all: macOS drops key presses meant for the window while it animates into full screen. The same presses with the window already in full screen left every time; 0.7 s and later also left. (The 2026-12-11 note "0.3 s works" timed `osmates vm key` calls, which take about 0.9 s each.)
- **Status:** fixed (unreleased). `present_keys.rs`: while presenting, an AppKit local event monitor sends Escape to the controller before the page, and for the first 2 s a watcher reads the Escape key state and sends a press the monitor missed. 20 of 20 presses at 0.05–0.6 s left in the VM (before: about 1 in 3 at 0.1–0.5 s). Tests: `present-controller` (frontend), `present_keys` (Rust).
- **Tried and dropped:** simple full screen (no animation): the borderless window took no keys at all.

### BUG-062 — No keys after leaving a presentation

- **Feature / test case:** Presentation, back to the editor
- **Severity:** Minor
- **Environment:** build 280, macOS 27.2.1 VM
- **Steps to reproduce:**
  1. Present a note, wait 3 s, press Escape.
  2. Press ⌘K 2 s later.
- **Expected:** The palette opens.
- **Actual:** Nothing until the window was clicked; menu shortcuts still worked. Leaving full screen takes the keyboard from the web view.
- **Status:** fixed (unreleased). Leaving calls `present_refocus`, which focuses the web view during and after the exit animation (not the app, so nothing is brought forward). Checked in the VM.

### BUG-063 — Folder ignored on the very first launch

- **Feature / test case:** `open -a BugText <folder>` (BUG-055 fix)
- **Severity:** Minor
- **Environment:** build 280, fresh macOS 27.2.1 VM clone, no BugText settings except `{"mcp":{"enabled":true}}`
- **Steps to reproduce:**
  1. With BugText not running and never run before, run `open -a BugText ~/somefolder`.
- **Expected:** A window on the folder.
- **Actual:** One window with "No folder". Running the same command again opened the folder in a second window. Seen once; not retried with a launch that is not the first.
- **Cause:** not a lost folder. At a cold launch the folder did open, in a second window (`window-1`) created by the `Opened` event, but the first window from `tauri.conf.json` was created empty and ended up in front of it, 28 points lower. Reproduced on build 282 in a fresh VM: minimizing the empty window showed the folder's window behind it.
- **Fix:** `recent_folders::FolderHandoff`. The `Opened` event comes before any window exists (logged in the VM: `windows=[]`, then `window-1` and `main` asked 2.7 s later). When a folder arrives before `main` exists or before it has asked for its folder, `main` takes it and no second window is made. A folder that arrives later still opens in its own window. A second folder at launch gets its own window.
- **Status:** fixed (build 283).

### BUG-064 — MCP edit lost while its tab moves between windows

- **Feature / test case:** A10, Move to Workspace / Move to Simple Window while an MCP client edits the note
- **Severity:** Major
- **Environment:** build 296, macOS 27.2.1 VM
- **Steps to reproduce:**
  1. Open a project and move one of its notes back and forth between the Workspace and a Simple window.
  2. Meanwhile let an MCP client send `update_note` edits to that note with random gaps of 30 to 300 ms.
- **Expected:** Every accepted edit is in the note.
- **Actual:** 1 of 259 accepted edits was missing. Recovery held it in a "disk version" snapshot.
- **Cause:** requests were routed by the tabs each window last reported, which lags behind a move. The old window no longer had the tab, took the note as closed and wrote the file under the new window's editor. The next edit was applied to that editor's older text and overwrote the file.
- **Fix:** `route` in `mcp_server.rs` follows the native ownership record, which changes hands in one step during a move. A window that is sent a request for an open tab it no longer has answers `conflict` instead of writing the file (`mcp/handler.ts`).
- **Status:** fixed (unreleased). In the VM: 3 rounds, about 26 moves, 1,215 accepted edits, none lost.

### BUG-065 — A window comes back empty after its page stops

- **Feature / test case:** window sessions, Recovery
- **Severity:** Major
- **Environment:** builds 296 and 297, macOS 27.2.1 VM
- **Steps to reproduce:**
  1. Open a note, type without saving, wait 2 s.
  2. End the window's web content process (`kill -9` on `com.apple.WebKit.WebContent`).
- **Expected:** The window returns with its tabs and says there is an unsaved draft.
- **Actual:** An empty window. The draft was safe but not mentioned until the next launch.
- **Cause:** Tauri reloads the page, but the page's session is handed over only once, and the router still listed the stopped page's tabs (so files looked already open) and its role as the window that presents drafts.
- **Fix:** the router remembers the session of each window's page and returns it on a restart, after clearing the old tabs and unfinished moves (`page_restarted` in `window_router.rs`). `startup-plan.ts` restores only that session. A second stop within 60 s starts the window empty to avoid a loop.
- **Status:** fixed (build 298). Checked in a macOS 27.2.1 VM.

### BUG-066 — MCP edit overwrites a change made by another app

- **Feature / test case:** MCP `update_note` on an open note
- **Severity:** Major
- **Environment:** build 297 and earlier (found by reading the code while fixing BUG-064)
- **Steps to reproduce:**
  1. Open a note in BugText and leave BugText in the background.
  2. Change the file in another app, then send an `update_note` edit for it.
- **Expected:** The other app's text is kept.
- **Actual:** The edit was applied to the tab's older text and saved over the file. Recovery held the other version.
- **Fix:** a tab without unsaved text is reloaded from disk before the edit is checked; if the tab has unsaved text the edit is refused with `conflict`. The disk is checked again after the recovery copy is saved (`mcp/handler.ts`).
- **Status:** fixed (build 298). Checked in a macOS 27.2.1 VM.

### BUG-067 — A waiting draft is replaced by new typing in the same note

- **Feature / test case:** Recovery, found in the VM check of BUG-065
- **Severity:** Major
- **Environment:** build 297 and earlier
- **Steps to reproduce:**
  1. Leave unsaved text in a note and relaunch, so the recovery strip shows the draft.
  2. Without clicking Review, open the note, type and wait 2 s (or save it).
- **Expected:** The older draft can still be reviewed.
- **Actual:** It was gone; the new draft was stored under the same id (from the file path), and saving cleared that id.
- **Fix:** a page overwrites or clears only drafts it wrote, restored or received with a moved tab (`ownDrafts` in `recovery.ts`). Any other draft under the id gets an id of its own first (`set_aside_draft_at` in `recovery.rs`).
- **Status:** fixed (build 298). Checked in a macOS 27.2.1 VM.

### BUG-068 — No copy of a file version replaced by a save

- **Feature / test case:** Save, Recovery ▸ Review ▸ Use draft
- **Severity:** Minor (the person chooses to replace it, after a question or a comparison)
- **Environment:** build 298 and earlier
- **Steps to reproduce:**
  1. Leave unsaved text in a note and change its file in another app.
  2. Save and choose Overwrite; or restore the draft with Use draft, then save.
- **Expected:** Version History holds the other app's version, as it does for PDFs.
- **Actual:** Only BugText's own saved text was in the history.
- **Fix:** before writing, `keepReplacedFile` in `recovery.ts` compares the file with the text the tab last loaded or saved and stores an unknown version as "Before overwrite". A copy that cannot be stored stops the save. Save As onto another file is not covered: macOS asks about that file itself.
- **Status:** fixed (build 299). Checked in a macOS 27.2.1 VM.

### BUG-069 — Window buttons cover the draft comparison's title

- **Feature / test case:** Recovery ▸ Review ▸ Compare
- **Severity:** Cosmetic
- **Environment:** build 298 and earlier, macOS
- **Expected:** The left title ("On disk") is readable.
- **Actual:** The red, yellow and green buttons sat on top of it.
- **Cause:** this comparison covers the whole window, including the title row the app draws under the buttons.
- **Fix:** the left heading starts after the buttons (`styles.css`).
- **Status:** fixed (build 299). Checked in a macOS 27.2.1 VM.

### BUG-070 — Two questions about one changed file

- **Feature / test case:** Save, external file changes
- **Severity:** Major
- **Environment:** build 298, macOS 27.2.1 VM
- **Steps to reproduce:**
  1. Type in a note, change its file in another app, press ⌘S and choose Overwrite. Type on.
  2. Or: with "File changed on disk" open, press ⌘S, then choose Reload.
- **Expected:** One question, and the answer holds.
- **Actual:** 1: a "File changed on disk" question appeared over the saved note and took the typing (3 of 3). 2: "Overwrite external changes?" followed, for the text from before the reload.
- **Cause:** closing a dialog gives the window focus, which starts a reload check. The check did not wait for the save that was still writing, and a save did not wait for an open check.
- **Fix:** `checkActiveForExternalChange` takes its turn in the same per-file queue as saves. A save that waited writes nothing if the tab is clean by then (`alreadySettled` in `save-binding.ts`).
- **Status:** fixed (build 299). Checked in a macOS 27.2.1 VM: typing arrived after Overwrite in 6 of 6 tries; ⌘S then Reload left the file alone; ⌘S then Keep mine asked about Overwrite next.

### BUG-071 to BUG-076 — Leftovers of earlier reviews

- **Found:** listed as "deferred minors" or "backlog" in `docs/plans/{review-queue,capture,recipes,import}/results.md` and the S4 results; checked against the code on 2026-12-22 and each reproduced by a failing test, except BUG-072 and the wiring of BUG-073, which are in `main.ts`.
- **BUG-071:** the write hook looked up one open folder for a path (`before_write` now returns one ticket per open folder); `still_gone` looks twice, 100 ms apart, before a record is dropped; an empty first listing is not a baseline while the folder holds notes; `review_unexpect` takes a hint back; snapshots carry `seq`.
- **BUG-072:** capture reads the target through `read_file` with `folder`, which refuses a path that leaves it. The Notes count is read again after any note changes.
- **BUG-073:** `createPalette` takes `blocked`; `main.ts` passes the check in `sheet-open.ts`, which knows every sheet (some have no `aria-modal`).
- **BUG-074, BUG-075, BUG-076:** see the changelog lines and the tests in `recipes-*.test.ts`, `import-*.test.ts` and `connections.test.ts`.
- **Status:** fixed (unreleased).

### BUG-078 — Writes through a link that leads nowhere

- **Found:** 2026-12-22, reading the write commands for save-path checks. `Path::exists` is false for a dangling link, and `fs::write` and `fs::copy` follow it.
- **Fix:** `taken` in `files.rs` looks at the name itself, for create, rename, duplicate and copy. The path check also refuses a path that still holds a link. Test: `a_link_to_nowhere_counts_as_an_existing_name`.
- **Status:** fixed (build 302).

### BUG-079 — Wrong MCP error when BugText closes at the moment of connecting

- **Found:** 2026-12-22, by repeating the Rust tests until the one that failed now and then was caught (1 of 51 runs).
- **Cause:** macOS answers `EINVAL` when a time limit is set on a socket whose other side has closed. The bridge took that for a general failure.
- **Fix:** `with_timeouts` in `mcp_bridge.rs` treats it as a hang-up before anything was sent: tried once more, then "isn't running". Test: `closed_right_after_connecting_says_not_running`.
- **Status:** fixed (build 303).

### BUG-080 — Task checkboxes wrong in PDF exports

- **Found:** 2026-12-22, exporting a test note from build 303 in a VM; the same on the Mac.
- **Cause:** tasks were written as ☐ / ☑. Typst finds no font with ☐ on macOS and falls back to LastResort; ☑ came from the emoji font.
- **Fix:** for PDF, `staticTaskMarks` in `preview-tasks.ts` draws the box as a small inline SVG picture that scales with the text. Word and image exports keep the characters. Tests: `preview-tasks.test.ts`, `document-export-file.test.ts`.
- **Status:** fixed (build 304).

### BUG-081 — A path that starts BugText is not counted as chosen

- **Found:** 2026-12-24, committing in a folder opened with `open -a` on a closed app, in a VM. In builds 301 to 304; the question appears since 302.
- **Cause:** macOS hands the path over before `setup` runs `path_grants::init`, and `chosen` did nothing without a list.
- **Fix:** the list is one state, `List` in `path_grants.rs` (`Waiting | Ready`): choices made while waiting are added when it loads. Until then every write is still refused. Tests: `a_path_that_starts_the_app_is_on_the_list_once_it_loads`, `a_path_that_starts_the_app_joins_the_saved_list`.
- **Status:** fixed (build 305).

### BUG-082 — The app carries another build's number

- **Found:** 2026-12-24. Building 305 stopped with "`BUGTEXT_IDENTIFIER` not defined"; About in the shipped 304 then showed 295 (its Info.plist says 304). Builds 296 to 303 were not checked and are probably wrong the same way.
- **Cause:** `build.rs` found `tauri.conf.json` through `env!("CARGO_MANIFEST_DIR")`, fixed when the script is compiled. A test checkout under `/private/tmp` had shared the target folder, cargo reused its compiled script, and that read the other checkout's config. Once that folder was deleted, nothing was set.
- **Fix:** `build.rs` asks for the folder when it runs, and stops the build when the config, the identifier or the build number is missing. Checked in About in the VM.
- **Status:** fixed (build 305).

### BUG-083 — Dragging an action never changes the order

- **Found:** 2026-12-24, dragging a row in Settings ▸ AI ▸ Actions in a VM. As old as the page; its tests sent the drop event by hand, so they passed.
- **Cause:** the rows used HTML5 drag and drop. On macOS Tauri takes the drop of a native drag session, so the page never gets it (the Explorer already avoids this).
- **Fix:** `settings-screen/row-drag.ts` drags rows with pointer events. The tests now go through the same events. Checked in a VM, up and down.
- **Status:** fixed (build 306).

### BUG-084 — Typing in Reading view edits the hidden note

- **Found:** 2026-12-24, taking guide screenshots with build 306 in a VM. Click in a Markdown note, click **Read**, type: the word count grows and the status says Unsaved, while nothing shows a cursor. A chat question typed after clicking **AI assistant** went into the note the same way, its letters in reverse order.
- **Cause:** WebKit types wherever the text selection is. Clicking **Read** moves the focus to the page body but leaves the selection in the editor, and changing the view only hides the editor with CSS. Seen with a probe in the real app: focus on `BODY`, selection in the editor; clearing the selection stopped the typing. `focus()` in `windowview.ts` also always chose the editor. The project overview, table view and graph hide the editor the same way.
- **Fix:** `moveFocusWithEditor` takes the selection and the focus out when the editor hides and gives the keyboard back when it returns, unless it went elsewhere (the chat, for example). A first fix that moved only the focus passed its unit tests and failed in the VM. `focusContent` focuses the reading pane when the editor is hidden. Tests: `windowview-focus.test.ts`. Checked in a VM: Read, chat, overview, graph, and ⌘P there and back.
- **Status:** fixed (build 307).

### BUG-085 — The Pages panel header does not fit

- **Found:** 2026-12-24, a one-page PDF in a 1,200 pt wide window, build 306. **Organize…** overflowed the right edge of the panel and × was on its own row.
- **Cause:** the header had four parts in a three-column grid, in a panel 154 px wide.
- **Fix:** title, page count and × share the first row; **Organize…** has the full width below. Test: `css-layout-rules.test.ts`.
- **Status:** fixed (build 307).

### BUG-086 — Settings is blank in a Simple window with no document

- **Found:** 2026-12-24, build 307. Open BugText with no document and click the gear: the area below the title bar is empty. With a note open Settings appears.
- **Cause:** `body.simple-empty .workbench { visibility: hidden }` hid the empty editor behind the start screen, and the Settings page and its navigation are inside the workbench. Since Simple windows were added (build 296).
- **Fix:** the start screen hides `#editorarea` only. Test: `simple-window-layout.test.ts`, which loads the real page and stylesheets.
- **Status:** fixed (build 308).

### BUG-087 — AI answers are hidden in a Simple window

- **Found:** 2026-12-24, build 307. ⌘K ▸ **AI: New chat** in a Simple window shows nothing.
- **Cause:** `simple-window.css` always hid `#ai-panel`, but New chat, the quick actions and the user's own actions all answer in that panel, so a run could finish unseen.
- **Fix:** the panel shows beside the document while an AI command has it open, and closes with ×. It starts closed in every Simple window (`startingUi`), as the window-modes spec wants no lasting AI panel there. Test: `simple-window-layout.test.ts`.
- **Status:** fixed (build 308).

### BUG-088 — The AI panel is empty after a restart

- **Found:** 2026-12-24, checking build 308 in a VM; build 307 does the same. Open a folder, open the AI panel, quit, start BugText again.
- **Cause:** restoring the window set `ui.aiVisible`, but only `setAIVisible` created the panel. The startup line meant to do it ran before the saved state was read.
- **Fix:** `applyAIVisibility` creates the panel the first time it shows, so a visible panel always has its content. `main.ts` startup has no unit test; checked in a VM before and after.
- **Status:** fixed (build 308).

### BUG-089 — Decision summaries show Markdown marks

- **Found:** 2026-12-25, taking guide screenshots with build 311 in a VM. A decision note whose first paragraph has bold text shows `Use **TableNow** for online bookings…` under Decisions. Older builds do the same.
- **Cause:** `src/overview/view.ts` cleans task text with `taskLabel`, but showed the decision's `summary` as written.
- **Fix:** `overview/model.ts` also makes `summaryText`, the words the Markdown parser reads from the paragraph, before the 200-character cut. Copy as Markdown still uses `summary`. Tests: `overview-model.test.ts`, `overview-view.test.ts`.
- **Status:** fixed (unreleased).

### BUG-090 — "All images found" with a missing `../` picture

- **Found:** 2026-12-25, preparing Combine Notes. A note with `![](../images/no.png)` and no such file: the export sheet says all images are found, and Pandoc leaves the picture out.
- **Cause:** `missingImages` in `src/export/checks.ts` skipped every path with `..` instead of checking it.
- **Fix:** `picturePath` follows `../` from the note's folder and the file is checked like any other. Test: `combine.test.ts`.
- **Status:** fixed (unreleased).
