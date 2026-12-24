import { describe, expect, it } from "vitest";
import { parseActions, type Recipe, type SavedAction } from "../ai/actions-store";
import { asksFirst, draftAction, draftProblem, freshAction, openDraft, resultChoices, setReads, setResult } from "../settings-screen/action-draft";
import { STARTER_ACTIONS } from "../recipes/starters";

const plain = (over: Partial<SavedAction> = {}): SavedAction => ({ id: "p", name: "P", instruction: "Do", result: "edit", input: "selection-or-note", engine: null, panel: true, ...over });
const asking = (recipe: Recipe, over: Partial<SavedAction> = {}): SavedAction => ({ id: "r", name: "R", instruction: "Do", result: "answer", input: "note", engine: null, panel: false, recipe, ...over });
const weekly: Recipe = { inputs: [{ kind: "changed", days: 7 }, { kind: "completed-tasks", days: 7 }], output: { kind: "note", path: "Reviews/{{date}}.md" }, template: "## Done" };

describe("opening and saving without a change", () => {
  it("gives back every kind of action as it was, unknown fields included", () => {
    const current = [{ kind: "current-note" as const }];
    const actions = [
      plain(), plain({ result: "answer" }), plain({ input: "note" }), plain({ input: "note", result: "answer", future: { a: 1 } }),
      asking(weekly, { future: 1 }), asking({ inputs: [{ kind: "files", paths: ["a.md"] }], output: { kind: "chat" } }),
      asking({ inputs: current, output: { kind: "note", path: "{{dir}}/{{title}} summary.md" } }),
      asking({ inputs: current, output: { kind: "properties" } }),
      asking({ inputs: current, output: { kind: "chat" } }), // asks today, so it must keep asking
      asking({ inputs: [...current, { kind: "changed", days: 3 }], output: { kind: "properties" } }),
      asking({ ...weekly, later: true } as Recipe),
      asking({ inputs: [{ kind: "current-note", later: 1 }], output: { kind: "properties", later: 2 } } as unknown as Recipe),
      ...STARTER_ACTIONS.map((s, i) => ({ ...s, id: `s${i}` })),
    ];
    for (const action of actions) expect(draftAction(openDraft(action))).toEqual(action);
  });
  it("does not change the action it was opened from", () => {
    const action = asking(structuredClone(weekly));
    const draft = openDraft(action); draft.inputs.push({ kind: "current-note" }); draft.action.name = "Other"; draft.path = "x.md";
    expect(action).toEqual(asking(weekly));
  });
});

describe("asksFirst", () => {
  it("is true exactly when the saved action has inputs and an output of its own", () => {
    for (const reads of ["selection", "note", "chosen"] as const) for (const { value } of resultChoices(reads)) {
      const draft = openDraft(plain()); setReads(draft, reads); setResult(draft, value); draft.path = "out.md";
      expect(asksFirst(draft), `${reads} ${value}`).toBe(draftAction(draft).recipe !== undefined);
    }
  });
});

describe("changing what an action reads", () => {
  it("moves an edit to Chat for chosen notes, and drops the inputs when moved back", () => {
    const draft = openDraft(plain());
    setReads(draft, "chosen");
    expect(draft.result).toBe("chat");
    expect(draftAction(draft)).toMatchObject({ result: "answer", input: "note", recipe: { inputs: [{ kind: "changed", days: 7 }], output: { kind: "chat" } } });
    setReads(draft, "selection");
    expect(draftAction(draft)).toEqual(plain({ result: "answer" }));
  });
  it("keeps inputs, path and template while the form is open", () => {
    const draft = openDraft(asking(weekly));
    setReads(draft, "selection");
    expect(draft.result).toBe("chat");
    expect("recipe" in draftAction(draft)).toBe(false);
    setReads(draft, "chosen"); setResult(draft, "note");
    expect(draftAction(draft)).toEqual(asking(weekly));
  });
  it("reads the whole note when the result is a note or properties, never a selection", () => {
    for (const result of ["note", "properties"] as const) {
      const draft = openDraft(plain()); setResult(draft, result); draft.path = "out.md";
      expect(draft.reads).toBe("note");
      expect(draftAction(draft).recipe!.inputs).toEqual([{ kind: "current-note" }]);
    }
  });
  it("offers no edit for chosen notes", () => {
    expect(resultChoices("chosen").map(c => c.value)).toEqual(["chat", "note", "properties"]);
    expect(resultChoices("selection").map(c => c.value)).toEqual(["edit", "chat", "note", "properties"]);
  });
});

describe("draftProblem", () => {
  it("says what is missing only for actions that ask first", () => {
    const draft = openDraft(plain());
    expect(draftProblem(draft)).toBeNull();
    setResult(draft, "note");
    expect(draftProblem(draft)).toBe("Enter an output path.");
    draft.path = "../x.md"; expect(draftProblem(draft)).toBe("The output path must be a Markdown note inside this folder.");
    draft.path = "{{title}}.md"; expect(draftProblem(draft)).toBeNull();
    setReads(draft, "chosen"); setResult(draft, "properties");
    expect(draftProblem(draft)).toBe("Add Current note to the inputs to change its properties.");
  });
});

describe("starters", () => {
  it("are seven actions that a file accepts", () => {
    expect(STARTER_ACTIONS.map(s => s.name)).toEqual(["Translate to English", "Formal tone", "Extract action items", "File this note", "Meeting notes → decisions, questions, tasks", "Weekly review", "Compare reports against my criteria"]);
    expect(parseActions(JSON.stringify({ version: 2, actions: STARTER_ACTIONS.map((s, i) => ({ ...s, id: `s${i}` })) }))).not.toBeNull();
  });
  it("a fresh action runs at once on the selection", () => {
    expect(freshAction()).toMatchObject({ name: "", instruction: "", result: "edit", input: "selection-or-note", engine: null, panel: true });
    expect(freshAction().recipe).toBeUndefined();
    expect(freshAction().id).not.toBe(freshAction().id);
  });
});
