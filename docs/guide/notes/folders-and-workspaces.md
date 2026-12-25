---
title: Folders, windows and workspaces
summary: Work in a folder of notes, split the window, open more windows, and save layouts as workspaces.
---

Open a loose file in a **Simple** window to read or edit it. **Continue** lists up to three recent files. Open a folder in a **Workspace** window for the Explorer, folder search, and Main/Sub panes. A named workspace remembers its folder, tabs and layout.

Files open in Simple by default. To send new files to the current document window, choose **Open files in the active window** under **Settings → General → Windows and startup**.

## When to use it

- You keep notes for several projects and switch between them.
- You want two notes side by side, or a note and a PDF.
- You want to come back to exactly the tabs you had open last week.

## How to use it

### The Explorer

- **File** ▸ **Open Folder…** (<kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>O</kbd>) shows a folder in the Explorer. <kbd>⌘</kbd> <kbd>B</kbd> shows or hides it.
- Right-click a file for **Open to the Side**, **Reveal in Finder**, **Select for Compare** then **Compare with Selected** on a second file (a side-by-side difference), **Add File to Chat**, **Copy Path**, **Rename**, **Duplicate** and **Delete** (moves to the Trash).
- Drag a file or folder onto another folder to move it there.
- Drop files from Finder onto a folder to copy them in. Drop them onto an open note pane to open them instead.
- The Explorer's **⋯** menu can hide names that start with a dot.

When you rename or move a note that other notes link to, BugText offers to update those links. See [Links, bookmarks and graph](links-and-graph.md).

### Split a window

The **Toggle Sub window** button in the window toolbar adds a second pane, called Sub, beside the Main one. Each pane has its own tabs and view mode. Right-click a tab to split it to the right or move it between panes, pin it, or close others.

To read two notes side by side, click **Second file** in Main's toolbar and pick a note: open tabs come first, then the folder's files. It opens in Sub (moved there if it was already open in Main), and Main switches to the editor if it showed a preview.

Each pane's toolbar switches between **Edit**, **Read** and **Split** (editor and preview side by side). While split, **Synced** scrolls the preview with the editor; click it to turn that off. In a narrow pane, controls that do not fit move into **More**. The bar between two panes can be dragged, or clicked (or reached with <kbd>Tab</kbd>) and moved with the arrow keys; double-click it or press <kbd>Return</kbd> to put it back in the middle.

The **Files** button at the top left shows or hides the sidebar. In a narrow window the sidebar opens over the notes instead of beside them.

### More windows

**File** ▸ **New Window** (<kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>N</kbd>), or right-click BugText in the Dock, opens a fresh Simple window. **Window** ▸ **Move to Left Half** and **Move to Right Half** tile it on the current screen.

Each window is named after its file and folder, for example `Project plan.md — Cafe Website`, so the Dock and the **Window** menu tell windows apart. Right-clicking BugText in the Dock also lists your recent folders: choosing one brings forward the window that has it open, or opens it in a new window.

### Workspaces

1. Arrange a window the way you like it: folder, tabs, split.
2. Choose **File** ▸ **Workspaces** ▸ **Save Workspace As…** and give it a name. From then on its layout updates as you work.
3. **Switch Workspace…** (<kbd>⌃</kbd> <kbd>⌘</kbd> <kbd>O</kbd>) lists pinned workspaces, saved workspaces and recent folders. <kbd>⌘</kbd> <kbd>Return</kbd> opens the choice in a new window.
4. **Close Workspace** closes it and its tabs.

Pinned workspaces also appear in the Dock menu. If files a workspace remembers have gone missing, a strip at the top says so. **Settings → General → Windows and startup** controls which windows reopen on a regular launch. Opening a file or folder directly starts with the requested items. Unsaved drafts are available from **File → Recover Unsaved Documents…**.

Use **Open Beside…** in a Simple tab’s More menu or context menu to move the tab into a Workspace’s Sub pane, or into Main when the Workspace has no document open. **Move to Workspace…** puts it in Main. **Move to Simple Window…** returns it to a Simple window. A move keeps the file at its current path and retains unsaved text. The editor’s undo history resets.

If no Workspace is open, click **Choose Folder…** in the same sheet, pick the project folder, and check the destination before the tab moves. Cancelling at any point leaves the tab where it was, and a move that fails offers **Retry**.

### Move around

- **Go Back** and **Go Forward** (<kbd>⌃</kbd> <kbd>⌘</kbd> <kbd>←</kbd> / <kbd>→</kbd>) step through the notes you visited in this window.
- BugText reopens each note at the line, scroll position and PDF page where you left it.

## What it will not do

- Dropping files never overwrites a file that already exists.
- Deleting from the Explorer moves files to the Trash; it does not erase them.
- Hiding dot files changes only what the Explorer shows. Search and the MCP server still see them.

## Next steps

- [Search and replace](search-and-replace.md)
- [Links, bookmarks and graph](links-and-graph.md)
- [History, recovery and Git](history-and-git.md)
