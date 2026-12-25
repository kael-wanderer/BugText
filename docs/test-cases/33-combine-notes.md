# Combine notes

File ▸ Export ▸ Combine Notes…: several notes of the open folder as one PDF or Word file
(spec `docs/specs/combine-notes.html`). Run in a VM with Pandoc and Typst installed.

Pre-req: a folder with a copy of `docs/guide` and a sub-folder `demo` with `a/one.md`, `b/two.md`
and `b/three.md`: links between them, `a/image.png` and `b/image.png` with different pictures, a
picture linked with `../`, one missing picture, footnotes and a Vietnamese heading.

### COMB-01 — Ways in

- Steps: File ▸ Export ▸ Combine Notes…; the Export menu in the sidebar with and without an open note; ⌘K "Combine Notes"; right-click a folder ▸ Combine Notes…. Look at a Simple window.
- Expected: Each opens the sheet. From a folder the list holds its notes as the Explorer lists them, else the note in front. A Simple window does not offer it in the Export menu or ⌘K; from the menu bar it says to open a folder.
- Status: [x] Pass 2026-12-25, debug build in a VM. Not looked at there: the Export menu without an open note, and a Simple window's Export menu and ⌘K.

### COMB-02 — Order

- Steps: Drag a row up and down. Use the arrows on a row. Focus a row, press ↓, then ⌥↑ and ⌥↓, then ⌫.
- Expected: The row moves to the line shown while dragging; numbers follow. Focus stays on the moved row. Escape closes the sheet.
- Status: [x] Pass 2026-12-25, debug build in a VM.

### COMB-03 — Add linked notes and Copy as links

- Steps: Combine three notes, Copy as links, paste into a new note in the same folder and save. Combine that note ▸ Add linked notes.
- Expected: The same three chapters in the same order; the note with the list is not a chapter.
- Status: [x] Pass 2026-12-25, debug build in a VM.

### COMB-04 — Checks

- Steps: Combine the demo notes. Remove a note others link to. Make a note unreadable (`chmod 000`) and Check again.
- Expected: The missing picture is named and does not block; left-out links are counted; the unreadable note is named on its row and Export… is off until it is removed.
- Status: [x] Pass 2026-12-25, debug build in a VM.

### COMB-05 — PDF and Word

- Steps: Export the guide folder as PDF with Report and Contents page Chapters, then as Word. Click links in both files. Open the sheet again.
- Expected: Contents page, a new page per chapter, links go to the right chapter or heading, both `image.png` pictures are right, footnotes stay in their chapter. The last format, preset and contents page are chosen. The notes are unchanged on disk.
- Status: [x] Pass 2026-12-25, debug build in a VM. Links checked by reading the files, not by clicking.

### COMB-06 — Failure

- Steps: Put text in a file named `bad.png`, use it in a note and export as PDF over an existing file.
- Expected: The sheet stays open with the list and the reason; the old file is unchanged.
- Status: [x] Pass 2026-12-25, debug build in a VM.
