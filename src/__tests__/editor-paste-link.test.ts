// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { undo } from "@codemirror/commands";
import { foldCode, foldedRanges } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { createEditor } from "../editor";
import type { EditorDocumentKind } from "../editor";
import { insideInlineCode, linkForPaste } from "../editor-paste-link";

Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();

describe("linkForPaste", () => {
  it("wraps the selected words around the pasted address", () => {
    expect(linkForPaste("the report", "https://example.com/r")).toBe("[the report](https://example.com/r)");
  });
  it("keeps spaces around the selection outside the link", () => {
    expect(linkForPaste(" the report ", " https://example.com\n")).toBe(" [the report](https://example.com) ");
  });
  it("escapes brackets in the label and wraps an address with parentheses", () => {
    expect(linkForPaste("see [1]", "https://en.wikipedia.org/wiki/A_(b)")).toBe("[see \\[1\\]](<https://en.wikipedia.org/wiki/A_(b)>)");
  });
  it("pastes as usual for anything that is not one address over one line of words", () => {
    expect(linkForPaste("", "https://example.com")).toBeNull();
    expect(linkForPaste("two\nlines", "https://example.com")).toBeNull();
    expect(linkForPaste("https://old.example", "https://example.com")).toBeNull();
    expect(linkForPaste("words", "see https://example.com")).toBeNull();
    expect(linkForPaste("words", "ftp://example.com")).toBeNull();
  });
});

describe("insideInlineCode", () => {
  it("tracks backtick spans before the column", () => {
    expect(insideInlineCode("a `code` b", 4)).toBe(true);
    expect(insideInlineCode("a `code` b", 9)).toBe(false);
    expect(insideInlineCode("a \\`not code", 6)).toBe(false);
  });
});

function setup(doc: string, kind: EditorDocumentKind = "markdown") {
  const parent = document.createElement("div"); document.body.append(parent);
  const editor = createEditor(parent, vi.fn());
  editor.openState("note", doc, kind); editor.switchTo("note");
  return EditorView.findFromDOM(parent.querySelector<HTMLElement>(".cm-editor")!)!;
}

function paste(view: EditorView, text: string): Event {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", { value: { getData: (type: string) => type === "text/plain" ? text : "", files: [] } });
  view.contentDOM.dispatchEvent(event);
  return event;
}

describe("pasting an address over selected words", () => {
  it("makes a link in one undo step", () => {
    const view = setup("Read the report today.");
    view.dispatch({ selection: { anchor: 5, head: 15 } });
    expect(paste(view, "https://example.com").defaultPrevented).toBe(true);
    expect(view.state.doc.toString()).toBe("Read [the report](https://example.com) today.");
    expect(view.state.selection.main.empty).toBe(true);
    expect(view.state.selection.main.head).toBe("Read [the report](https://example.com)".length);
    undo(view);
    expect(view.state.doc.toString()).toBe("Read the report today.");
  });
  it("leaves code blocks, inline code and plain-text files to the ordinary paste", () => {
    const fenced = setup("```\nthe report\n```\n");
    fenced.dispatch({ selection: { anchor: 4, head: 14 } });
    paste(fenced, "https://example.com");
    expect(fenced.state.doc.toString()).toBe("```\nhttps://example.com\n```\n");
    const inline = setup("a `the report` b");
    inline.dispatch({ selection: { anchor: 3, head: 13 } });
    paste(inline, "https://example.com");
    expect(inline.state.doc.toString()).toBe("a `https://example.com` b");
    const plain = setup("the report", "plain");
    plain.dispatch({ selection: { anchor: 0, head: 10 } });
    paste(plain, "https://example.com");
    expect(plain.state.doc.toString()).toBe("https://example.com");
  });
});

describe("heading folds", () => {
  it("folds the section under the heading at the cursor", () => {
    const view = setup("# One\ntext\nmore\n# Two\nend\n");
    view.dispatch({ selection: { anchor: 2 } });
    expect(foldCode(view)).toBe(true);
    const folds: Array<[number, number]> = [];
    foldedRanges(view.state).between(0, view.state.doc.length, (from, to) => { folds.push([from, to]); });
    expect(folds).toEqual([[5, 15]]);
  });
});
