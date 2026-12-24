import { describe, expect, it } from "vitest";
import { taskLabel } from "../task-inbox/label";

describe("taskLabel", () => {
  it.each([
    ["Confirm [booking provider](<Project plan.md#booking>) due:2026-11-14", "Confirm booking provider"],
    ["Ask [Lan](people/Lan%20N.md \"Lan\") 📅 2026-11-14 about Sundays", "Ask Lan about Sundays"],
    ["Read [a (b)](x(1).md) and [c](d.md)", "Read a (b) and c"],
    ["Check **menu** copy", "Check menu copy"],
    ["Keep [draft] and [x] marks", "Keep [draft] and [x] marks"],
    ["Escaped \\[not a link\\](x.md)", "Escaped \\[not a link\\](x.md)"],
    ["Code `[a](b.md)` stays", "Code `[a](b.md)` stays"],
    ["Bad date due:2026-02-31", "Bad date due:2026-02-31"],
    ["Two due:2026-11-14 or due:2026-11-20", "Two or due:2026-11-20"],
    ["overdue:2026-11-14 is a word", "overdue:2026-11-14 is a word"],
    ["Verify #question", "Verify #question"],
    ["due:2026-11-14", "due:2026-11-14"],
  ])("%s", (text, label) => { expect(taskLabel(text)).toBe(label); });
});
