import { describe, expect, it } from "vitest";
import { propertySummary } from "../properties/card";

describe("properties card summary", () => {
  it("leaves out a lifecycle status, which the chip already shows", () => {
    expect(propertySummary({ status: "current", tags: ["website", "launch"] })).toBe("#website · #launch");
    expect(propertySummary({ category: "plan", status: "Draft" })).toBe("plan");
  });

  it("keeps a status that is not a lifecycle status", () => {
    expect(propertySummary({ status: "blocked", tags: "a" })).toBe("blocked · #a");
  });

  it("falls back to the property count", () => {
    expect(propertySummary({ status: "current" })).toBe("1 property");
    expect(propertySummary({ status: "current", owner: "Minh" })).toBe("2 properties");
  });
});
