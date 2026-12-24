// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DEFAULT_AI_SETTINGS } from "../ai/aisettings";
import { createAIPanel as buildPanel, type AIPanelDeps, type AIPanel } from "../ai/panel";
import { listConversations, readConversation, writeConversation } from "../ai/conversations";
import { streamChat } from "../ai/client";
import { captureFolderState, type FolderScan } from "../ai/run-summary";
vi.mock("../ai/client", () => ({
  streamChat: vi.fn(async (_row, _settings, _messages, onChunk) =>
    onChunk("reply"),
  ),
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn() }));
vi.mock("../ai/workspace-index", () => ({
  createWorkspaceIndex: () => ({
    query: vi.fn().mockResolvedValue([]),
    queryScored: vi.fn().mockResolvedValue([]),
    reset: vi.fn(),
    onFileChanged: vi.fn(),
    onFileRemoved: vi.fn(),
  }),
}));
vi.mock("../ai/edit-review", () => ({ showDiff: vi.fn() }));
vi.mock("../ai/run-summary", async () => ({
  ...(await vi.importActual("../ai/run-summary")),
  captureFolderState: vi.fn().mockResolvedValue(scan({})),
}));
vi.mock("../ai/conversations", async () => ({
  ...(await vi.importActual("../ai/conversations")),
  listConversations: vi.fn(async () => []),
  readConversation: vi.fn(),
  writeConversation: vi.fn(async () => {}),
}));
vi.mock("@tauri-apps/api/event", () => ({ emit: vi.fn(async () => {}), listen: vi.fn(async () => () => {}) }));
function scan(files: Record<string, number>, over: Partial<FolderScan> = {}): FolderScan {
  return {
    state: new Map(Object.entries(files).map(([path, mtimeMs]) => [path, { mtimeMs, size: 1 }])),
    failed: new Set(), listed: true, complete: true, ...over,
  };
}
const panels: AIPanel[] = [];
function createAIPanel(...args: Parameters<typeof buildPanel>) { const panel = buildPanel(...args); panels.push(panel); return panel; }
afterEach(() => { panels.splice(0).forEach(panel => panel.destroy()); });
let deps: AIPanelDeps;
let root: HTMLElement;
beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  vi.mocked(listConversations).mockResolvedValue([]);
  vi.mocked(readConversation).mockReset();
  vi.mocked(captureFolderState).mockReset().mockResolvedValue(scan({}));
  const settings = structuredClone(DEFAULT_AI_SETTINGS);
  settings.uses.chat = {
    engine: { kind: "cli", tool: "claude" },
    model: "sonnet",
    effort: "",
  };
  deps = {
    workspaceIndex: {
      chunkCount: 0,
      query: vi.fn().mockResolvedValue([]),
      queryScored: vi.fn().mockResolvedValue([]),
      reset: vi.fn(),
      onFileChanged: vi.fn(),
      onFileRemoved: vi.fn(),
    },
    getSettings: () => settings,
    onSettingsChange: vi.fn((next) => Object.assign(settings, next)),
    getClis: () => [
      {
        tool: "claude",
        found: true,
        path: "claude",
        version: "1",
        accounts: [],
        models: [],
      },
    ],
    getModelsCache: () => ({}),
    guard: { tabsInFolder: () => [], snapshot: vi.fn(), checkTab: vi.fn() },
    onNewNote: vi.fn(),
    onOpenNote: vi.fn(),
    getDoc: () => ({
      text: "doc",
      selection: "",
      windowId: "main",
      tabId: "t1",
      from: 0,
      to: 0,
      path: null,
    }),
    lookupTabText: () => "doc",
    applyEditTo: vi.fn(),
    onInsert: vi.fn(),
    onOpenChangedFile: vi.fn(),
    onClose: vi.fn(),
    getSendAccelerator: () => "Mod+Enter",
    getWorkingDir: () => "/notes",
    getFileList: () => [],
    getWorkspaceContext: () => ({ k: 5 }),
    historyKey: "test-chat",
  };
  root = document.createElement("aside");
  const body = document.createElement("div");
  body.className = "ai-body";
  const close = document.createElement("button");
  close.className = "ai-close";
  const header = document.createElement("div");
  header.className = "ai-header";
  const title = document.createElement("strong");
  title.textContent = "Chat";
  header.append(title, close);
  root.append(header, body);
});
function send() {
  const input = root.querySelector(".ai-input") as HTMLTextAreaElement;
  input.value = "hello";
  root.querySelector<HTMLButtonElement>(".ai-send")!.click();
}
it("shows Chat only and grouped engines", () => {
  createAIPanel(root, deps);
  expect(
    root.querySelector(".ai-header")!.querySelector(".ai-chat-picker"),
  ).not.toBeNull();
  expect(root.textContent).not.toContain("Runs");
  expect(root.textContent).not.toContain("Agent Console");
  expect(
    Array.from(root.querySelectorAll("optgroup")).map((g) =>
      g.getAttribute("label"),
    ),
  ).toEqual(["Connections", "Coding agents"]);
});
it("runs CLI with the folder and saves reply as a note", async () => {
  createAIPanel(root, deps);
  send();
  await vi.waitFor(() => expect(streamChat).toHaveBeenCalled());
  expect(streamChat).toHaveBeenCalledWith(
    expect.anything(),
    expect.anything(),
    expect.anything(),
    expect.any(Function),
    expect.objectContaining({ write: true, folder: "/notes" }),
  );
  await vi.waitFor(() =>
    expect(root.textContent).toContain("Save as new note"),
  );
  Array.from(root.querySelectorAll("button"))
    .find((b) => b.textContent === "Save as new note")!
    .click();
  expect(deps.onNewNote).toHaveBeenCalledWith("reply");
});
it("runs without write permission when no folder is open", async () => {
  deps.getWorkingDir = () => null;
  createAIPanel(root, deps);
  send();
  await vi.waitFor(() => expect(streamChat).toHaveBeenCalled());
  expect(streamChat).toHaveBeenCalledWith(
    expect.anything(),
    expect.anything(),
    expect.anything(),
    expect.any(Function),
    expect.objectContaining({ write: false, folder: null }),
  );
  await vi.waitFor(() =>
    expect(root.textContent).toContain(
      "Open a folder to let agents write files.",
    ),
  );
});
it("renders changed file names as text", async () => {
  vi.mocked(captureFolderState)
    .mockResolvedValueOnce(scan({}))
    .mockResolvedValueOnce(scan({ "<img onerror>.md": 1, "b.md": 1 }));
  createAIPanel(root, deps);
  send();
  await vi.waitFor(() => expect(root.textContent).toContain("Changed 2 files"));
  expect(root.textContent).toContain("<img onerror>.md");
  expect(root.querySelector("img")).toBeNull();
});
function cardText(): string { return root.querySelector(".ai-run-summary")?.textContent ?? ""; }
it("says the list may be incomplete when the scan was incomplete, instead of 'nothing changed'", async () => {
  vi.mocked(captureFolderState)
    .mockResolvedValueOnce(scan({ "a.md": 1 }))
    .mockResolvedValueOnce(scan({}, { listed: false, complete: false }));
  createAIPanel(root, deps);
  send();
  await vi.waitFor(() => expect(root.querySelector(".ai-run-summary")).not.toBeNull());
  expect(cardText()).toContain("Couldn't check every file in the folder, so this list may be incomplete");
  expect(cardText()).not.toContain("Changed");
  expect(root.querySelector(".ai-run-file")).toBeNull();
});
it("keeps the incomplete notice next to the files it did find", async () => {
  vi.mocked(captureFolderState)
    .mockResolvedValueOnce(scan({}))
    .mockResolvedValueOnce(scan({ "b.md": 1 }, { failed: new Set(["x"]), complete: false }));
  createAIPanel(root, deps);
  send();
  await vi.waitFor(() => expect(cardText()).toContain("Changed 1 file"));
  expect(cardText()).toContain("may be incomplete");
});
it("lists deleted files and marks files the review queue does not track", async () => {
  vi.mocked(captureFolderState)
    .mockResolvedValueOnce(scan({ "gone.md": 1, "x.txt": 1 }))
    .mockResolvedValueOnce(scan({ "x.txt": 2, "new.md": 1, "new.csv": 1 }));
  createAIPanel(root, deps);
  send();
  await vi.waitFor(() => expect(cardText()).toContain("Changed 4 files"));
  const rows = [...root.querySelectorAll(".ai-run-file")].map(r => r.textContent);
  expect(rows).toContain("− gone.md");
  expect(rows.find(r => r?.includes("x.txt"))).toContain("not in review queue");
  expect(rows.find(r => r?.includes("new.csv"))).toContain("not in review queue");
  expect(rows.find(r => r?.includes("new.md"))).not.toContain("not in review queue");
  expect(cardText()).toContain("Check files marked");
});
it("labels the run link Open review queue", async () => {
  deps.onReviewChanges = vi.fn();
  deps.reviewQueued = () => 1;
  vi.mocked(captureFolderState)
    .mockResolvedValueOnce(scan({}))
    .mockResolvedValueOnce(scan({ "a.md": 1 }));
  createAIPanel(root, deps);
  send();
  await vi.waitFor(() => expect(root.querySelector(".ai-run-review")).not.toBeNull());
  expect(root.querySelector(".ai-run-review")?.textContent).toBe("Open review queue");
});
it("preserves the input when settings render again", () => {
  const panel = createAIPanel(root, deps);
  const input = root.querySelector(".ai-input") as HTMLTextAreaElement;
  input.value = "draft";
  panel.render();
  expect(root.querySelector(".ai-input")).toBe(input);
  expect(input.value).toBe("draft");
});

it("keeps Pi answer-only even with an open folder", async () => {
  deps.getSettings().uses.chat = {
    engine: { kind: "cli", tool: "pi" },
    model: "",
    effort: "",
  };
  createAIPanel(root, deps);
  send();
  await vi.waitFor(() => expect(streamChat).toHaveBeenCalled());
  expect(streamChat).toHaveBeenCalledWith(
    expect.anything(),
    expect.anything(),
    expect.anything(),
    expect.any(Function),
    expect.objectContaining({ write: false, folder: null }),
  );
  expect(captureFolderState).not.toHaveBeenCalled();
});
it("checks changed open files after a cancelled run", async () => {
  const check = vi.fn();
  deps.guard = {
    tabsInFolder: () => [{ path: "/notes/a.md", text: "dirty", dirty: true }],
    snapshot: vi.fn(),
    checkTab: check,
  };
  vi.mocked(captureFolderState)
    .mockResolvedValueOnce(scan({}))
    .mockResolvedValueOnce(scan({ "a.md": 1 }));
  vi.mocked(streamChat).mockRejectedValueOnce(
    new DOMException("cancelled", "AbortError"),
  );
  createAIPanel(root, deps);
  send();
  await vi.waitFor(() => expect(check).toHaveBeenCalledWith("/notes/a.md"));
  expect(root.textContent).toContain("Changed 1 file");
  expect(root.textContent).toContain("Reply cancelled.");
});

it("inlines outside-folder CLI attachments instead of passing their paths", async () => {
  const panel = createAIPanel(root, deps);
  const { invoke } = await import("@tauri-apps/api/core");
  vi.mocked(invoke).mockResolvedValue("private attachment text");
  panel.addAttachments(["/outside/private.md"]);
  send();
  await vi.waitFor(() => expect(streamChat).toHaveBeenCalled());
  const [, , messages, , options] = vi.mocked(streamChat).mock.calls[vi.mocked(streamChat).mock.calls.length - 1];
  expect(JSON.stringify(messages)).toContain("private attachment text");
  expect(options.attachmentPaths).toEqual([]);
});

it("loads the active saved chat and saves replies in its folder", async () => {
  const value = { version: 1 as const, id: "saved", title: "Saved chat", updatedAt: 1, messages: [{ role: "user" as const, text: "Previous question", time: 1 }] };
  vi.mocked(listConversations).mockImplementation(async folder => folder === "/notes" ? [value] : []);
  vi.mocked(readConversation).mockResolvedValue(value);
  const panel = createAIPanel(root, deps);
  await vi.waitFor(() => expect(root.textContent).toContain("Previous question"));
  send();
  await vi.waitFor(() => expect(writeConversation).toHaveBeenCalledWith("/notes", expect.objectContaining({ id: "saved", messages: expect.arrayContaining([expect.objectContaining({ text: "reply" })]) })));
  expect(localStorage.getItem("test-chat")).toBeNull();
  await vi.waitFor(() => expect(root.textContent).toContain("Save as new note"));
  panel.newChat();
  await vi.waitFor(() => expect(root.querySelector(".ai-messages")!.textContent).toBe(""));
});

it("persists an Answer action in the active named conversation", async () => {
  const panel = createAIPanel(root, deps);
  await panel.runAction({ id: "custom", name: "Extract", instruction: "Extract tasks", input: "note", result: "answer", engine: null, panel: true }, {
    getSettings: deps.getSettings, getClis: deps.getClis, getDoc: deps.getDoc,
    reviewEdit: vi.fn(), appendBubble: panel.appendBubble, getWorkingDir: deps.getWorkingDir,
    makeAbort: () => new AbortController(),
  });
  expect(writeConversation).toHaveBeenCalledWith("/notes", expect.objectContaining({ messages: expect.arrayContaining([
    expect.objectContaining({ role: "user", text: "▸ Extract · on note" }),
    expect.objectContaining({ role: "assistant", text: "reply", engine: expect.any(String) }),
  ]) }));
  expect(root.querySelector(".ai-reply-meta")?.textContent).toMatch(/ · \d+\.\ds$/);
});

it("shows Cancel while an Answer action runs, and Send again after", async () => {
  let release!: () => void;
  vi.mocked(streamChat).mockImplementationOnce(async (_row, _settings, _messages, onChunk) => { await new Promise<void>(resolve => { release = resolve; }); onChunk("reply"); });
  const panel = createAIPanel(root, deps);
  const sendButton = root.querySelector<HTMLButtonElement>(".ai-send")!;
  const running = panel.runAction({ id: "custom", name: "Extract", instruction: "Extract tasks", input: "note", result: "answer", engine: null, panel: true }, {
    getSettings: deps.getSettings, getClis: deps.getClis, getDoc: deps.getDoc,
    reviewEdit: vi.fn(), appendBubble: panel.appendBubble, getWorkingDir: deps.getWorkingDir,
    makeAbort: () => new AbortController(),
  });
  await vi.waitFor(() => expect(release).toBeTypeOf("function"));
  expect(sendButton.textContent).toBe("Cancel");
  release(); await running;
  expect(sendButton.textContent).toBe("Send");
});

it("refuses excluded attachments and hides them from @ before reading", async () => {
  deps.getSettings().context.exclude = ["private/**"];
  deps.getFileList = () => [{ path: "/notes/private/salary.md", name: "private/salary.md" }, { path: "/notes/public.md", name: "public.md" }];
  const panel = createAIPanel(root, deps);
  await vi.waitFor(() => expect(root.querySelector<HTMLButtonElement>(".ai-context-chips button")!.disabled).toBe(false));
  panel.addAttachments(["/notes/private/salary.md"]);
  expect(document.body.textContent).toContain("private/salary.md is excluded from AI context in Settings.");
  expect(root.querySelector(".ai-context-chips")!.textContent).not.toContain("salary");
  const input = root.querySelector<HTMLTextAreaElement>(".ai-input")!; input.value = "@"; input.selectionStart = 1; input.dispatchEvent(new Event("input"));
  expect(root.querySelector(".ai-mention")!.textContent).not.toContain("salary");
  send(); await vi.waitFor(() => expect(streamChat).toHaveBeenCalled());
  const { invoke } = await import("@tauri-apps/api/core"); expect(invoke).not.toHaveBeenCalledWith("read_file", { path: "/notes/private/salary.md" });
});
it("sends prompt only with both chips off and persists chips and Context sent", async () => {
  const panel = createAIPanel(root, deps); panel.render();
  await vi.waitFor(() => expect(root.querySelector<HTMLButtonElement>(".ai-context-chips button")!.disabled).toBe(false));
  const chips = root.querySelector(".ai-context-chips")!;
  [...chips.querySelectorAll("button")].find(b => b.textContent?.includes("This note"))!.click();
  [...chips.querySelectorAll("button")].find(b => b.textContent?.includes("Folder search"))!.click();
  send(); await vi.waitFor(() => expect(streamChat).toHaveBeenCalled());
  const messages = vi.mocked(streamChat).mock.calls[0][2]; expect(JSON.stringify(messages.filter(m => m.role === "user"))).not.toContain("<document>"); expect(deps.workspaceIndex.query).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(writeConversation).toHaveBeenCalledWith("/notes", expect.objectContaining({ contextChips: { note: false, search: false, files: [] }, messages: expect.arrayContaining([expect.objectContaining({ role: "assistant", context: expect.objectContaining({ excerpts: [], files: [] }) })]) })));
  expect(root.textContent).toContain("Context sent");
  await vi.waitFor(() => expect(root.querySelector(".ai-reply-meta")).not.toBeNull()); expect(root.querySelector(".ai-reply-meta")!.textContent).not.toContain("Searched");
});
it("locks the excluded open note and omits its document block", async () => {
  deps.getSettings().context.exclude = ["private/**"];
  const doc = deps.getDoc(); deps.getDoc = () => ({ ...doc, path: "/notes/private/a.md" });
  createAIPanel(root, deps);
  expect(root.querySelector<HTMLButtonElement>(".ai-context-chips button")!.disabled).toBe(true);
  send(); await vi.waitFor(() => expect(streamChat).toHaveBeenCalled());
  expect(JSON.stringify(vi.mocked(streamChat).mock.calls[0][2].filter(m => m.role === "user"))).not.toContain("<document>");
});

it("restores optional conversation chips and saved Context sent", async () => {
  const saved = { version: 1 as const, id: "saved", title: "Saved", updatedAt: 1,
    contextChips: { note: false, search: false, files: [] },
    messages: [{ role: "assistant" as const, text: "Old reply", time: 1, context: { note: { path: "old.md", label: "This note", chars: 42 }, excerpts: [], files: [], trimmed: 0 } }],
  };
  vi.mocked(listConversations).mockImplementation(async folder => folder === "/notes" ? [saved] : []); vi.mocked(readConversation).mockResolvedValue(saved);
  createAIPanel(root, deps);
  await vi.waitFor(() => expect(root.textContent).toContain("old.md (42 chars)"));
  const note = [...root.querySelectorAll<HTMLButtonElement>(".ai-context-chips button")].find(b => b.textContent?.includes("This note"))!;
  expect(note.getAttribute("aria-pressed")).toBe("false"); note.click();
  await vi.waitFor(() => expect(writeConversation).toHaveBeenCalledWith("/notes", expect.objectContaining({ contextChips: { note: true, search: false, files: [] } })));
});
it("focusInput puts the caret in the message box", () => {
  document.body.append(root);
  const panel = createAIPanel(root, deps);
  panel.focusInput();
  expect(document.activeElement).toBe(root.querySelector("textarea.ai-input"));
  root.remove();
});

it("runs a prepared recipe request in a new conversation without storing the sources", async () => {
  const panel = createAIPanel(root, deps);
  const row = { engine: { kind: "api" as const, connectionId: "c1" }, model: "m", effort: "" };
  const messages = [{ role: "system" as const, content: "fixed" }, { role: "user" as const, content: "SOURCE TEXT secret" }];
  const context = { excerpts: [], files: [{ name: "a.md", chars: 18 }], trimmed: 0 };
  const ok = await panel.runPrepared({ title: "Weekly review", summary: "▸ Weekly review · 1 note", messages, row, context });
  expect(ok).toBe(true);
  expect(streamChat).toHaveBeenCalledWith(row, expect.anything(), messages, expect.any(Function), expect.objectContaining({ folder: null, write: false }));
  const calls = vi.mocked(writeConversation).mock.calls; const saved = calls[calls.length - 1][1];
  expect(saved.title).toBe("Weekly review");
  expect(saved.messages.map(m => [m.role, m.text])).toEqual([["user", "▸ Weekly review · 1 note"], ["assistant", "reply"]]);
  expect(JSON.stringify(saved)).not.toContain("SOURCE TEXT");
  expect(root.textContent).toContain("▸ Weekly review · 1 note");
  expect(root.querySelector(".ai-context-sent")).not.toBeNull();
});

it("refuses a prepared request while busy and reports an empty reply", async () => {
  const panel = createAIPanel(root, deps);
  const row = { engine: { kind: "api" as const, connectionId: "c1" }, model: "m", effort: "" };
  const args = { title: "R", summary: "▸ R · 1 note", messages: [{ role: "user" as const, content: "x" }], row, context: { excerpts: [], files: [], trimmed: 0 } };
  let release!: () => void;
  vi.mocked(streamChat).mockImplementationOnce(async (_r, _s, _m, onChunk) => { await new Promise<void>(r => { release = r; }); onChunk("late"); });
  const first = panel.runPrepared(args);
  await vi.waitFor(() => expect(streamChat).toHaveBeenCalledOnce());
  expect(await panel.runPrepared(args)).toBe(false);
  release(); expect(await first).toBe(true);
  vi.mocked(streamChat).mockImplementationOnce(async (_r, _s, _m, onChunk) => onChunk("  "));
  expect(await panel.runPrepared(args)).toBe(false);
  vi.mocked(streamChat).mockImplementationOnce(async () => { throw new Error("boom"); });
  expect(await panel.runPrepared(args)).toBe(false);
});

it("shows a chat reply as Markdown and keeps its source", async () => {
  vi.mocked(streamChat).mockImplementationOnce(async (_row, _settings, _messages, onChunk) => onChunk("Use **TableNow**."));
  createAIPanel(root, deps);
  send();
  await vi.waitFor(() => expect(root.querySelector(".ai-assistant strong")?.textContent).toBe("TableNow"));
  await vi.waitFor(() => expect(root.textContent).toContain("Save as new note"));
  Array.from(root.querySelectorAll("button")).find((b) => b.textContent === "Save as new note")!.click();
  expect(deps.onNewNote).toHaveBeenCalledWith("Use **TableNow**.");
  await vi.waitFor(() => expect(writeConversation).toHaveBeenCalledWith("/notes", expect.objectContaining({ messages: expect.arrayContaining([expect.objectContaining({ role: "assistant", text: "Use **TableNow**." })]) })));
});

it("saves an Answer action's Markdown, not its rendered text", async () => {
  vi.mocked(streamChat).mockImplementationOnce(async (_row, _settings, _messages, onChunk) => onChunk("- **one**"));
  const panel = createAIPanel(root, deps);
  await panel.runAction({ id: "custom", name: "Extract", instruction: "Extract tasks", input: "note", result: "answer", engine: null, panel: true }, {
    getSettings: deps.getSettings, getClis: deps.getClis, getDoc: deps.getDoc,
    reviewEdit: vi.fn(), appendBubble: panel.appendBubble, getWorkingDir: deps.getWorkingDir,
    makeAbort: () => new AbortController(),
  });
  expect(root.querySelector(".ai-assistant li strong")?.textContent).toBe("one");
  expect(writeConversation).toHaveBeenCalledWith("/notes", expect.objectContaining({ messages: expect.arrayContaining([
    expect.objectContaining({ role: "assistant", text: "- **one**" }),
  ]) }));
});

it("opens a note link in a reply inside BugText instead of navigating the window", async () => {
  vi.mocked(streamChat).mockImplementationOnce(async (_row, _settings, _messages, onChunk) => onChunk("See [Kickoff](meetings/Kickoff.md)."));
  createAIPanel(root, deps);
  send();
  const link = await vi.waitFor(() => { const a = root.querySelector<HTMLAnchorElement>(".ai-assistant a"); expect(a).not.toBeNull(); return a!; });
  const event = new MouseEvent("click", { bubbles: true, cancelable: true });
  link.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
  expect(deps.onOpenNote).toHaveBeenCalledWith("/notes/meetings/Kickoff.md");
});

it("can cancel its own request after another window starts streaming into the same chat", async () => {
  const { emit, listen } = await import("@tauri-apps/api/event");
  let deliver!: (change: unknown) => void;
  vi.mocked(listen).mockImplementationOnce(async (_name, handler) => { deliver = (payload) => (handler as (e: { payload: unknown }) => void)({ payload }); return () => {}; });
  let aborted = false;
  vi.mocked(streamChat).mockImplementationOnce(async (_row, _settings, _messages, _onChunk, options) => {
    const signal = (options as { signal?: AbortSignal } | undefined)?.signal;
    await new Promise<void>((resolve) => { signal?.addEventListener("abort", () => { aborted = true; resolve(); }); });
  });
  const panel = createAIPanel(root, deps); panel.render();
  await vi.waitFor(() => expect(root.querySelector<HTMLButtonElement>(".ai-context-chips button")!.disabled).toBe(false));
  const sendButton = root.querySelector<HTMLButtonElement>(".ai-send")!;
  send();
  await vi.waitFor(() => expect(sendButton.textContent, root.textContent ?? "").toBe("Cancel"));
  const mine = vi.mocked(emit).mock.calls.map(([, change]) => change as { kind: string; id: string; folder: string | null }).find((change) => change.kind === "stream")!;
  deliver({ from: "other-window", folder: mine.folder, id: mine.id, kind: "stream" });
  await vi.waitFor(() => expect(root.querySelector(".ai-note")?.textContent).toBe("Updated in another window"));
  expect(sendButton.disabled).toBe(false);
  sendButton.click();
  await vi.waitFor(() => expect(aborted).toBe(true));
});

it("counts only the notes folder search may read", async () => {
  deps.getSettings().context.exclude = ["private/**"];
  deps.getFileList = () => ["/notes/a.md", "/notes/b.md", "/notes/private/salary.md", "/notes/c.png"].map(path => ({ path, name: path.split("/").pop()! })) as ReturnType<AIPanelDeps["getFileList"]>;
  createAIPanel(root, deps); send();
  await vi.waitFor(() => expect(root.querySelector(".ai-reply-meta")).not.toBeNull());
  expect(root.querySelector(".ai-reply-meta")!.textContent).toContain("Searched 2 notes");
});

it("says a prepared run must wait while a reply is streaming", async () => {
  let finish = () => {};
  vi.mocked(streamChat).mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
  const panel = createAIPanel(root, deps);
  expect(panel.preparedBlocked()).toBeNull();
  send(); await vi.waitFor(() => expect(streamChat).toHaveBeenCalled());
  expect(panel.preparedBlocked()).toBe("Chat is still answering. Wait for it to finish, then run the action.");
  finish();
  await vi.waitFor(() => expect(panel.preparedBlocked()).toBeNull());
});
