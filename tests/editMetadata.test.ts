import { describe, expect, it } from "vitest";

import { buildEditMetadata } from "../lib/smx573/editMetadata";
import type { EditChart573 } from "../lib/smx573/types";

const edit = {
  edit_display_id: "2P6-239",
  edit_style: "single",
  edit_author: "Adrei",
  meter: 22,
} as EditChart573;

describe("edit metadata", () => {
  it("names the song, difficulty and author", () => {
    const metadata = buildEditMetadata(edit, {
      id: 593,
      game_song_id: 1564,
      title: "Night In Motion",
      artist: "Cubic 22",
    });

    expect(metadata.title).toBe("Night In Motion – Single 22 by Adrei");
    expect(metadata.description).toContain("Cubic 22 · StepManiaX edit 2P6-239");
    expect(metadata.openGraph?.title).toBe(metadata.title);
  });

  it("falls back to the edit code without song details", () => {
    expect(buildEditMetadata(edit, null).title).toBe(
      "2P6-239 – Single 22 by Adrei",
    );
  });
});
