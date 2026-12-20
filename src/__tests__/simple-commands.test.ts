import { describe, expect, it } from "vitest";
import { withoutProjectCommands } from "../simple-commands";

describe("Simple window palette", () => {
  it("drops project-only commands and keeps document and folder entry points", () => {
    const ids = ["view.project_overview", "file.import_web", "edit.show_tasks", "explorer", "open", "openFolder", "save", "file.switch_workspace", "recent-file:/a.txt"];
    expect(withoutProjectCommands(ids.map(id => ({ id }))).map(item => item.id))
      .toEqual(["open", "openFolder", "save", "file.switch_workspace", "recent-file:/a.txt"]);
  });
});
