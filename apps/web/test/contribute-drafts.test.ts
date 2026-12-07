import { describe, expect, test } from "bun:test";
import {
  clearAllReportDrafts,
  clearReportDraft,
  multiplayerObservation,
  readReportDraft,
  readSavedDrafts,
} from "../src/features/contribute/drafts";

function storage(entries: Record<string, string>): Storage {
  const map = new Map(Object.entries(entries));
  return {
    get length() { return map.size; },
    key: (index) => [...map.keys()][index] ?? null,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => { map.set(key, value); },
    removeItem: (key) => { map.delete(key); },
    clear: () => { map.clear(); },
  };
}

describe("saved report drafts", () => {
  test("shows only valid drafts for the signed-in account and clamps the saved step", () => {
    const data = storage({
      "protonlog:report-draft:v1:alice:10": JSON.stringify({ version: 1, draft: { step: 3 } }),
      "protonlog:report-draft:v1:alice:20": JSON.stringify({ version: 1, draft: { step: 99 } }),
      "protonlog:report-draft:v1:bob:30": JSON.stringify({ version: 1, draft: { step: 1 } }),
      "protonlog:report-draft:v1:alice:bad": JSON.stringify({ version: 1, draft: {} }),
      "protonlog:report-draft:v1:alice:40": "{",
      "protonlog:report-draft:v1:alice:50": JSON.stringify({ version: 2, draft: {} }),
    });
    expect(readSavedDrafts(data, "alice", 7)).toEqual([{ appId: "10", step: 3 }, { appId: "20", step: 6 }]);
    expect(readSavedDrafts(data, "bob", 7)).toEqual([{ appId: "30", step: 1 }]);
  });

  test("handles unavailable browser storage", () => {
    const blocked = { get length(): number { throw new Error("blocked"); } } as Storage;
    expect(readSavedDrafts(blocked, "alice", 7)).toEqual([]);
  });

  test("reopens older drafts and prefers the newer draft when both versions exist", () => {
    const data = storage({
      "protonlog:report-draft:v1:alice:10": JSON.stringify({ version: 1, draft: { step: 1 } }),
      "protonlog:report-draft:v4:alice:10": JSON.stringify({ version: 4, draft: { step: 5 } }),
      "protonlog:report-draft:v1:alice:20": JSON.stringify({ version: 1, draft: { step: 2 } }),
    });
    expect(readSavedDrafts(data, "alice", 7)).toEqual([{ appId: "10", step: 5 }, { appId: "20", step: 2 }]);
    expect(readReportDraft(data, "alice", 10)).toEqual({ step: 5 });
    expect(readReportDraft(data, "alice", 20)).toEqual({ step: 2 });

    clearReportDraft(data, "alice", 10);
    expect(readReportDraft(data, "alice", 10)).toBeUndefined();
  });

  test("clears every saved report draft on sign-out but leaves other storage alone", () => {
    const data = storage({
      "protonlog:report-draft:v4:alice:10": JSON.stringify({ version: 4, draft: { step: 2 } }),
      "protonlog:report-draft:v1:bob:20": JSON.stringify({ version: 1, draft: { step: 1 } }),
      "protonlog:theme": "dark",
      "unrelated": "keep me",
    });
    clearAllReportDrafts(data);
    expect(data.getItem("protonlog:report-draft:v4:alice:10")).toBeNull();
    expect(data.getItem("protonlog:report-draft:v1:bob:20")).toBeNull();
    expect(data.getItem("protonlog:theme")).toBe("dark");
    expect(data.getItem("unrelated")).toBe("keep me");
  });

  test("clearing drafts never blocks sign-out when storage is unavailable", () => {
    const blocked = {
      get length(): number { throw new Error("blocked"); },
      key: () => { throw new Error("blocked"); },
      removeItem: () => { throw new Error("blocked"); },
    } as unknown as Storage;
    expect(() => clearAllReportDrafts(blocked)).not.toThrow();
  });
});

describe("multiplayer draft answers", () => {
  test("preserves a saved binary answer when the new questions are unanswered", () => {
    expect(multiplayerObservation(undefined, "issue", "Couldn't join")).toEqual({
      status: "issue",
      note: "Couldn't join",
    });
  });

  test("distinguishes untested multiplayer from a failed connection", () => {
    expect(multiplayerObservation({ attempted: false, played: true }, "", "Old note")).toEqual({ attempted: false });
    expect(multiplayerObservation({ attempted: true }, "", undefined)).toBeUndefined();
    expect(multiplayerObservation({ attempted: true, played: false }, "", "Couldn't join")).toEqual({
      attempted: true,
      played: false,
      status: "issue",
      note: "Couldn't join",
    });
  });

  test("retains notes and ratings even when multiplayer worked", () => {
    expect(multiplayerObservation({ attempted: true, played: true, appraisal: "good" }, "", "  No lag  ")).toEqual({
      attempted: true,
      played: true,
      appraisal: "good",
      status: "ok",
      note: "No lag",
    });
    expect(multiplayerObservation({ attempted: true, played: true, appraisal: "weak" }, "", undefined)?.status)
      .toBe("issue");
  });
});
