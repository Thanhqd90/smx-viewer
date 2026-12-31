import type { SMXNote } from "./types";

export const PIXELS_PER_BEAT = 80;
export const NOTE_FIELD_WIDTH_RATIO = 0.96;
// The arrow size that scroll speeds are measured against.
export const REFERENCE_NOTE_SIZE = 112;
const NOTE_SIZE_HEIGHT_RATIO = 0.16;
// Measured from in-game footage, relative to the other lanes.
export const CENTER_LANE_WIDTH = 0.7;
export const QUANTIZATION_EPSILON = 0.0001;

export type BeatQuantization =
  | "4th"
  | "8th"
  | "12th"
  | "16th"
  | "24th"
  | "32nd"
  | "48th"
  | "64th"
  | "other";

const QUANTIZATION_GRIDS: readonly [BeatQuantization, number][] = [
  ["4th", 1],
  ["8th", 2],
  ["12th", 3],
  ["16th", 4],
  ["24th", 6],
  ["32nd", 8],
  ["48th", 12],
  ["64th", 16],
];

// This palette is intentionally local so it can be replaced if official SMX colors are established.
export const QUANTIZATION_COLORS: Record<BeatQuantization, string> = {
  "4th": "#f4c95d",
  "8th": "#64b5f6",
  "12th": "#b39ddb",
  "16th": "#81c784",
  "24th": "#ffb74d",
  "32nd": "#ef5350",
  "48th": "#26c6da",
  "64th": "#ec407a",
  other: "#b0bec5",
};

export function getBeatQuantization(beat: number): BeatQuantization {
  if (!Number.isFinite(beat)) {
    return "other";
  }

  const fractionalBeat = beat - Math.floor(beat);

  for (const [quantization, subdivisions] of QUANTIZATION_GRIDS) {
    const nearestGridPosition = Math.round(fractionalBeat * subdivisions);
    const nearestGridBeat = nearestGridPosition / subdivisions;

    if (Math.abs(fractionalBeat - nearestGridBeat) <= QUANTIZATION_EPSILON) {
      return quantization;
    }
  }

  return "other";
}

export function laneX(width: number, tracks: number, lane: number): number {
  return ((lane + 0.5) / tracks) * width;
}

export interface Lane {
  left: number;
  width: number;
}

export interface LaneGeometry {
  lanes: Lane[];
  noteSize: number;
  fieldWidth: number;
}

export const CENTER_PANEL = 2;

// Dual only uses the left, center and right panels of each stage.
const DUAL_PANELS = [0, 2, 4, 0, 2, 4];

// Which panel of a stage a lane belongs to: left, down, center, up, right.
export function getPanel(track: number, tracks: number): number {
  return tracks === DUAL_PANELS.length ? DUAL_PANELS[track] : track % 5;
}

// Lane widths in arrows: one each, except for the narrower center panels.
export function getLaneWeights(tracks: number): number[] {
  return Array.from({ length: tracks }, (_, track) =>
    getPanel(track, tracks) === CENTER_PANEL ? CENTER_LANE_WIDTH : 1,
  );
}

// The field is centered. Arrows grow with a taller playfield, unless that many
// lanes wouldn't fit.
export function getLaneGeometry(
  width: number,
  height: number,
  tracks: number,
): LaneGeometry {
  const weights = getLaneWeights(tracks);
  const totalWeight = weights.reduce((total, weight) => total + weight, 0);
  const noteSize = Math.min(
    (width * NOTE_FIELD_WIDTH_RATIO) / totalWeight,
    Math.max(REFERENCE_NOTE_SIZE, height * NOTE_SIZE_HEIGHT_RATIO),
  );
  const fieldWidth = noteSize * totalWeight;
  let left = (width - fieldWidth) / 2;
  const lanes = weights.map((weight) => {
    const lane = { left, width: weight * noteSize };

    left += lane.width;
    return lane;
  });

  return { lanes, noteSize, fieldWidth };
}

// Beat spacing scales with the arrows, so a scroll speed looks the same at
// every playfield size.
export function getPixelsPerBeat(
  scrollSpeed: number,
  noteSize: number,
): number {
  return (scrollSpeed * noteSize) / REFERENCE_NOTE_SIZE;
}

export function laneCenterX(geometry: LaneGeometry, lane: number): number {
  const { left, width } = geometry.lanes[lane];

  return left + width / 2;
}

export interface HoldGeometry {
  top: number;
  bodyHeight: number;
  tailY: number;
  tailRadius: number;
}

export function getHoldGeometry(
  startY: number,
  endY: number,
  noteSize: number,
): HoldGeometry {
  return {
    top: Math.min(startY, endY),
    bodyHeight: Math.max(1, Math.abs(endY - startY)),
    tailY: endY,
    tailRadius: Math.max(5, noteSize * 0.18),
  };
}

export function beatToY(
  beat: number,
  currentBeat: number,
  receptorY: number,
  pixelsPerBeat = PIXELS_PER_BEAT,
): number {
  return receptorY + (beat - currentBeat) * pixelsPerBeat;
}

export function isNoteVisible(
  note: SMXNote,
  currentBeat: number,
  viewportHeight: number,
  receptorY: number,
  pixelsPerBeat = PIXELS_PER_BEAT,
): boolean {
  const startY = beatToY(note.beat, currentBeat, receptorY, pixelsPerBeat);
  const endY =
    note.endBeat === undefined
      ? startY
      : beatToY(note.endBeat, currentBeat, receptorY, pixelsPerBeat);
  const top = Math.min(startY, endY);
  const bottom = Math.max(startY, endY);

  return bottom >= 0 && top <= viewportHeight;
}
