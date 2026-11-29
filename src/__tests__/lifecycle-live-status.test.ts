import { describe, expect, it, vi } from "vitest";
import { createLiveStatus } from "../lifecycle/live-status";
import { readProperties } from "../properties/parse";

const note = (status: string, body = "Body") => `---\nstatus: ${status}\n---\n${body}`;

describe("live status chip", () => {
  it("reads the status from unsaved text, not the index", () => {
    const live = createLiveStatus(() => readProperties);
    expect(live.status("t1", note("draft"), "current")).toBe("draft");
    expect(live.status("t1", note("current"), "draft")).toBe("current");
  });

  it("shows no status when the text has no properties or no known status", () => {
    const live = createLiveStatus(() => readProperties);
    expect(live.status("t1", "Just text", "current")).toBeNull();
    expect(live.status("t2", note("someday"), "current")).toBeNull();
  });

  it("keeps the last status while the properties are invalid", () => {
    const live = createLiveStatus(() => readProperties);
    expect(live.status("t1", note("draft"), null)).toBe("draft");
    expect(live.status("t1", "---\nstatus: [draft\n---\nBody", null)).toBe("draft");
    expect(live.status("t2", "---\nstatus: [x\n---\n", "current")).toBe("current");
  });

  it("uses the index status until the parser has loaded", () => {
    const live = createLiveStatus(() => null);
    expect(live.status("t1", note("draft"), "current")).toBe("current");
    expect(live.peek("t1")).toBeUndefined();
  });

  it("does not parse again for a body-only edit", () => {
    const read = vi.fn(readProperties);
    const live = createLiveStatus(() => read);
    live.status("t1", note("draft", "a"), null);
    live.status("t1", note("draft", "ab"), null);
    expect(read).toHaveBeenCalledTimes(1);
    expect(live.peek("t1")).toBe("draft");
    live.forget("t1");
    expect(live.peek("t1")).toBeUndefined();
  });
});
