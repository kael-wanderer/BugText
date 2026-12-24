---
title: Quick actions and your own actions
summary: Proofread or rewrite in one step, and save the prompts and repeated jobs you use often as your own actions.
---

Some AI jobs come up every day. Quick actions do the common ones in one step, and your own actions save the prompts you keep retyping, or whole jobs: which notes to read, what to ask, and where the answer goes.

## When to use it

- You want to proofread or tighten a paragraph without opening the chat.
- You keep typing the same instruction, such as "turn this into a client email".
- Every Friday you summarise the week's notes into a review.

## How to use it

### Quick actions

Select text (or nothing, for the whole note), then run **AI: Proofread**, **AI: Rewrite**, **AI: Summarize** or **AI: Generate outline** from <kbd>⌘</kbd> <kbd>K</kbd>, the editor's right-click AI menu, or the panel bar. Point at a button in the panel bar to see what it will send and to which engine, for example the selected text and its length. If the selection or the note changes before it runs, the action stops instead of sending something else.

- **Proofread** and **Rewrite** show the change as a difference. Nothing changes until you accept it.
- **Summarize** and **Generate outline** answer in the chat, with **Copy** and **Insert at cursor**.

Each one can have its own engine, or be switched off, in Settings ▸ AI ▸ **Use for**.

### Your own actions

In Settings ▸ AI ▸ **Actions**, click **New action**, or choose a ready-made one under **Start from…** and adapt it. An action has:

- **Instruction**: what to ask.
- **Reads**: the selection (else the whole note), the whole note, or **Chosen notes and tasks…**.
- **Result**: an edit shown as a difference first, an answer in the chat, a note, or the current note's properties.
- **Engine**: the same as Chat, or its own.

Run an action from <kbd>⌘</kbd> <kbd>K</kbd>: type `AI:` and its name. **AI: Actions…** lists them all. In Settings, an action you are still editing stays as you left it while you look at other pages. If the actions file changed meanwhile, you can compare the two versions before you save. Actions on the selection or the whole note are also in the editor's AI menu and, if you want, the panel bar.

### Actions that ask first

An action that reads chosen notes, or puts its result in a note or in properties, is marked **Asks first**.

- **Inputs** can be the current note, selected files, notes in a folder (with a pattern such as `meetings/*.md`), a saved view, notes changed in the last N days, or tasks completed in the last N days. Up to 200 notes.
- **Output path** can hold a pattern, such as `reviews/{{week}}.md` (also `{{date}}` and `{{title}}`).

When you run one:

1. A sheet shows exactly which notes will be sent and where the result will go. It also says how many notes were left out and how much text was cut, if any. Nothing is sent until you click **Run**.
2. If the result goes to a note that already exists, you see the difference. Click **Accept** to write it.

**AI: Actions…** also shows how many of its sources changed since the last run.

## What it will not do

- An action on the selection or the note sends only that text, never the rest of the folder.
- An action that asks first sends nothing until you have seen what will be sent, and changes no existing note until you accept the difference.
- Notes matching **Never send to AI** are never included, even when an action's inputs match them.

## Next steps

- [Chat with your notes](chat.md)
- [Set up AI](set-up-ai.md)
