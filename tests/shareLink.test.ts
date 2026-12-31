import { describe, expect, it } from "vitest";

import { buildShareUrl, parseStartTime } from "../lib/smx/shareLink";

describe("timestamp links", () => {
  it("reads seconds and minutes", () => {
    expect(parseStartTime("45")).toBe(45);
    expect(parseStartTime("45.5")).toBe(45.5);
    expect(parseStartTime("1:30")).toBe(90);
    expect(parseStartTime(["12", "30"])).toBe(12);
  });

  it("starts from the beginning for anything else", () => {
    for (const value of [undefined, "", "abc", "-5", "1e9", "Infinity"]) {
      expect(parseStartTime(value)).toBe(0);
    }
  });

  it("builds a link that reads back to the same moment", () => {
    const url = buildShareUrl("https://example.com", "2P6-239", 45.67);

    expect(url).toBe("https://example.com/edit/2P6-239?t=45.6");
    expect(
      parseStartTime(new URL(url).searchParams.get("t") ?? undefined),
    ).toBe(45.6);
    expect(buildShareUrl("https://example.com", "2P6-239", 45.3)).toContain(
      "t=45.3",
    );
  });

  it("leaves the time out at the start", () => {
    expect(buildShareUrl("https://example.com", "2P6-239", 0.04)).toBe(
      "https://example.com/edit/2P6-239",
    );
  });
});
