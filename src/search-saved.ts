/** Text searches to run again: recent ones for this session, named ones in the workflow store. Query and options only. */
import type { SearchOptions } from "./filesys";
import { createWorkflowStore } from "./saved-views/store";

export type TextSearch = SearchOptions & { query: string };
export type SavedSearch = TextSearch & { id: string; name: string; folder: string };

export const RECENT_SEARCH_LIMIT = 10;
export const QUERY_LIMIT = 1000;
export const NAME_LIMIT = 120;

/** The same words with other options are another search. */
export const searchKey = (s: TextSearch): string => JSON.stringify([s.query, s.caseSensitive, s.wholeWord, s.regex]);
export const textSearch = (s: TextSearch): TextSearch => ({ query: s.query, caseSensitive: s.caseSensitive, wholeWord: s.wholeWord, regex: s.regex });

export function optionsLabel(s: SearchOptions): string {
  return [s.caseSensitive && "Match case", s.wholeWord && "Whole word", s.regex && "Regex"].filter(Boolean).join(" · ") || "Plain text";
}

export function validSavedSearch(value: unknown): value is SavedSearch {
  const v = value as SavedSearch;
  return !!v && typeof v === "object" && typeof v.id === "string" && !!v.id && typeof v.name === "string" && !!v.name.trim() && [...v.name].length <= NAME_LIMIT
    && typeof v.folder === "string" && typeof v.query === "string" && !!v.query.trim() && [...v.query].length <= QUERY_LIMIT
    && [v.caseSensitive, v.wholeWord, v.regex].every(flag => typeof flag === "boolean");
}
export const createSavedSearchStore = () => createWorkflowStore<SavedSearch>("text-searches", validSavedSearch);
export type SavedSearchStore = Pick<ReturnType<typeof createSavedSearchStore>, "items" | "loaded" | "error" | "reload" | "update" | "subscribe">;

/** Newest first, per folder, forgotten when the window closes. */
export function createRecentSearches(limit = RECENT_SEARCH_LIMIT) {
  const byFolder = new Map<string, TextSearch[]>();
  return {
    list: (folder: string): readonly TextSearch[] => byFolder.get(folder) ?? [],
    add(folder: string, search: TextSearch): void {
      const entry = textSearch(search);
      byFolder.set(folder, [entry, ...(byFolder.get(folder) ?? []).filter(s => searchKey(s) !== searchKey(entry))].slice(0, limit));
    },
    clear(folder: string): void { byFolder.delete(folder); },
  };
}
