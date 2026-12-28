import { beatToSeconds, secondsToBeat, type SMXTiming } from "./timing";

export interface LoopPoints {
  startBeat: number | null;
  endBeat: number | null;
}

export interface LoopRange {
  start: number;
  end: number;
}

export const EMPTY_LOOP: LoopPoints = { startBeat: null, endBeat: null };

// Loops snap to whole beats so repeats stay in time with the music.
export function snapToBeat(seconds: number, timing: SMXTiming): number {
  return Math.max(0, Math.round(secondsToBeat(seconds, timing)));
}

// The newest point wins: an opposite point that no longer fits is dropped.
export function setLoopPoint(
  loop: LoopPoints,
  point: "start" | "end",
  beat: number,
): LoopPoints {
  if (point === "start") {
    const keepEnd = loop.endBeat !== null && loop.endBeat > beat;
    return { startBeat: beat, endBeat: keepEnd ? loop.endBeat : null };
  }

  const keepStart = loop.startBeat !== null && loop.startBeat < beat;
  return { startBeat: keepStart ? loop.startBeat : null, endBeat: beat };
}

export function getLoopRange(
  loop: LoopPoints,
  timing: SMXTiming,
  duration: number,
): LoopRange | null {
  if (loop.startBeat === null || loop.endBeat === null || !(duration > 0)) {
    return null;
  }

  const start = Math.max(0, beatToSeconds(loop.startBeat, timing));
  const end = Math.min(duration, beatToSeconds(loop.endBeat, timing));

  return end > start ? { start, end } : null;
}
