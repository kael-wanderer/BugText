import { describe, expect, it } from "vitest";
import { freshState } from "../state";
import { eligibleSessions, type WindowSession } from "../window-sessions";

describe("window session selection", () => {
  const project = (id: string): WindowSession => ({
    id, kind: "workspace", focusedAt: 0, ui: { ...freshState(), folder: `/${id}` },
  });
  const document = freshState();
  document.windows[0].files = [{ path: "/loose.txt" }];
  const reader: WindowSession = { id: "reader", kind: "simple", focusedAt: 0, ui: document };
  const empty: WindowSession = { id: "empty", kind: "simple", focusedAt: 0, ui: freshState() };

  for (const restoreSession of [false, true]) {
    for (const reopenWorkspaceWindows of [false, true]) {
      for (const restoreSimpleWindows of [false, true]) {
        it(`selects windows with workspace=${restoreSession}, other=${reopenWorkspaceWindows}, simple=${restoreSimpleWindows}`, () => {
          const selection = eligibleSessions([reader, project("first"), empty, project("other")], {
            restoreSession, reopenWorkspaceWindows, restoreSimpleWindows,
          });
          expect(selection.map(session => session.id)).toEqual([
            ...(restoreSession ? reopenWorkspaceWindows ? ["first", "other"] : ["first"] : []),
            ...(restoreSimpleWindows ? ["reader"] : []),
          ]);
        });
      }
    }
  }
});

describe("unreadable original layout", () => {
  it("warns once per distinct value and keeps the original", async () => {
    const { firstCorruptLegacyWarning, validateLegacySession } = await import("../state");
    localStorage.setItem("bugtext.ui", "{corrupt");
    expect(validateLegacySession()).toBeNull();
    expect(firstCorruptLegacyWarning()).toBe(true);
    expect(firstCorruptLegacyWarning()).toBe(false);
    expect(localStorage.getItem("bugtext.ui")).toBe("{corrupt");
    localStorage.setItem("bugtext.ui", "[1]");
    expect(firstCorruptLegacyWarning()).toBe(true);
    localStorage.removeItem("bugtext.ui");
    localStorage.removeItem("bugtext.ui.corrupt-warned");
  });
});
