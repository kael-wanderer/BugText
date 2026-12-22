import { describe, expect, it } from "vitest";
import { EditorState, type EditorStateConfig } from "@codemirror/state";
import { syntaxTreeAvailable } from "@codemirror/language";
import { markdown } from "@codemirror/lang-markdown";
import { liveBuild, liveDecorations } from "../editor-live-preview/extension";
import { promoteTab, reusablePreviewTab, restorableTabs } from "../tabops";

describe("temporary tab safety", () => {
  const clean = { id: "a", path: "/a.md", name: "a", dirty: false, temporary: true };
  it("never reuses dirty or pinned previews", () => {
    expect(reusablePreviewTab([{ ...clean, dirty: true }, { ...clean, pinned: true }])).toBeUndefined();
    expect(reusablePreviewTab([clean])).toBe(clean);
    expect(promoteTab(clean).temporary).toBe(false);
  });
  it("excludes clean previews while retaining recovery candidates", () => {
    expect(restorableTabs([clean, { ...clean, id: "dirty", dirty: true }]).map(t => t.id)).toEqual(["dirty"]);
  });
});

/** CodeMirror gives a new state 20 ms to parse, which a busy machine can use up; the app redraws later, a test cannot. */
function parsedState(config: EditorStateConfig): EditorState {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const state = EditorState.create(config);
    if (syntaxTreeAvailable(state, state.doc.length)) return state;
  }
  throw new Error("The document was never parsed in time.");
}

describe("source-preserving live preview", () => {
  const doc = "# Heading\n\n**bold** and *italic* and `code` and [label](note.md)\n\nend";
  it("decorates inactive Markdown without changing document bytes", () => {
    const state = parsedState({ doc, selection: { anchor: doc.length }, extensions: markdown() });
    const ranges = liveDecorations(state); expect(ranges.size).toBeGreaterThan(4);
    expect(state.doc.toString()).toBe(doc);
  });
  it("leaves selected syntax literal and ignores code fences", () => {
    const state = parsedState({ doc: "**bold**", selection: { anchor: 3 }, extensions: markdown() });
    expect(liveDecorations(state).size).toBe(0);
    const fenced = parsedState({ doc: "```\n**bold**\n```\nend", selection: { anchor: 20 }, extensions: markdown() });
    // Fence lines get a tint (line classes) but nothing inside is hidden or styled.
    const built = liveBuild(fenced);
    expect(built.hidden.size).toBe(0);
    const classes: string[] = [];
    built.decorations.between(0, fenced.doc.length, (from, to, deco) => { classes.push(from === to ? "line" : String((deco.spec as { class?: string }).class)); });
    expect(classes).toEqual(["line", "line", "line"]);
  });
});
