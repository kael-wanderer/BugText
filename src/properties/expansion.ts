// Which tabs have their properties card expanded. Kept apart from the card so the
// startup code can forget a closed tab without loading the card and its YAML code.

export const expandedTabs = new Set<string>();

/** Drops a closed tab's expanded state. Moving a tab between panes keeps its id, so the state follows it. */
export function forgetPropertiesExpansion(id: string): void { expandedTabs.delete(id); }
