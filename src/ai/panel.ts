import { isReviewTracked } from "../review/tracked";
import { showToast } from "../toast";
import { pickExcerpts } from "./superseded";
import { isContextExcluded, exclusionMessage, relativeContextPath } from "./context-exclude";
import { parseContextChips, renderContextChips } from "./context-chips";
import { renderContextSent, type ContextSent } from "./context-sent";
import { runQuickAction, type QuickActionDeps } from "./quick-actions";
import { migrateHistory, EARLIER_MESSAGES_NOTICE } from "./conversations";
import { createConversationSwitcher } from "./conversation-switcher";
import { renderActionBar } from "./action-bar";
import { actionLine, scopeLine, shownScope, type ShownScope } from "./action-scope";
import type { RunnableAction } from "./actions";
import { invoke } from "@tauri-apps/api/core";
import { pickFiles } from "../pickers";
import type { AISettings, UseRow } from "./aisettings";
import { streamChat } from "./client";
import {
  buildMessages,
  type AttachedFile,
  type RetrievedChunk,
} from "./conversation";
import type { WorkspaceIndex } from "./workspace-index";
import { showDiff } from "./edit-review";
import type { EditBinding } from "./edit-binding";
import {
  captureFolderState,
  diffScans,
  type FolderDiff,
  type FolderScan,
} from "./run-summary";
import {
  beforeAgentRun,
  afterAgentRun,
  type GuardDeps,
} from "./agent-run-guard";
import {
  engineLabel,
  engineKey,
  engineOptions,
  modelOptions,
  onEngineChange,
  resolveUse,
  type CliInfo,
} from "./engines";
import { matchAccelerator } from "../keymap";
import { rankItems } from "../fuzzy";
import { hashText } from "../hash";
import { type ChatMessage } from "./providers";
import { contextTrimWarning } from "./context-budget";
import { prepareCliAttachments } from "./attachments";
import { openReplyLink, readReply, writeReply } from "./reply-markdown";
import { openUrl } from "@tauri-apps/plugin-opener";
export type AIPanelDeps = {
  getActions?(): RunnableAction[];
  runAction?(id: string, shown: ShownScope): void;
  workspaceIndex: WorkspaceIndex;
  getSettings(): AISettings;
  onSettingsChange(settings: AISettings): void;
  getClis(): CliInfo[];
  getModelsCache(): Record<string, string[]>;
  guard: GuardDeps;
  onNewNote(text: string): void;
  onOpenNote(path: string): void;
  getDoc(): {
    text: string;
    selection: string;
    windowId: string;
    tabId: string;
    from: number;
    to: number;
    path: string | null;
  };
  lookupTabText(windowId: string, tabId: string): string | null;
  applyEditTo(
    windowId: string,
    tabId: string,
    newText: string,
    selection: { text: string; from: number; to: number },
  ): void;
  beforeApply?: (binding: EditBinding) => void | Promise<void>;
  onInsert(text: string): void;
  onOpenChangedFile(dir: string, relativePath: string): void;
  /** A coding CLI run that may write files in `dir` is starting. */
  onRunStarted?(dir: string): void;
  /** The run ended; `paths` (relative to `dir`) were added or modified. Called once per started run. */
  onRunChanged?(dir: string, paths: string[]): void | Promise<void>;
  /** Notes in the review queue now. */
  reviewQueued?(): number;
  /** Opens the Review sidebar. */
  onReviewChanges?(): void;
  onClose(): void;
  getSendAccelerator(): string;
  getWorkingDir(): string | null;
  getFileList(): { path: string; name: string }[];
  getWorkspaceContext(): { k: number };
  /** Lifecycle status: true for a note with status: superseded (spec 4.2). */
  isSuperseded?(path: string): boolean;
  windowLabel?: string;
  historyKey: string;
  legacyHistoryKey?: string;
};
export type AIPanel = {
  runAction(action: RunnableAction, deps: QuickActionDeps): Promise<boolean>;
  /** Streams already-built messages into a new conversation; true when a non-empty reply finished. */
  runPrepared(args: { title: string; summary: string; messages: ChatMessage[]; row: UseRow; context: ContextSent }): Promise<boolean>;
  /** Why `runPrepared` would refuse now, or null. */
  preparedBlocked(): string | null;
  destroy(): void;
  newChat(): void;
  render(): void;
  resize(): void;
  addAttachments(paths: string[]): void;
  appendBubble(role: string, text: string): HTMLElement;
  resetWorkspaceContext(): void;
  updateWorkspaceFile(path: string, text: string): void;
  removeWorkspaceFile(path: string): void;
  focusInput(): void;
};
function basename(path: string): string {
  return path.split(/[\\/]/).pop() || path;
}
function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}
function button(text: string, click: () => void, cls = ""): HTMLButtonElement {
  const node = element("button", cls, text);
  node.type = "button";
  node.addEventListener("click", click);
  return node;
}
export function createAIPanel(
  panelElement: HTMLElement,
  deps: AIPanelDeps,
): AIPanel {
  const body = panelElement.querySelector<HTMLElement>(".ai-body")!;
  panelElement
    .querySelector(".ai-close")
    ?.addEventListener("click", deps.onClose);
  // The message/input DOM is created once. Settings refreshes update only the pickers.
  const picker = element("div", "ai-chat-picker");
  const engineSelect = element("select", "ai-engine");
  engineSelect.setAttribute("aria-label", "Chat engine");
  const modelSelect = element("select", "ai-model");
  modelSelect.setAttribute("aria-label", "Chat model");
  const customModel = element("input", "ai-custom-model");
  customModel.type = "text";
  customModel.hidden = true;
  customModel.setAttribute("aria-label", "Custom chat model");
  picker.append(engineSelect, modelSelect, customModel);
  const messagesElement = element("div", "ai-messages");
  // Links in a reply open a note inside the folder or the browser; they never navigate the app window.
  messagesElement.addEventListener("click", (event) => {
    const anchor = event.target instanceof Element ? event.target.closest(".ai-assistant a[href]") : null;
    if (!anchor) return;
    event.preventDefault();
    openReplyLink(anchor.getAttribute("href") ?? "", deps.getWorkingDir(), deps.onOpenNote, (url) => { void openUrl(url).catch(() => {}); });
  });
  messagesElement.setAttribute("aria-live", "polite");
  const inputRow = element("div", "ai-input-row");
  const attachments = element("div", "ai-attachments");
  const inputWrap = element("div", "ai-input-wrap");
  const mention = element("div", "ai-mention");
  mention.hidden = true;
  const input = element("textarea", "ai-input");
  input.rows = 3;
  input.placeholder = "Ask about your notes… (@ to mention a file)";
  input.setAttribute("aria-label", "Chat message");
  inputWrap.append(mention, input);
  const tools = element("div", "ai-compose-tools");
  const attach = button(
    "📎",
    () => {
      void pickFiles()
        .then((paths) => { if (paths.length) addAttachments(paths); })
        .catch(() => appendBubble("error", "Could not open the file picker."));
    },
    "ai-attach",
  );
  attach.setAttribute("aria-label", "Attach files");
  const sendButton = button(
    "Send",
    () => {
      void send();
    },
    "ai-send",
  );
  tools.append(attach, sendButton);
  const actionBar = element("div", "ai-action-bar");
  const actionScope = element("div", "ai-note ai-action-scope");
  actionScope.id = "ai-action-scope";
  let pointed: RunnableAction | null = null;
  let scopeOnScreen: ShownScope | null = null;
  function renderActionScope(doc = deps.getDoc()): void {
    scopeOnScreen = shownScope(doc);
    const text = excluded(doc.path) ? "This note is excluded from AI" : pointed ? actionLine(pointed, doc, deps.getSettings(), deps.getClis()) : scopeLine(doc);
    actionScope.hidden = !actionBar.childElementCount;
    if (actionScope.textContent !== text) { actionScope.textContent = text; actionScope.title = text; }
  }
  inputRow.append(actionBar, actionScope, attachments, inputWrap, tools);
  const header = panelElement.querySelector<HTMLElement>(".ai-header");
  if (header) {
    header.querySelector("strong")?.remove();
    header.append(picker);
    body.replaceChildren(messagesElement, inputRow);
  } else body.replaceChildren(picker, messagesElement, inputRow);
  const history: ChatMessage[] = [];
  const workspaceIndex = deps.workspaceIndex;
  let referencedFiles: string[] = [];
  let chipState = parseContextChips(undefined);
  let contextReady = false;
  let exclusionsKey = "";
  function excluded(path: string | null | undefined): boolean { return isContextExcluded(path, deps.getWorkingDir(), deps.getSettings().context.exclude); }
  // One request at a time, chat or quick action. Change it only through
  // setActiveRequest, which keeps the Send/Cancel button and selects in step.
  let activeRequest: AbortController | null = null;
  let remotelyLocked = false;
  const readOnlyNotice = element("div", "ai-note");
  readOnlyNotice.hidden = true;
  readOnlyNotice.setAttribute("role", "status");
  messagesElement.before(readOnlyNotice);
  const switcher = createConversationSwitcher(header ?? body, {
    from: deps.windowLabel ?? deps.historyKey,
    folder: deps.getWorkingDir,
    busy: () => !!activeRequest,
    load(value) {
      history.splice(0, history.length, ...(value?.messages ?? []).map(m => ({ role: m.role, content: m.text })));
      messagesElement.replaceChildren();
      chipState = parseContextChips(value?.contextChips);
      referencedFiles = chipState.files.filter(path => !excluded(path));
      renderAttachments();
      if (value?.earlierMessagesRemoved) appendBubble("system", EARLIER_MESSAGES_NOTICE);
      for (const message of value?.messages ?? []) {
        appendBubble(message.role, message.text);
        if (message.role === "assistant") { const context = renderContextSent(message.context, deps.onOpenNote); if (context) messagesElement.append(context); }
      }
    },
    readOnly(value) {
      remotelyLocked = value;
      readOnlyNotice.textContent = "Updated in another window";
      readOnlyNotice.hidden = !value;
      // A window may always cancel its own request, even once another window streams too.
      input.disabled = value; sendButton.disabled = value && !activeRequest;
      actionBar.querySelectorAll("button").forEach(button => { button.disabled = value; });
      renderAttachments();
    },
    error: text => appendBubble("error", text),
  });
  const historyReady = migrateHistory(deps.historyKey, deps.legacyHistoryKey)
    .catch(() => { appendBubble("system", "Earlier chat could not be moved yet; it stays in place and is retried next launch."); return null; })
    .then(async value => { await switcher.init(value); contextReady = true; renderAttachments(); });
  function appendBubble(role: string, text: string): HTMLElement {
    const bubble = element("div", `ai-bubble ai-${role}`);
    if (role === "assistant") writeReply(bubble, text); else bubble.textContent = text;
    messagesElement.append(bubble);
    messagesElement.scrollTop = messagesElement.scrollHeight;
    return bubble;
  }
  function saveChatRow(row: UseRow): void {
    const next = structuredClone(deps.getSettings());
    next.uses.chat = row;
    deps.onSettingsChange(next);
    render();
  }
  function render(): void {
    const key = JSON.stringify(deps.getSettings().context.exclude);
    if (key !== exclusionsKey) { exclusionsKey = key; workspaceIndex.reset(); }
    renderAttachments();
    renderActionBar(actionBar, deps.getActions?.() ?? [], id => { if (!remotelyLocked) deps.runAction?.(id, scopeOnScreen ?? shownScope(deps.getDoc())); },
      action => { pointed = action; renderActionScope(); });
    pointed = null;
    renderActionScope();
    actionBar.querySelectorAll("button").forEach(button => { button.disabled = remotelyLocked; button.setAttribute("aria-describedby", actionScope.id); });
    const settings = deps.getSettings();
    const row = resolveUse(settings, "chat", deps.getClis());
    engineSelect.replaceChildren();
    engineSelect.append(newOption("none", "None"));
    const connections = element("optgroup", "");
    connections.label = "Connections";
    connections.setAttribute("label", "Connections");
    const agents = element("optgroup", "");
    agents.label = "Coding agents";
    agents.setAttribute("label", "Coding agents");
    for (const option of engineOptions(settings, deps.getClis(), row.engine)) {
      if (option.engine.kind === "api")
        connections.append(newOption(option.value, option.label));
      if (option.engine.kind === "cli")
        agents.append(newOption(option.value, option.label));
    }
    engineSelect.append(connections, agents);
    engineSelect.value = engineKey(row.engine);
    modelSelect.replaceChildren();
    const models = modelOptions(
      row.engine,
      settings,
      deps.getClis(),
      deps.getModelsCache(),
      row.model,
    );
    for (const option of models)
      modelSelect.append(newOption(option.value, option.label));
    if (!models.length) modelSelect.append(newOption("", "—"));
    modelSelect.value = row.model;
    modelSelect.disabled = row.engine.kind === "none";
    customModel.hidden = true;
    engineSelect.disabled = !!activeRequest;
    modelSelect.disabled ||= !!activeRequest;
  }
  function newOption(value: string, label: string): HTMLOptionElement {
    const option = element("option", "", label);
    option.value = value;
    return option;
  }
  engineSelect.addEventListener("change", () => {
    const settings = deps.getSettings();
    const row = resolveUse(settings, "chat", deps.getClis());
    const chosen = engineOptions(settings, deps.getClis(), row.engine).find(
      (o) => o.value === engineSelect.value,
    );
    if (chosen) saveChatRow(onEngineChange(row, chosen.engine));
  });
  modelSelect.addEventListener("change", () => {
    if (modelSelect.value === "__custom") {
      customModel.value = resolveUse(
        deps.getSettings(),
        "chat",
        deps.getClis(),
      ).model;
      customModel.hidden = false;
      customModel.focus();
      return;
    }
    saveChatRow({
      ...resolveUse(deps.getSettings(), "chat", deps.getClis()),
      model: modelSelect.value,
    });
  });
  customModel.addEventListener("change", () =>
    saveChatRow({
      ...resolveUse(deps.getSettings(), "chat", deps.getClis()),
      model: customModel.value,
    }),
  );
  function renderAttachments(): void {
    referencedFiles = referencedFiles.filter(path => !excluded(path));
    chipState.files = [...referencedFiles];
    const doc = deps.getDoc();
    renderActionScope(doc);
    renderContextChips(attachments, {
      state: chipState, path: doc.path ? relativeContextPath(doc.path, deps.getWorkingDir()) : "Untitled",
      selection: !!doc.selection.trim(), folder: !!deps.getWorkingDir(), k: deps.getWorkspaceContext().k,
      excluded: excluded(doc.path), disabled: !contextReady || remotelyLocked || !!activeRequest,
      change(state) { chipState = state; referencedFiles = [...state.files]; renderAttachments(); void switcher.updateContext(state).catch(() => appendBubble("error", "Could not save context choices.")); },
      add: () => attach.click(),
    });
  }
  function addAttachments(paths: string[]): void {
    if (!contextReady) { void historyReady.then(() => addAttachments(paths)); return; }
    for (const path of paths) {
      if (excluded(path)) { showToast(exclusionMessage(path, deps.getWorkingDir())); continue; }
      if (!referencedFiles.includes(path)) referencedFiles.push(path);
    }
    renderAttachments();
    void switcher.updateContext(chipState).catch(() => appendBubble("error", "Could not save context choices."));
  }
  // @mention: fuzzy file picker triggered by an @token at the caret.
  let mentionItems: { path: string; name: string }[] = [];
  let mentionIndex = 0;
  let mentionRange: { start: number; end: number } | null = null;

  const hideMention = (): void => {
    mention.hidden = true;
    mentionItems = [];
    mentionRange = null;
  };

  const renderMention = (): void => {
    mention.replaceChildren();
    mentionItems.forEach((item, index) => {
      const option = document.createElement("button");
      option.type = "button";
      option.className = `ai-mention-item${index === mentionIndex ? " active" : ""}`;
      option.textContent = item.name;
      option.title = item.path;
      option.addEventListener("mousedown", (event) => {
        event.preventDefault();
        chooseMention(index);
      });
      mention.appendChild(option);
    });
    mention.hidden = mentionItems.length === 0;
  };

  const chooseMention = (index: number): void => {
    const item = mentionItems[index];
    if (!item || !mentionRange) return;
    const value = input.value;
    input.value =
      value.slice(0, mentionRange.start) + value.slice(mentionRange.end);
    input.selectionStart = input.selectionEnd = mentionRange.start;
    addAttachments([item.path]);
    hideMention();
    input.focus();
  };

  const updateMention = (): void => {
    const caret = input.selectionStart ?? input.value.length;
    const before = input.value.slice(0, caret);
    const match = /(?:^|\s)@([^\s@]*)$/.exec(before);
    if (!match) {
      hideMention();
      return;
    }
    const query = match[1];
    mentionRange = { start: caret - query.length - 1, end: caret };
    const files = deps.getFileList().filter(file => !excluded(file.path));
    mentionItems = rankItems(query, files, (file) => file.name).slice(0, 8);
    mentionIndex = 0;
    renderMention();
  };

  input.addEventListener("input", updateMention);
  input.addEventListener("blur", () => window.setTimeout(hideMention, 120));

  function replyActions(reply: string, binding: EditBinding): HTMLElement {
    const actions = element("div", "ai-actions");
    const replace = button("Replace selection…", () =>
      showDiff(actions, binding.selection, reply, binding, {
        lookupTabText: deps.lookupTabText,
        applyEditTo: deps.applyEditTo,
        beforeApply: deps.beforeApply,
      }),
    );
    replace.disabled = !binding.selection;
    actions.append(
      button("Copy", () => {
        void navigator.clipboard.writeText(reply);
      }),
      button("Insert at cursor", () => deps.onInsert(reply)),
      replace,
      button("Save as new note", () => deps.onNewNote(reply)),
    );
    return actions;
  }
  function changedCard(folder: string, diff: FolderDiff, complete: boolean, scanned?: void | Promise<void>): void {
    const total =
      diff.added.length + diff.modified.length + diff.deleted.length;
    if (!total && complete) return;
    const card = element("div", "ai-run-summary");
    if (total)
      card.append(
        element(
          "strong",
          "ai-run-summary-title",
          `Changed ${total} file${total === 1 ? "" : "s"}`,
        ),
      );
    if (!complete)
      card.append(
        element(
          "p",
          "ai-run-note warn",
          "Couldn't check every file in the folder, so this list may be incomplete.",
        ),
      );
    let untracked = false;
    for (const [kind, paths] of [
      ["added", diff.added],
      ["modified", diff.modified],
      ["deleted", diff.deleted],
    ] as const)
      for (const path of paths) {
        const skipped = !isReviewTracked(path);
        if (skipped) untracked = true;
        const file = button(
          `${kind === "added" ? "+" : kind === "deleted" ? "−" : "~"} ${path}`,
          () => deps.onOpenChangedFile(folder, path),
          `ai-run-file ${kind}`,
        );
        if (skipped) file.append(element("span", "ai-run-untracked", " · not in review queue"));
        file.disabled = kind === "deleted";
        card.append(file);
      }
    if (untracked)
      card.append(element("p", "ai-run-note", "Check files marked \"not in review queue\" by hand."));
    messagesElement.append(card);
    // Offered only once the run's changes are in the review queue.
    if (deps.onReviewChanges && deps.reviewQueued) {
      void Promise.resolve(scanned).then(() => {
        if (!deps.reviewQueued?.()) return;
        card.append(button("Open review queue", () => deps.onReviewChanges?.(), "ai-run-review"));
      }).catch(() => {});
    }
  }
  function setActiveRequest(request: AbortController | null): void {
    activeRequest = request;
    sendButton.textContent = request ? "Cancel" : "Send";
    sendButton.classList.toggle("cancel", !!request);
    sendButton.disabled = remotelyLocked && !request;
    render();
  }
  async function send(): Promise<void> {
    await historyReady;
    if (activeRequest) {
      activeRequest.abort();
      return;
    }
    if (remotelyLocked) return;
    const prompt = input.value.trim();
    if (!prompt) return;
    const settings = deps.getSettings();
    if (!settings.enabled.chat) return;
    const row = resolveUse(settings, "chat", deps.getClis());
    if (row.engine.kind === "none") {
      appendBubble(
        "system",
        "Choose an engine for Chat in Settings ▸ AI ▸ Use for.",
      );
      return;
    }
    const conversationRun = await switcher.begin(prompt, structuredClone(chipState));
    if (!conversationRun) return;
    const request = new AbortController();
    setActiveRequest(request);
    const started = Date.now();
    const doc = deps.getDoc();
    const binding: EditBinding = {
      windowId: doc.windowId,
      tabId: doc.tabId,
      baseHash: hashText(doc.text),
      selection: doc.selection,
      from: doc.from,
      to: doc.to,
    };
    const workingDir = deps.getWorkingDir();
    const isCli = row.engine.kind === "cli";
    const write =
      isCli &&
      row.engine.kind === "cli" &&
      row.engine.tool !== "pi" &&
      workingDir !== null;
    const runDir = write ? workingDir : null;
    let before: FolderScan | null = null;
    let reply = "";
    let retrieved: RetrievedChunk[] = [];
    let contextSent: ContextSent = { excerpts: [], files: [], trimmed: 0 };
    let replyElement: HTMLElement | null = null;
    const attached = referencedFiles.filter(path => !excluded(path));
    const sentChips = structuredClone(chipState);
    renderAttachments();
    input.value = "";
    appendBubble(
      "user",
      prompt +
        (attached.length ? `\n\n📎 ${attached.map(basename).join(", ")}` : ""),
    );
    try {
      const files: AttachedFile[] = [];
      let cliAttachmentPaths: string[] = [];
      if (!isCli) {
        const skipped: string[] = [];
        for (const path of attached) {
          if (excluded(path)) { showToast(exclusionMessage(path, workingDir)); continue; }
          if (!/\.(md|markdown|txt|text|jsonc?|csv|tsv|ya?ml|toml|ini|cfg|conf|html?|xml|svg|css|scss|jsx?|tsx?|mjs|cjs|py|rb|rs|go|java|c|h|cpp|hpp|cs|sh|bash|zsh|sql|log|env)$/i.test(path)) {
            skipped.push(basename(path));
            continue;
          }
          try {
            files.push({
              kind: "text",
              name: basename(path),
              content: await invoke<string>("read_file", { path }),
            });
          } catch {
            skipped.push(basename(path));
          }
        }
        if (skipped.length)
          appendBubble(
            "system",
            `Skipped unsupported attachment: ${skipped.join(", ")}. API connections accept text files.`,
          );
      }
      if (isCli) {
        const prepared = await prepareCliAttachments(
          attached.filter(path => !excluded(path)),
          workingDir,
          (path) => { if (excluded(path)) return Promise.reject(new Error("Excluded attachment")); return invoke<string>("read_file", { path }); },
        );
        files.push(...prepared.files);
        cliAttachmentPaths = prepared.paths;
        for (const name of prepared.skipped)
          appendBubble(
            "system",
            `${name} is outside the folder, so the agent can't open it.`,
          );
      }
      if (workingDir && sentChips.search) {
        try {
          retrieved = await workspaceIndex.query(
            workingDir,
            prompt,
            deps.getWorkspaceContext().k * 2,
            doc.path ?? undefined,
          );
        } catch {
          appendBubble("system", "Workspace context unavailable.");
        }
      }
      const picked = pickExcerpts(retrieved.filter(chunk => !excluded(chunk.path)), deps.getWorkspaceContext().k, path => deps.isSuperseded?.(path) ?? false, settings.context.includeSuperseded);
      retrieved = picked.kept;
      const includeNote = sentChips.note && !excluded(doc.path);
      const built = buildMessages({
        history,
        prompt,
        docText: includeNote ? doc.text : "",
        selection: includeNote ? doc.selection : "",
        notePath: doc.path ? relativeContextPath(doc.path, workingDir) : "Untitled",
        editMode: false,
        files: files.filter(file => !attached.some(path => excluded(path) && basename(path) === file.name)),
        retrieved,
        maxContextChars: settings.maxContextChars,
      });
      contextSent = picked.leftOut.length ? { ...built.context, leftOut: picked.leftOut.map(path => ({ path })) } : built.context;
      contextSent.files.push(...cliAttachmentPaths.filter(path => !excluded(path)).map(path => ({ name: basename(path), pathOnly: true })));
      cliAttachmentPaths = cliAttachmentPaths.filter(path => !excluded(path));
      if (built.truncatedChars)
        appendBubble("system", contextTrimWarning(built.truncatedChars));
      if (runDir && row.engine.kind === "cli") {
        await beforeAgentRun(runDir, row.engine.tool, deps.guard);
        before = await captureFolderState(runDir);
        deps.onRunStarted?.(runDir);
      }
      if (request.signal.aborted)
        throw new DOMException("AI request cancelled.", "AbortError");
      replyElement = appendBubble("assistant", "");
      await streamChat(
        row,
        settings,
        built.messages,
        (chunk) => {
          reply += chunk;
          if (replyElement) writeReply(replyElement, reply.trimStart());
          messagesElement.scrollTop = messagesElement.scrollHeight;
        },
        {
          folder: isCli ? runDir : workingDir,
          write,
          attachmentPaths: isCli ? cliAttachmentPaths : [],
          signal: request.signal,
        },
      );
    } catch (error) {
      const cancelled =
        error instanceof DOMException && error.name === "AbortError";
      appendBubble(
        cancelled ? "system" : "error",
        cancelled
          ? "Reply cancelled."
          : error instanceof Error
            ? error.message
            : "The AI request failed.",
      );
    } finally {
      // Whatever fails while the reply is filed, the panel leaves the running state.
      try {
        if (reply) {
          history.push(
            { role: "user", content: prompt },
            { role: "assistant", content: reply },
          );
          const model = engineLabel(row, settings);
          try {
            const value = await switcher.finish(conversationRun, [
              { role: "user", text: prompt, time: started },
              { role: "assistant", text: reply, time: Date.now(), engine: model, context: contextSent },
            ]);
            history.splice(0, history.length, ...value.messages.map(m => ({ role: m.role, content: m.text })));
            if (value.earlierMessagesRemoved && !conversationRun.value.earlierMessagesRemoved) appendBubble("system", EARLIER_MESSAGES_NOTICE);
          } catch { appendBubble("error", "Could not save conversation."); }
          const sources = [...new Set(retrieved.map((chunk) => chunk.path))];
          const meta = element(
            "div",
            "ai-reply-meta",
            `${workingDir && sentChips.search ? `Searched ${deps.getFileList().filter((file) => /\.(md|markdown|txt)$/i.test(file.path) && !excluded(file.path)).length} notes · ` : ""}${model} · ${((Date.now() - started) / 1000).toFixed(1)}s`,
          );
          for (const path of sources)
            meta.append(
              button(basename(path), () => deps.onOpenNote(path), "ai-source"),
            );
          messagesElement.append(meta, replyActions(reply, binding));
          const disclosure = renderContextSent(contextSent, deps.onOpenNote); if (disclosure) messagesElement.append(disclosure);
        } else { replyElement?.remove(); await switcher.cancel(); }
        if (isCli && !workingDir)
          messagesElement.append(
            element("p", "ai-note", "Open a folder to let agents write files."),
          );
        if (runDir && before) {
          try {
            const after = await captureFolderState(runDir);
            const diff = diffScans(before, after);
            workspaceIndex.reset();
            const scanned = deps.onRunChanged?.(runDir, [...diff.added, ...diff.modified]);
            before = null;
            changedCard(runDir, diff, diff.complete, scanned);
            await afterAgentRun(
              [...diff.added, ...diff.modified, ...diff.deleted].map(
                (path) => `${runDir.replace(/\/$/, "")}/${path}`,
              ),
              deps.guard,
            );
          } catch {
            appendBubble(
              "error",
              "Could not refresh files changed by the coding agent.",
            );
          }
          if (before) deps.onRunChanged?.(runDir, []);
        }
      } finally {
        setActiveRequest(null);
        switcher.refreshState();
        await switcher.folderChanged();
        messagesElement.scrollTop = messagesElement.scrollHeight;
      }
    }
  }
  input.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (!mention.hidden && mentionItems.length) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        mentionIndex =
          (mentionIndex +
            (event.key === "ArrowDown" ? 1 : mentionItems.length - 1)) %
          mentionItems.length;
        renderMention();
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        chooseMention(mentionIndex);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        hideMention();
        return;
      }
    }
    if (matchAccelerator(event, deps.getSendAccelerator())) {
      event.preventDefault();
      void send();
    }
  });
  /** True when an answer finished and was saved to the conversation. */
  async function runAction(action: RunnableAction, actionDeps: QuickActionDeps): Promise<boolean> {
    await historyReady;
    if (remotelyLocked || activeRequest) return false;
    let done: { model: string; seconds: number } | undefined;
    const onReplyDone = (meta: { model: string; seconds: number }) => { done = meta; };
    const appendMeta = () => { if (done) messagesElement.append(element("div", "ai-reply-meta", `${done.model} · ${done.seconds.toFixed(1)}s`)); };
    if (action.result === "edit") { let sent: ContextSent | undefined; await runQuickAction(action, { ...actionDeps, onReplyDone, onContext: context => { sent = context; } }); appendMeta(); const disclosure = renderContextSent(sent, deps.onOpenNote); if (disclosure) messagesElement.append(disclosure); return false; }
    const run = await switcher.begin(action.name, structuredClone(chipState));
    if (!run) return false;
    const request = actionDeps.makeAbort(); setActiveRequest(request);
    let actionContext: ContextSent | undefined;
    let saved = false;
    const bubbles: { role: string; node: { textContent: string | null } }[] = [];
    try {
      await runQuickAction(action, { ...actionDeps, onReplyDone, onContext: context => { actionContext = context; }, makeAbort: () => request,
        appendBubble(role, text) { const node = actionDeps.appendBubble(role, text); bubbles.push({ role, node }); return node; },
      });
      const messages = bubbles.filter(b => (b.role === "user" || b.role === "assistant") && readReply(b.node)).map(b => ({ role: b.role as "user" | "assistant", text: readReply(b.node), time: Date.now(), ...(b.role === "assistant" ? { context: actionContext, ...(done ? { engine: done.model } : {}) } : {}) }));
      appendMeta();
      const disclosure = renderContextSent(actionContext, deps.onOpenNote); if (disclosure) messagesElement.append(disclosure);
      if (messages.some(m => m.role === "assistant")) {
        const value = await switcher.finish(run, messages);
        if (value.earlierMessagesRemoved && !run.value.earlierMessagesRemoved) appendBubble("system", EARLIER_MESSAGES_NOTICE);
        history.splice(0, history.length, ...value.messages.map(m => ({ role: m.role, content: m.text })));
        saved = true;
      } else await switcher.cancel();
    } catch { await switcher.cancel(); appendBubble("error", "Could not save conversation."); }
    finally { setActiveRequest(null); switcher.refreshState(); await switcher.folderChanged(); }
    // A reply cut off by an error or Stop does not count as finished.
    return saved && !!done;
  }
  render();
  return {
    focusInput() { input.focus(); },
    runAction,
    async runPrepared({ title, summary, messages, row, context }) {
      await historyReady;
      if (remotelyLocked || activeRequest) return false;
      await switcher.newChat();
      return runAction({ id: "recipe", name: title, instruction: "", result: "answer", input: "note", engine: row, panel: true, prepared: { messages, context, summary } }, {
        getSettings: deps.getSettings, getClis: deps.getClis, getDoc: deps.getDoc, reviewEdit: () => {}, appendBubble,
        getWorkingDir: deps.getWorkingDir, makeAbort: () => new AbortController(),
      });
    },
    preparedBlocked: () => activeRequest ? "Chat is still answering. Wait for it to finish, then run the action." :
      remotelyLocked ? "This chat is in use in another window. Wait for it to finish, then run the action." : null,
    destroy: () => { activeRequest?.abort(); switcher.destroy(); },
    newChat: () => { void historyReady.then(() => switcher.newChat()); },
    render,
    resize: renderAttachments,
    addAttachments,
    appendBubble,
    resetWorkspaceContext: () => { workspaceIndex.reset(); if (activeRequest) activeRequest.abort(); else void historyReady.then(() => switcher.folderChanged()); },
    updateWorkspaceFile: (path, text) =>
      workspaceIndex.onFileChanged(path, text),
    removeWorkspaceFile: (path) => workspaceIndex.onFileRemoved(path),
  };
}
