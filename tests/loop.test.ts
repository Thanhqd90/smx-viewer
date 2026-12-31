import { describe, expect, it } from "vitest";

import {
  EMPTY_LOOP,
  getLoopRange,
  parseStoredLoopLead,
  setLoopPoint,
  snapToBeat,
} from "../lib/smx/loop";
import { parseTiming } from "../lib/smx/timing";

const timing = parseTiming({
  timing_bpms: "0=120",
  timing_stops: "",
  timing_offset_ms: 0,
});

describe("section looping", () => {
  it("snaps to the nearest beat and never before the chart", () => {
    expect(snapToBeat(2.1, timing)).toBe(4);
    expect(snapToBeat(2.4, timing)).toBe(5);
    expect(snapToBeat(-3, timing)).toBe(0);
  });

  it("needs both points before it loops", () => {
    const loop = setLoopPoint(EMPTY_LOOP, "start", 4);

    expect(getLoopRange(loop, timing, 60)).toBeNull();
    expect(getLoopRange(setLoopPoint(loop, "end", 8), timing, 60)).toEqual({
      start: 2,
      end: 4,
      sectionStart: 2,
      sectionEnd: 4,
    });
  });

  it("drops the opposite point when the order would be invalid", () => {
    const loop = { startBeat: 4, endBeat: 8 };

    expect(setLoopPoint(loop, "start", 8)).toEqual({
      startBeat: 8,
      endBeat: null,
    });
    expect(setLoopPoint(loop, "end", 4)).toEqual({
      startBeat: null,
      endBeat: 4,
    });
    expect(setLoopPoint(loop, "end", 6)).toEqual({ startBeat: 4, endBeat: 6 });
  });

  it("adds lead time around the section without leaving the audio", () => {
    const loop = { startBeat: 4, endBeat: 8 };

    expect(getLoopRange(loop, timing, 60, 1, 3)).toEqual({
      start: 1,
      end: 7,
      sectionStart: 2,
      sectionEnd: 4,
    });
    expect(getLoopRange(loop, timing, 5, 5, 5)).toMatchObject({
      start: 0,
      end: 5,
    });
  });

  it("accepts only the offered lead times", () => {
    expect(parseStoredLoopLead("3")).toBe(3);
    for (const value of [null, "9", "-1", "1.5", "abc"]) {
      expect(parseStoredLoopLead(value)).toBe(0);
    }
  });

  it("keeps the loop inside the audio", () => {
    expect(
      getLoopRange({ startBeat: 4, endBeat: 200 }, timing, 60),
    ).toMatchObject({ start: 2, end: 60 });
    expect(
      getLoopRange({ startBeat: 150, endBeat: 200 }, timing, 60),
    ).toBeNull();
  });
});
