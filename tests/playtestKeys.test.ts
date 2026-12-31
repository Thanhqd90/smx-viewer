import { describe, expect, it } from "vitest";

import {
  assignKey,
  formatKeyCode,
  getDefaultKeys,
  getKeysForMode,
  isMappableKey,
  parseStoredKeyMaps,
} from "../lib/smx/playtestKeys";

describe("playtest keys", () => {
  it("has a unique default key for every lane", () => {
    for (const tracks of [5, 6, 10]) {
      const keys = getDefaultKeys(tracks);
      expect(keys).toHaveLength(tracks);
      expect(new Set(keys).size).toBe(tracks);
    }
  });

  it("swaps a key that another lane already uses", () => {
    expect(assignKey(["KeyD", "KeyF"], 0, "KeyF")).toEqual(["KeyF", "KeyD"]);
    expect(assignKey(["KeyD", "KeyF"], 0, "KeyZ")).toEqual(["KeyZ", "KeyF"]);
  });

  it("keeps modes separate and falls back to defaults", () => {
    const maps = { single: ["KeyA", "KeyB", "KeyC", "KeyX", "KeyZ"] };

    expect(getKeysForMode(maps, "single", 5)).toEqual(maps.single);
    expect(getKeysForMode(maps, "full", 10)).toEqual(getDefaultKeys(10));
    expect(getKeysForMode({ single: ["KeyA"] }, "single", 5)).toEqual(
      getDefaultKeys(5),
    );
  });

  it("ignores damaged stored mappings", () => {
    expect(parseStoredKeyMaps(null)).toEqual({});
    expect(parseStoredKeyMaps("not json")).toEqual({});
    expect(
      parseStoredKeyMaps(
        '{"single":["KeyA","KeyA"],"dual":[1],"full":["KeyA","KeyB"]}',
      ),
    ).toEqual({ full: ["KeyA", "KeyB"] });
  });

  it("labels keys and rejects ones the browser needs", () => {
    expect(formatKeyCode("KeyD")).toBe("D");
    expect(formatKeyCode("Numpad4")).toBe("Num 4");
    expect(formatKeyCode("ArrowLeft")).toBe("←");
    expect(isMappableKey("KeyD")).toBe(true);
    expect(isMappableKey("Escape")).toBe(false);
    expect(isMappableKey("F5")).toBe(false);
  });
});
