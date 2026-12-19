# BugText manual test cases

Cases to run on a release build in a macOS VM (see CLAUDE.md, "App tests run in OSMates VMs").
Fixture: a folder with a note with front matter, a callout, Mermaid, tasks and a table; two
files with the same name in different folders; a very long file name; a file name with markup.

## Workbench (2026-12-18)

| # | Steps | Expected |
|---|-------|----------|
| W1 | Open a folder. | 48 px title row: Files toggle, folder name, "Search files or commands ⌘K", Settings. Traffic lights centred in the row. Sidebar has labeled items with ⌘K and ⇧⌘F hints. |
| W2 | Click Files in the title row twice. | Sidebar hides, then comes back; button shows pressed while visible. |
| W3 | ⌘K, type a word that is in notes. | Files, Commands and Text sections; text hits show `path:line` with the word highlighted. |
| W4 | In the palette press Tab. | Filter moves All, Files, Commands, Text. Tab while the filter row is hidden (Second file picker) does nothing. |
| W5 | Pick a text hit. | Note opens at the line with the match selected. Change the line first (saved on disk, or only edited in the open tab), then pick: toast "This result changed since the search". |
| W6 | Pick Find in Folder "…". | Search panel opens with the query and runs it; a running panel search is not cancelled by palette typing. |
| W7 | Escape in the palette. | Closes; focus returns to where it was. |
| W8 | Main toolbar: Single, Read, Preview. | Each mode shows; Preview shows a 7 px grip between editor and preview; preview text column about 800 px. |
| W9 | Tab to the grip (or click it), press ←/→, Home, End, Return. | Ratio steps by 3 %, goes to 20/80 %, Return resets to 50 %. Double-click also resets. |
| W10 | Second file, pick an open tab, then a folder file. | Opens in Sub; an open tab moves rather than duplicates; Main in Preview switches to Single. |
| W11 | Second file on a file that cannot be read. | Toast "Could not open that file"; no empty Sub left behind. |
| W12 | Resize the window to about 1000 pt, then about 760 pt. | ≤1100: labels shorten, Settings icon-only. ≤850: sidebar overlays the panes. |
| W13 | Leave recovery drafts, relaunch. | "N drafts · Review" chip in the title row; resolving the review hides it. |
| W14 | ⌘, | Settings header: Back (names the tab), title, category row, search. Page centred, max 1150 px. |
| W15 | Settings ▸ AI. | Sub-page list (Use for … MCP server) on the left; hidden on other pages and while searching. |
| W16 | Settings search "sub editor", pick a result. | Two results (font and size, General); the page opens and scrolls to the font matrix. |
| W17 | Settings ▸ General font matrix: change each font (a listed one and a Custom… name) and size, then close Settings. | Each applies to its own surface; line numbers stay level with their lines. Reset restores the default size; pick System to restore the font. |
| W18 | Esc in a settings text field; Esc while recording a shortcut; ⌘[. | Esc in a field does not leave; recording blocks Esc and ⌘[; otherwise both leave and restore tabs, cursor and split. |
| W19 | Theme Workbench, then a light theme. | Workbench: #101727 editor, #192238 panels, #94bdff accent. Light theme stays readable in title row, sidebar and settings. |
