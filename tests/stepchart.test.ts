import { describe, expect, it } from "vitest";

import {
  columnHasTempoEvent,
  getChartMeasureCount,
  getColumnLanes,
  getColumnRange,
  getStepchartLayout,
  getTempoEventBeats,
  MEASURES_PER_COLUMN,
} from "../lib/smx/stepchart";
import type { SMXNote, PlayableSMXChart } from "../lib/smx/types";
import type { SMXTiming } from "../lib/smx/timing";

function chart(overrides: Partial<PlayableSMXChart>): PlayableSMXChart {
  return {
    id: 1,
    displayId: "AAA-111",
    title: "Test Song",
    artist: "Test Artist",
    author: "Test Author",
    mode: "single",
    meter: 10,
    tracks: 5,
    timing: { bpms: [{ beat: 0, bpm: 120 }], stops: [], offsetSeconds: 0 },
    audioUrl: "",
    notes: [],
    ...overrides,
  };
}

function note(overrides: Partial<SMXNote>): SMXNote {
  return { beat: 0, lane: 0, type: "tap", ...overrides };
}

describe("getColumnLanes", () => {
  it("packs lanes edge to edge with narrower centers", () => {
    const lanes = getColumnLanes(10);

    lanes.slice(1).forEach((lane, index) => {
      expect(lane.left).toBe(lanes[index].left + lanes[index].width);
    });
    expect(
      lanes.flatMap((lane, index) => (lane.width < 20 ? [index] : [])),
    ).toEqual([2, 7]);
    expect(getStepchartLayout(chart({ tracks: 5 })).columnWidth).toBe(103);
  });
});

describe("getChartMeasureCount", () => {
  it("returns 1 for an empty chart", () => {
    expect(getChartMeasureCount(chart({ notes: [] }))).toBe(1);
  });

  it("rounds up to a whole measure based on the last note beat", () => {
    // beat 17 is measure index 4 (beats 16-19), so this needs 5 measures.
    expect(
      getChartMeasureCount(chart({ notes: [note({ beat: 17 })] })),
    ).toBe(5);
  });

  it("accounts for hold/roll/lift/pit tail beats via endBeat", () => {
    expect(
      getChartMeasureCount(
        chart({ notes: [note({ beat: 0, type: "hold", endBeat: 33 })] }),
      ),
    ).toBe(9);
  });
});

describe("getColumnRange", () => {
  it("computes the measure and beat span for a column", () => {
    const testChart = chart({ notes: [note({ beat: 4 * MEASURES_PER_COLUMN * 3 })] });
    const range = getColumnRange(testChart, 1);

    expect(range.startMeasure).toBe(MEASURES_PER_COLUMN);
    expect(range.endMeasure).toBe(MEASURES_PER_COLUMN * 2);
    expect(range.startBeat).toBe(MEASURES_PER_COLUMN * 4);
    expect(range.endBeat).toBe(MEASURES_PER_COLUMN * 2 * 4);
  });

  it("clamps the final column's end measure to the chart's total measures", () => {
    const testChart = chart({ notes: [note({ beat: 4 })] }); // 2 measures total
    const range = getColumnRange(testChart, 0);

    expect(range.endMeasure).toBe(2);
  });
});

describe("getStepchartLayout", () => {
  it("places a single column at the page margin", () => {
    const testChart = chart({ notes: [note({ beat: 0 })] });
    const layout = getStepchartLayout(testChart);

    expect(layout.totalColumns).toBe(1);
    expect(layout.totalRows).toBe(1);
    expect(layout.getColumnPosition(0)).toEqual({ x: 24, y: 96 + 24 });
  });

  it("wraps columns into additional rows once a row is full", () => {
    // Enough measures to need more columns than fit in one row.
    const manyMeasures = MEASURES_PER_COLUMN * 40;
    const testChart = chart({
      notes: [note({ beat: manyMeasures * 4 - 1 })],
    });
    const layout = getStepchartLayout(testChart);

    expect(layout.totalColumns).toBe(40);
    expect(layout.totalRows).toBeGreaterThan(1);

    const lastColumnInFirstRow = layout.columnsPerRow - 1;
    const firstColumnInSecondRow = layout.columnsPerRow;

    expect(layout.getColumnPosition(lastColumnInFirstRow).y).toBe(
      layout.getColumnPosition(0).y,
    );
    expect(layout.getColumnPosition(firstColumnInSecondRow).y).toBeGreaterThan(
      layout.getColumnPosition(0).y,
    );
  });
});

describe("tempo event detection", () => {
  const timing: SMXTiming = {
    bpms: [
      { beat: 0, bpm: 120 },
      { beat: 40, bpm: 200 },
    ],
    stops: [{ beat: 90, durationSeconds: 0.5 }],
    offsetSeconds: 0,
  };

  it("collects BPM changes after beat 0 and all stops", () => {
    expect(getTempoEventBeats(timing)).toEqual([40, 90]);
  });

  it("flags a column range that contains a tempo event", () => {
    const eventBeats = getTempoEventBeats(timing);

    expect(
      columnHasTempoEvent(
        { columnIndex: 0, startMeasure: 0, endMeasure: 8, startBeat: 32, endBeat: 64 },
        eventBeats,
      ),
    ).toBe(true);
    expect(
      columnHasTempoEvent(
        { columnIndex: 1, startMeasure: 8, endMeasure: 16, startBeat: 0, endBeat: 32 },
        eventBeats,
      ),
    ).toBe(false);
  });
});
