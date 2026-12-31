import { getLaneWeights, type Lane } from "./rendering";
import type { SMXTiming } from "./timing";
import type { PlayableSMXChart } from "./types";

export const BEATS_PER_MEASURE = 4;
export const BEAT_HEIGHT_PX = 22;
export const MEASURE_HEIGHT_PX = BEAT_HEIGHT_PX * BEATS_PER_MEASURE;
export const MEASURES_PER_COLUMN = 8;
export const COLUMN_HEIGHT_PX = MEASURE_HEIGHT_PX * MEASURES_PER_COLUMN;
// Lanes are one arrow wide, like the player's.
export const NOTE_SIZE_PX = 22;
export const TEMPO_BAR_WIDTH_PX = 8;
export const COLUMN_GAP_PX = 18 + TEMPO_BAR_WIDTH_PX;
export const ROW_GAP_PX = 36;
export const HEADER_HEIGHT_PX = 96;
export const PAGE_MARGIN_PX = 24;
export const TARGET_ROW_WIDTH_PX = 1400;

export function getChartMeasureCount(chart: PlayableSMXChart): number {
  const lastBeat = chart.notes.reduce(
    (max, note) => Math.max(max, note.endBeat ?? note.beat),
    0,
  );

  return Math.max(1, Math.ceil((lastBeat + 0.0001) / BEATS_PER_MEASURE));
}

// Lane positions within a column, on whole pixels so the edges stay sharp.
export function getColumnLanes(tracks: number): Lane[] {
  let position = 0;

  return getLaneWeights(tracks).map((weight) => {
    const left = Math.round(position);

    position += weight * NOTE_SIZE_PX;
    return { left, width: Math.round(position) - left };
  });
}

export interface ColumnRange {
  columnIndex: number;
  startMeasure: number;
  endMeasure: number;
  startBeat: number;
  endBeat: number;
}

export function getColumnRange(
  chart: PlayableSMXChart,
  columnIndex: number,
): ColumnRange {
  const totalMeasures = getChartMeasureCount(chart);
  const startMeasure = columnIndex * MEASURES_PER_COLUMN;
  const endMeasure = Math.min(
    startMeasure + MEASURES_PER_COLUMN,
    totalMeasures,
  );

  return {
    columnIndex,
    startMeasure,
    endMeasure,
    startBeat: startMeasure * BEATS_PER_MEASURE,
    endBeat: endMeasure * BEATS_PER_MEASURE,
  };
}

export interface StepchartLayout {
  columnWidth: number;
  columnsPerRow: number;
  totalColumns: number;
  totalRows: number;
  canvasWidth: number;
  canvasHeight: number;
  getColumnPosition: (columnIndex: number) => { x: number; y: number };
}

export function getStepchartLayout(chart: PlayableSMXChart): StepchartLayout {
  const totalMeasures = getChartMeasureCount(chart);
  const totalColumns = Math.max(
    1,
    Math.ceil(totalMeasures / MEASURES_PER_COLUMN),
  );
  const columnWidth = getColumnLanes(chart.tracks).reduce(
    (total, lane) => total + lane.width,
    0,
  );
  const columnsPerRow = Math.max(
    1,
    Math.floor((TARGET_ROW_WIDTH_PX + COLUMN_GAP_PX) / (columnWidth + COLUMN_GAP_PX)),
  );
  const totalRows = Math.ceil(totalColumns / columnsPerRow);

  const canvasWidth =
    PAGE_MARGIN_PX * 2 +
    columnsPerRow * columnWidth +
    (columnsPerRow - 1) * COLUMN_GAP_PX;
  const canvasHeight =
    HEADER_HEIGHT_PX +
    PAGE_MARGIN_PX * 2 +
    totalRows * COLUMN_HEIGHT_PX +
    (totalRows - 1) * ROW_GAP_PX;

  const getColumnPosition = (columnIndex: number) => {
    const row = Math.floor(columnIndex / columnsPerRow);
    const columnInRow = columnIndex % columnsPerRow;

    return {
      x: PAGE_MARGIN_PX + columnInRow * (columnWidth + COLUMN_GAP_PX),
      y:
        HEADER_HEIGHT_PX +
        PAGE_MARGIN_PX +
        row * (COLUMN_HEIGHT_PX + ROW_GAP_PX),
    };
  };

  return {
    columnWidth,
    columnsPerRow,
    totalColumns,
    totalRows,
    canvasWidth,
    canvasHeight,
    getColumnPosition,
  };
}

export function getTempoEventBeats(timing: SMXTiming): number[] {
  return [
    ...timing.bpms.filter((change) => change.beat > 0).map((change) => change.beat),
    ...timing.stops.map((stop) => stop.beat),
  ];
}

export function columnHasTempoEvent(
  range: ColumnRange,
  tempoEventBeats: number[],
): boolean {
  return tempoEventBeats.some(
    (beat) => beat >= range.startBeat && beat < range.endBeat,
  );
}
