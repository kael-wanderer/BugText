import { describe, expect, it } from "vitest";
import { buildIndex, retrieve, retrieveScored, tokenize } from "../ai/retrieval";

const chunks = [
  { path: "/a.md", heading: "Auth", text: "login uses okta saml single sign on" },
  { path: "/b.md", heading: "Email", text: "smtp settings for outbound email relay" },
  { path: "/c.md", heading: "Okta", text: "okta okta okta provisioning and scim" },
];

describe("retrieve (BM25)", () => {
  it("returns each hit's actual retrieval score", () => {
    const index = buildIndex([
      { path: "/a.md", heading: "", text: "okta provisioning okta" },
      { path: "/b.md", heading: "", text: "okta" },
    ]);
    const hits = retrieveScored(index, "okta", 2);
    expect(hits).toHaveLength(2);
    expect(hits[0].score).toBeGreaterThan(hits[1].score);
    expect(hits[0].chunk.path).toBe(retrieve(index, "okta", 2)[0].path);
    expect(hits[0].score).not.toBe(1);
  });

  it("ranks the most relevant chunk first", () => {
    const index = buildIndex(chunks);
    const hits = retrieve(index, "okta provisioning", 3);
    expect(hits[0].path).toBe("/c.md");
  });

  it("returns at most k hits with positive score only", () => {
    const index = buildIndex(chunks);
    const hits = retrieve(index, "okta", 1);
    expect(hits).toHaveLength(1);
    expect(retrieve(index, "nonexistentterm", 5)).toEqual([]);
  });

  it("excludes the active document path", () => {
    const index = buildIndex(chunks);
    const hits = retrieve(index, "okta", 5, "/c.md");
    expect(hits.some((hit) => hit.path === "/c.md")).toBe(false);
    expect(hits[0].path).toBe("/a.md");
  });

  it("matches a note by its file name and section heading, not only its body", () => {
    const index = buildIndex([
      { path: "/f/decisions/Booking provider.md", heading: "Decision", text: "Use TableNow for online bookings." },
      { path: "/f/Daily/2026-11-15.md", heading: "2026-11-15", text: "Read the comparison on the train." },
    ]);
    const hits = retrieve(index, "what did we decide about the booking provider", 2);
    expect(hits[0].path).toBe("/f/decisions/Booking provider.md");
    expect(retrieve(index, "decision", 1)[0].path).toBe("/f/decisions/Booking provider.md");
  });

  it("does not let common words like 'the' and 'why' outrank the words that matter", () => {
    const index = buildIndex([
      { path: "/f/Launch talk.md", heading: "Why now", text: "Why did we do it? The menu is in the window and we did it on the day." },
      { path: "/f/Booking provider.md", heading: "Decision", text: "Use TableNow for online bookings, embedded on the book a table page." },
      { path: "/f/Kickoff.md", heading: "Kickoff", text: "Launch before the holiday menu." },
    ]);
    expect(retrieve(index, "Which booking provider did we pick, and why?", 1)[0].path).toBe("/f/Booking provider.md");
  });

  it("still searches when a query is made only of common words", () => {
    const index = buildIndex([{ path: "/f/a.md", heading: "", text: "why not" }, { path: "/f/b.md", heading: "", text: "menu" }]);
    expect(retrieve(index, "why", 1)[0]?.path).toBe("/f/a.md");
  });

  it("handles an empty index", () => {
    expect(retrieve(buildIndex([]), "anything", 5)).toEqual([]);
  });
});

describe("tokenize", () => {
  it("keeps Vietnamese words whole and adds a form without diacritics", () => {
    expect(tokenize("Tiếng Việt")).toEqual(["tiếng", "tieng", "việt", "viet"]);
  });
  it("does not repeat a token that has no diacritics", () => {
    expect(tokenize("sync model v2")).toEqual(["sync", "model", "v2"]);
  });
  it("treats composed and decomposed accents the same", () => {
    expect(tokenize("tiếng".normalize("NFD"))).toEqual(tokenize("tiếng".normalize("NFC")));
  });
  it("folds đ to d", () => {
    expect(tokenize("đường")).toEqual(["đường", "duong"]);
  });
  it("returns nothing for text without letters or digits", () => {
    expect(tokenize(" — … !! ")).toEqual([]);
  });
});

it("finds a Vietnamese note from a query typed without accents", () => {
  const index = buildIndex([
    { path: "a.md", heading: "", text: "Tài liệu thiết kế đồng bộ" },
    { path: "b.md", heading: "", text: "Meeting notes about export" },
  ]);
  expect(retrieve(index, "thiet ke dong bo", 1)[0].path).toBe("a.md");
  expect(retrieve(index, "thiết kế", 1)[0].path).toBe("a.md");
  expect(retrieve(index, "…", 1)).toEqual([]);
});

it("keeps Devanagari combining marks without creating a folded word", () => {
  expect(tokenize("हिन्दी")).toEqual(["हिन्दी"]);
});
it("keeps a Thai word as one token", () => {
  expect(tokenize("ภาษาไทย")).toEqual(["ภาษาไทย"]);
});
it("does not fold Cyrillic marks", () => {
  expect(tokenize("ёлка")).toEqual(["ёлка"]);
});

it.each(["thiết", "café"])("scores each distinct query term once for %s", (query) => {
  const index = buildIndex([
    { path: "a.md", heading: "", text: "thiết kế café" },
    { path: "b.md", heading: "", text: "thiet cafe notes" },
  ]);
  expect(retrieveScored(index, `${query} ${query}`, 2)).toEqual(retrieveScored(index, query, 2));
});

describe("retrieveScored within a folder", () => {
  it("ranks only chunks inside the folder, before taking the top k", async () => {
    const { buildIndex, chunkDocument, retrieveScored } = await import("../ai/retrieval");
    const index = buildIndex([
      ...chunkDocument("/notes/other/a.md", "apple apple apple apple"),
      ...chunkDocument("/notes/sub/b.md", "apple and pears"),
      ...chunkDocument("/notes/subway/c.md", "apple apple apple"),
    ]);
    const hits = retrieveScored(index, "apple", 1, undefined, "/notes/sub");
    expect(hits.map((hit) => hit.chunk.path)).toEqual(["/notes/sub/b.md"]);
  });
});
