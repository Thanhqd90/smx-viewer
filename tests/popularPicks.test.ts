import { describe, expect, it } from "vitest";

import type { BrowseEdit } from "../lib/smx/popular";
import { pickPopularEdits } from "../lib/smx573/popular";

function edit(index: number, title = `Song ${index}`): BrowseEdit {
  return {
    displayId: `AAA-${index}`,
    title,
    author: "Author",
    mode: "single",
    meter: 10,
    tags: [],
    publishedAt: "2026-01-01T00:00:00Z",
    likes: 1000 - index,
    playCount: 0,
    passCount: 0,
  };
}

describe("pickPopularEdits", () => {
  const catalog = Array.from({ length: 200 }, (_, index) => edit(index));

  it("picks six different edits from the most liked", () => {
    for (const value of [0, 0.5, 0.999]) {
      const picks = pickPopularEdits(catalog, () => value);

      expect(new Set(picks.map((pick) => pick.displayId)).size).toBe(6);
      expect(picks.every((pick) => pick.likes > 1000 - 60)).toBe(true);
    }
  });

  it("changes with the random source", () => {
    expect(pickPopularEdits(catalog, () => 0)).not.toEqual(
      pickPopularEdits(catalog, () => 0.5),
    );
  });

  it("shows each song once and copes with a small catalog", () => {
    const picks = pickPopularEdits([
      edit(1, "Same"),
      edit(2, "Same"),
      edit(3, "Other"),
    ]);

    expect(picks.map((pick) => pick.title).sort()).toEqual(["Other", "Same"]);
    expect(pickPopularEdits([])).toEqual([]);
  });
});
