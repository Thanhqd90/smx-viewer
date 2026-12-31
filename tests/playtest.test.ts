import { describe, expect, it } from "vitest";

import {
  formatTimingError,
  getAverageErrorMs,
  PlaytestSession,
} from "../lib/smx/playtest";
import { parseTiming } from "../lib/smx/timing";
import type { SMXNote } from "../lib/smx/types";

// 120 BPM: one beat is half a second.
const timing = parseTiming({
  timing_bpms: "0=120",
  timing_stops: "",
  timing_offset_ms: 0,
});

function createSession(notes: SMXNote[], startTime = 0) {
  return new PlaytestSession(notes, timing, startTime, () => 0);
}

const tap = (beat: number, lane = 0): SMXNote => ({ beat, lane, type: "tap" });

describe("playtest judging", () => {
  it("counts hits, combo and signed timing error", () => {
    const session = createSession([tap(2), tap(4, 1)]);

    session.press(0, 0.97, 1);
    session.press(1, 2.05, 1);

    const { results, hitNotes } = session.getSnapshot();
    expect(results).toMatchObject({ hits: 2, misses: 0, combo: 2 });
    expect(getAverageErrorMs(results)).toBeCloseTo(10);
    expect([...hitNotes]).toEqual([0, 1]);
  });

  it("misses late notes and ignores stray or wrong-lane presses", () => {
    const session = createSession([tap(2)]);

    session.press(0, 0.5, 1);
    session.press(1, 1, 1);
    session.advance(1.1, 1);
    expect(session.getSnapshot().results).toMatchObject({ hits: 0, misses: 0 });

    session.advance(1.13, 1);
    expect(session.getSnapshot().results).toMatchObject({ hits: 0, misses: 1 });
  });

  it("judges in real time at slower playback rates", () => {
    const session = createSession([tap(2)]);

    session.press(0, 1.05, 0.5);
    expect(session.getSnapshot().results.totalErrorMs).toBeCloseTo(100);

    const missed = createSession([tap(2)]);
    missed.press(0, 1.07, 0.5);
    expect(missed.getSnapshot().results).toMatchObject({ hits: 0, misses: 1 });
  });

  it("picks the nearest of two close notes in a lane", () => {
    const session = createSession([tap(2), tap(2.25)]);

    session.press(0, 1.1, 1);
    expect([...session.getSnapshot().hitNotes]).toEqual([1]);
  });

  it("hits mines only while their lane is held", () => {
    const mines: SMXNote[] = [
      { beat: 2, lane: 0, type: "mine" },
      { beat: 4, lane: 0, type: "mine" },
    ];
    const session = createSession(mines);

    session.press(0, 0.5, 1);
    session.advance(1.01, 1);
    session.setHeld(0, false);
    session.advance(2.01, 1);
    expect(session.getSnapshot().results.minesHit).toBe(1);
  });

  it("judges only hold starts and leaves rolls, lifts and pits alone", () => {
    const session = createSession([
      { beat: 2, endBeat: 3, lane: 0, type: "hold" },
      { beat: 2, endBeat: 3, lane: 1, type: "roll" },
      { beat: 2, endBeat: 3, lane: 2, type: "lift" },
      { beat: 2, endBeat: 3, lane: 3, type: "pit" },
    ]);

    session.press(0, 1, 1);
    session.finish();
    expect(session.getSnapshot().results).toMatchObject({ hits: 1, misses: 0 });
  });

  it("starts over on a seek without counting skipped notes", () => {
    const session = createSession([tap(2), tap(20)]);

    session.press(0, 1, 1);
    session.reset(8);
    session.advance(9, 1);
    expect(session.getSnapshot().results).toMatchObject({ hits: 0, misses: 0 });
  });

  it("starts over when a finished song is replayed", () => {
    const session = createSession([tap(2)]);

    session.advance(1.5, 1);
    session.finish();
    session.advance(0, 1);
    session.press(0, 1, 1);
    expect(session.getSnapshot().results).toMatchObject({ hits: 1, misses: 0 });
  });
});

describe("playtest looping", () => {
  // Loop from beat 2 to beat 4; the note on beat 4 is outside it.
  const range = { start: 1, end: 2, sectionStart: 1, sectionEnd: 2 };

  it("keeps the finished pass and starts a fresh one", () => {
    const session = createSession([tap(2), tap(3), tap(4)], 1);
    session.setRange(range);

    session.press(0, 1, 1);
    session.advance(1.99, 1);
    session.startNextPass();

    const snapshot = session.getSnapshot();
    expect(snapshot.lastPass).toMatchObject({ hits: 1, misses: 1 });
    expect(snapshot.results).toMatchObject({ hits: 0, misses: 0 });
    expect(snapshot.hitNotes.size).toBe(0);
  });

  it("carries an early press for the loop start into the next pass", () => {
    const session = createSession([tap(2)], 1);
    session.setRange(range);

    session.press(0, 1, 1);
    session.press(0, 1.97, 1);
    session.startNextPass();

    const { results } = session.getSnapshot();
    expect(results.hits).toBe(1);
    expect(results.totalErrorMs).toBeCloseTo(-30);
  });

  it("doesn't count notes in the lead-in or lead-out", () => {
    const session = createSession([tap(1), tap(2), tap(5)], 0);
    session.setRange({ start: 0, end: 3, sectionStart: 1, sectionEnd: 2 });

    session.press(0, 0.5, 1);
    session.press(0, 1, 1);
    session.advance(2.95, 1);
    session.startNextPass();
    expect(session.getSnapshot().lastPass).toMatchObject({
      hits: 1,
      misses: 0,
    });

    session.advance(0.9, 1);
    expect(session.getSnapshot().results.misses).toBe(0);
    session.advance(1.2, 1);
    expect(session.getSnapshot().results.misses).toBe(1);
  });

  it("still accepts a late press for the end of the previous pass", () => {
    const session = createSession([tap(3.9)], 1);
    session.setRange(range);

    session.advance(1.99, 1);
    session.startNextPass();
    session.press(0, 1.02, 1);
    expect(session.getSnapshot().lastPass).toMatchObject({
      hits: 1,
      misses: 0,
    });

    session.startNextPass();
    session.advance(1.2, 1);
    expect(session.getSnapshot().lastPass).toMatchObject({
      hits: 0,
      misses: 1,
    });
  });
});

describe("timing error label", () => {
  it("names the direction", () => {
    expect(formatTimingError(-12.4)).toBe("12 ms early");
    expect(formatTimingError(8)).toBe("8 ms late");
    expect(formatTimingError(0.2)).toBe("0 ms");
  });
});
