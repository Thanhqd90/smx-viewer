import { beatToSeconds, secondsToBeat, type SMXTiming } from "./timing";

export interface LoopPoints {
  startBeat: number | null;
  endBeat: number | null;
}

export interface LoopRange {
  // What plays on each pass, including the lead-in and lead-out.
  start: number;
  end: number;
  // The part between A and B.
  sectionStart: number;
  sectionEnd: number;
}

export const LOOP_LEAD_SECONDS = [0, 1, 2, 3, 4, 5] as const;

export function parseStoredLoopLead(value: string | null): number {
  const seconds = Number(value);

  return LOOP_LEAD_SECONDS.some((option) => option === seconds) ? seconds : 0;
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
  leadIn = 0,
  leadOut = 0,
): LoopRange | null {
  if (loop.startBeat === null || loop.endBeat === null || !(duration > 0)) {
    return null;
  }

  const sectionStart = Math.max(0, beatToSeconds(loop.startBeat, timing));
  const sectionEnd = Math.min(duration, beatToSeconds(loop.endBeat, timing));

  if (sectionEnd <= sectionStart) {
    return null;
  }

  return {
    start: Math.max(0, sectionStart - leadIn),
    end: Math.min(duration, sectionEnd + leadOut),
    sectionStart,
    sectionEnd,
  };
}
