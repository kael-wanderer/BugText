type NoticeOptions = {
  client: string;
  /** Full note path: notices merge only for the same client and note. */
  path: string;
  name: string;
  onUndo: () => void;
  undoAvailable: () => boolean;
};

type NoticeRecord = {
  element: HTMLElement;
  message: HTMLElement;
  undoButton: HTMLButtonElement;
  options: NoticeOptions;
  timer: ReturnType<typeof setTimeout>;
};

const notices = new Map<string, NoticeRecord>();

function keyFor(client: string, path: string): string {
  return `${client}\u0000${path}`;
}

function parentFolder(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 2] : "";
}

/** Names a note by its folder too while another notice shows the same file name. */
function relabel(): void {
  for (const record of notices.values()) {
    const { client, path, name } = record.options;
    const clash = [...notices.values()].some((other) => other !== record && other.options.name === name && other.options.path !== path);
    const folder = parentFolder(path);
    const label = clash && folder ? `${folder}/${name}` : name;
    record.message.textContent = `${client} updated ${label} · saved`;
    record.message.title = path;
  }
}

function refresh(record: NoticeRecord): void {
  record.undoButton.hidden = !record.options.undoAvailable();
}

function remove(key: string, record: NoticeRecord): void {
  clearTimeout(record.timer);
  record.element.remove();
  if (notices.get(key) === record) notices.delete(key);
  relabel();
}

export function showAgentNotice(host: HTMLElement, options: NoticeOptions): void {
  const key = keyFor(options.client, options.path);
  const existing = notices.get(key);
  if (existing) {
    clearTimeout(existing.timer);
    existing.options.undoAvailable = options.undoAvailable;
    existing.timer = setTimeout(() => remove(key, existing), 6000);
    refresh(existing);
    return;
  }

  const notice = document.createElement("div");
  notice.className = "agent-notice";
  const message = document.createElement("span");
  message.className = "agent-notice-message";
  const undo = document.createElement("button");
  undo.type = "button";
  undo.className = "agent-notice-undo";
  undo.textContent = "Undo";
  undo.addEventListener("click", () => {
    if (!options.undoAvailable()) return;
    undo.hidden = true;
    options.onUndo();
  });
  notice.append(message, undo);
  host.append(notice);
  const record: NoticeRecord = {
    element: notice,
    message,
    undoButton: undo,
    options,
    timer: setTimeout(() => remove(key, record), 6000),
  };
  notices.set(key, record);
  relabel();
  refresh(record);
}

export function refreshAgentNotices(): void {
  for (const record of notices.values()) refresh(record);
}
