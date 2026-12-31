import type { LoopRange } from "./loop";
import { beatToSeconds, type SMXTiming } from "./timing";
import type { SMXNote } from "./types";

// An approximate window for playtesting, not an official SMX judgment.
export const HIT_WINDOW_SECONDS = 0.12;

const TIME_EPSILON = 0.002;
const REWIND_THRESHOLD_SECONDS = 0.25;

const PENDING = 0;
const HIT = 1;
const DONE = 2;

export interface PlaytestResults {
  hits: number;
  misses: number;
  minesHit: number;
  combo: number;
  maxCombo: number;
  totalErrorMs: number;
}

export interface PlaytestFeedback {
  text: string;
  kind: "hit" | "miss";
  atMs: number;
}

export interface PlaytestSnapshot {
  results: PlaytestResults;
  lastPass: PlaytestResults | null;
  hitNotes: ReadonlySet<number>;
  heldLanes: ReadonlySet<number>;
  feedback: ReadonlyMap<number, PlaytestFeedback>;
}

interface Target {
  noteIndex: number;
  lane: number;
  time: number;
  isMine: boolean;
}

interface Pass {
  states: Uint8Array;
  results: PlaytestResults;
}

interface Match {
  pass: Pass;
  index: number;
  error: number;
}

export function formatTimingError(errorMs: number): string {
  const rounded = Math.round(errorMs);

  if (rounded === 0) {
    return "0 ms";
  }

  return `${Math.abs(rounded)} ms ${rounded < 0 ? "early" : "late"}`;
}

export function getAverageErrorMs(results: PlaytestResults): number | null {
  return results.hits > 0 ? results.totalErrorMs / results.hits : null;
}

/**
 * Judges key presses against a chart. All times are song seconds; `rate` is the
 * playback rate, so the hit window and reported errors stay in real time.
 * Rolls, lifts and mine pits aren't judged yet, and holds only need their start.
 */
export class PlaytestSession {
  private readonly targets: Target[];
  private readonly held = new Set<number>();
  private readonly feedback = new Map<number, PlaytestFeedback>();
  private range: LoopRange | null = null;
  private current: Pass;
  // The end of the previous loop pass can still be judged just after wrapping.
  private previous: Pass | null = null;
  private lastPass: PlaytestResults | null = null;
  // Early presses for the next loop pass, made just before wrapping.
  private carried: { lane: number; time: number; rate: number }[] = [];
  private position = 0;
  private dirty = false;

  constructor(
    notes: SMXNote[],
    timing: SMXTiming,
    startTime = 0,
    private readonly now: () => number = () => performance.now(),
  ) {
    this.targets = notes
      .map((note, noteIndex) => ({
        noteIndex,
        lane: note.lane,
        time: beatToSeconds(note.beat, timing),
        isMine: note.type === "mine",
        type: note.type,
      }))
      .filter(
        ({ type, time }) =>
          Number.isFinite(time) &&
          (type === "tap" || type === "hold" || type === "mine"),
      )
      .sort((first, second) => first.time - second.time);
    this.current = this.createPass(startTime);
    this.position = startTime;
  }

  setRange(range: LoopRange | null): void {
    this.range = range;
    this.previous = null;
    this.carried = [];
  }

  reset(time: number): void {
    this.current = this.createPass(time);
    this.previous = null;
    this.lastPass = null;
    this.carried = [];
    this.feedback.clear();
    this.position = time;
    this.dirty = true;
  }

  startNextPass(): void {
    if (!this.range) {
      return;
    }

    this.previous = this.current;
    this.lastPass = this.previous.results;
    this.current = this.createPass(this.range.start);
    this.position = this.range.start;
    this.dirty = true;

    const carried = this.carried;
    this.carried = [];

    for (const press of carried) {
      this.judge(press.lane, press.time, press.rate);
    }
  }

  finish(): void {
    this.sweep(this.current, Infinity, 0, false);
  }

  setHeld(lane: number, isHeld: boolean): void {
    if (isHeld !== this.held.has(lane)) {
      this.dirty = true;
    }

    if (isHeld) {
      this.held.add(lane);
    } else {
      this.held.delete(lane);
    }
  }

  releaseAll(): void {
    this.dirty ||= this.held.size > 0;
    this.held.clear();
  }

  advance(time: number, rate: number): void {
    // Replaying a finished song jumps back without going through a seek.
    if (time < this.position - REWIND_THRESHOLD_SECONDS) {
      if (!this.range || time < this.range.start - REWIND_THRESHOLD_SECONDS) {
        this.reset(time);
      }
    }

    this.position = time;

    const window = HIT_WINDOW_SECONDS * rate;

    this.sweep(this.current, time, window, true);

    if (this.previous && this.range) {
      const { start, end } = this.range;

      this.sweep(this.previous, time + end - start, window, true);

      if (time > start + window) {
        this.previous = null;
      }
    }
  }

  press(lane: number, time: number, rate: number): void {
    this.advance(time, rate);
    this.setHeld(lane, true);

    if (this.judge(lane, time, rate) || !this.range) {
      return;
    }

    const { start, end } = this.range;

    if (time > end - HIT_WINDOW_SECONDS * rate) {
      this.carried.push({ lane, time: time - end + start, rate });
    }
  }

  takeSnapshot(): PlaytestSnapshot | null {
    if (!this.dirty) {
      return null;
    }

    this.dirty = false;
    return this.getSnapshot();
  }

  getSnapshot(): PlaytestSnapshot {
    const hitNotes = new Set<number>();

    this.targets.forEach((target, index) => {
      if (this.current.states[index] === HIT) {
        hitNotes.add(target.noteIndex);
      }
    });

    return {
      results: { ...this.current.results },
      lastPass: this.lastPass && { ...this.lastPass },
      hitNotes,
      heldLanes: new Set(this.held),
      feedback: new Map(this.feedback),
    };
  }

  private createPass(startTime: number): Pass {
    return {
      states: Uint8Array.from(this.targets, (target) =>
        target.time < startTime - TIME_EPSILON ? DONE : PENDING,
      ),
      results: {
        hits: 0,
        misses: 0,
        minesHit: 0,
        combo: 0,
        maxCombo: 0,
        totalErrorMs: 0,
      },
    };
  }

  // While looping, only the notes from A up to B count.
  private isInRange(target: Target): boolean {
    return (
      !this.range ||
      (target.time >= this.range.sectionStart - TIME_EPSILON &&
        target.time < this.range.sectionEnd - TIME_EPSILON)
    );
  }

  private findMatch(
    pass: Pass,
    lane: number,
    time: number,
    window: number,
  ): Match | null {
    let match: Match | null = null;

    for (let index = 0; index < this.targets.length; index += 1) {
      const target = this.targets[index];
      const error = time - target.time;

      if (error < -window) {
        break;
      }

      if (
        error <= window &&
        target.lane === lane &&
        !target.isMine &&
        pass.states[index] === PENDING &&
        this.isInRange(target) &&
        (!match || Math.abs(error) < Math.abs(match.error))
      ) {
        match = { pass, index, error };
      }
    }

    return match;
  }

  private judge(lane: number, time: number, rate: number): boolean {
    const window = HIT_WINDOW_SECONDS * rate;
    let match = this.findMatch(this.current, lane, time, window);

    if (this.previous && this.range) {
      const late = this.findMatch(
        this.previous,
        lane,
        time + this.range.end - this.range.start,
        window,
      );

      if (late && (!match || Math.abs(late.error) < Math.abs(match.error))) {
        match = late;
      }
    }

    if (!match) {
      return false;
    }

    const { results, states } = match.pass;
    const errorMs = (match.error / rate) * 1000;

    states[match.index] = HIT;
    results.hits += 1;
    results.combo += 1;
    results.maxCombo = Math.max(results.maxCombo, results.combo);
    results.totalErrorMs += errorMs;
    this.setFeedback(lane, formatTimingError(errorMs), "hit");
    return true;
  }

  private sweep(
    pass: Pass,
    time: number,
    window: number,
    judgeMines: boolean,
  ): void {
    for (let index = 0; index < this.targets.length; index += 1) {
      const target = this.targets[index];

      if (target.time > time) {
        break;
      }

      if (pass.states[index] !== PENDING || !this.isInRange(target)) {
        continue;
      }

      if (target.isMine) {
        const isHit = judgeMines && this.held.has(target.lane);
        pass.states[index] = isHit ? HIT : DONE;

        if (isHit) {
          pass.results.minesHit += 1;
          pass.results.combo = 0;
          this.setFeedback(target.lane, "Mine", "miss");
        }
      } else if (time - target.time > window) {
        pass.states[index] = DONE;
        pass.results.misses += 1;
        pass.results.combo = 0;
        this.setFeedback(target.lane, "Miss", "miss");
      }
    }
  }

  private setFeedback(
    lane: number,
    text: string,
    kind: PlaytestFeedback["kind"],
  ): void {
    this.feedback.set(lane, { text, kind, atMs: this.now() });
    this.dirty = true;
  }
}
