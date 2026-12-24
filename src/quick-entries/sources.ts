/** Notes Quick Note writes to: the inbox and the daily notes. The note in front comes first when it is one of them. */
import { DAILY_FOLDER } from "../notes/daily";

const LIMIT = 90;

export function entrySources(files: readonly string[], inboxFile: string, active: string | null, folder: string): string[] {
  const inbox = `${inboxFile.replace(/\\/g, "/").replace(/^\/+/, "").replace(/\.md$/i, "")}.md`.toLowerCase();
  const daily = new RegExp(`^${DAILY_FOLDER}/\\d{4}-\\d{2}-\\d{2}\\.md$`, "i");
  const found = [...files.filter(f => f.toLowerCase() === inbox), ...files.filter(f => daily.test(f)).sort().reverse().slice(0, LIMIT)];
  const front = files.find(f => active === `${folder.replace(/\/$/, "")}/${f}`);
  return front && found.includes(front) ? [front, ...found.filter(f => f !== front)] : found;
}
