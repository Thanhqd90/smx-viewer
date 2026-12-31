import {
  drawLiftTail,
  drawMine,
  drawNoteHead,
  drawObstacleBody,
} from "./noteDrawing";
import { getBeatQuantization, QUANTIZATION_COLORS, getPanel } from "./rendering";
import {
  BEAT_HEIGHT_PX,
  columnHasTempoEvent,
  getColumnRange,
  getStepchartLayout,
  getTempoEventBeats,
  LANE_WIDTH_PX,
  MEASURE_HEIGHT_PX,
  PAGE_MARGIN_PX,
  TEMPO_BAR_WIDTH_PX,
} from "./stepchart";
import {
  getLiftBodyRegion,
  getPitBodyRegion,
  getRollBodyRegion,
  SMX_ARROW_SHEET,
} from "./sprites";
import { formatBpmRange } from "./timing";
import type { PlayableSMXChart } from "./types";

const BACKGROUND_COLOR = "#101720";
const HEADER_ACCENT_COLOR = "#f4c95d";
const HEADER_TEXT_COLOR = "#eef4f1";
const HEADER_MUTED_COLOR = "#9aaeb0";
const LANE_COLOR_EVEN = "#17212b";
const LANE_COLOR_ODD = "#1d2934";
const MEASURE_BAND_COLOR = "rgba(244, 201, 93, 0.06)";
const LANE_DIVIDER_COLOR = "#344554";
const TEMPO_STEADY_COLOR = "#3ddc72";
const TEMPO_CHANGE_COLOR = "#f4e04d";
const NOTE_SIZE_SCALE = 0.82;

function loadSpriteSheet(): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Failed to load sprite sheet"));
    image.src = SMX_ARROW_SHEET.src;
  });
}

function drawHeader(
  context: CanvasRenderingContext2D,
  chart: PlayableSMXChart,
  canvasWidth: number,
): void {
  context.textAlign = "left";
  context.textBaseline = "alphabetic";

  context.fillStyle = HEADER_TEXT_COLOR;
  context.font = "bold 22px sans-serif";
  context.fillText(
    `${chart.title}${chart.artist ? ` — ${chart.artist}` : ""}`,
    PAGE_MARGIN_PX,
    32,
  );

  context.fillStyle = HEADER_ACCENT_COLOR;
  context.font = "bold 15px sans-serif";
  context.fillText(
    `${chart.mode.toUpperCase()} · Meter ${chart.meter}`,
    PAGE_MARGIN_PX,
    56,
  );

  context.fillStyle = HEADER_MUTED_COLOR;
  context.font = "13px sans-serif";
  context.fillText(formatBpmRange(chart.timing), PAGE_MARGIN_PX, 76);

  context.fillStyle = HEADER_MUTED_COLOR;
  context.font = "12px sans-serif";
  context.textAlign = "right";
  context.fillText(chart.displayId, canvasWidth - PAGE_MARGIN_PX, 32);
  context.textAlign = "left";
}

function drawColumn(
  context: CanvasRenderingContext2D,
  chart: PlayableSMXChart,
  spriteSheet: HTMLImageElement,
  columnIndex: number,
  columnX: number,
  columnY: number,
  columnWidth: number,
  tempoEventBeats: number[],
): void {
  const range = getColumnRange(chart, columnIndex);
  const measuresInColumn = range.endMeasure - range.startMeasure;
  const columnHeight = measuresInColumn * MEASURE_HEIGHT_PX;

  for (let lane = 0; lane < chart.tracks; lane += 1) {
    context.fillStyle = lane % 2 === 0 ? LANE_COLOR_EVEN : LANE_COLOR_ODD;
    context.fillRect(
      columnX + lane * LANE_WIDTH_PX,
      columnY,
      LANE_WIDTH_PX,
      columnHeight,
    );
  }

  for (let measure = 0; measure < measuresInColumn; measure += 1) {
    if (measure % 2 === 0) {
      context.fillStyle = MEASURE_BAND_COLOR;
      context.fillRect(
        columnX,
        columnY + measure * MEASURE_HEIGHT_PX,
        columnWidth,
        MEASURE_HEIGHT_PX,
      );
    }
  }

  context.strokeStyle = LANE_DIVIDER_COLOR;
  context.lineWidth = 1;
  context.strokeRect(columnX, columnY, columnWidth, columnHeight);

  const hasTempoEvent = columnHasTempoEvent(range, tempoEventBeats);
  context.fillStyle = hasTempoEvent ? TEMPO_CHANGE_COLOR : TEMPO_STEADY_COLOR;
  context.fillRect(
    columnX + columnWidth + 4,
    columnY,
    TEMPO_BAR_WIDTH_PX,
    columnHeight,
  );

  const noteSize = Math.min(LANE_WIDTH_PX * NOTE_SIZE_SCALE, 24);

  for (const note of chart.notes) {
    if (note.beat < range.startBeat || note.beat >= range.endBeat) {
      continue;
    }

    const beatInColumn = note.beat - range.startBeat;
    const centerX = columnX + (note.lane + 0.5) * LANE_WIDTH_PX;
    const startY = columnY + beatInColumn * BEAT_HEIGHT_PX;
    const quantization = getBeatQuantization(note.beat);
    const noteColor = QUANTIZATION_COLORS[quantization];

    const endBeatInColumn =
      note.endBeat !== undefined ? note.endBeat - range.startBeat : undefined;
    const endY =
      endBeatInColumn !== undefined
        ? columnY + endBeatInColumn * BEAT_HEIGHT_PX
        : undefined;

    if (note.type === "hold" && endY !== undefined) {
      context.fillStyle = "#52b788";
      context.fillRect(
        centerX - noteSize * 0.18,
        startY,
        noteSize * 0.36,
        Math.max(1, endY - startY),
      );
      drawNoteHead(
        context,
        spriteSheet,
        noteSize,
        centerX,
        startY,
        getPanel(note.lane, chart.tracks),
        quantization,
        noteColor,
      );
    } else if (note.type === "mine") {
      drawMine(context, spriteSheet, noteSize, centerX, startY);
    } else if (note.type === "pit" && endY !== undefined) {
      drawObstacleBody(
        context,
        spriteSheet,
        getPitBodyRegion(),
        centerX,
        startY,
        noteSize,
        Math.max(1, endY - startY),
      );
      drawMine(context, spriteSheet, noteSize, centerX, startY);
    } else if (note.type === "roll" && endY !== undefined) {
      drawObstacleBody(
        context,
        spriteSheet,
        getRollBodyRegion(),
        centerX,
        startY,
        noteSize,
        Math.max(1, endY - startY),
      );
      drawNoteHead(
        context,
        spriteSheet,
        noteSize,
        centerX,
        startY,
        getPanel(note.lane, chart.tracks),
        quantization,
        noteColor,
      );
    } else if (note.type === "lift" && endY !== undefined) {
      drawObstacleBody(
        context,
        spriteSheet,
        getLiftBodyRegion(),
        centerX,
        startY,
        noteSize,
        Math.max(1, endY - startY),
      );
      drawNoteHead(
        context,
        spriteSheet,
        noteSize,
        centerX,
        startY,
        getPanel(note.lane, chart.tracks),
        quantization,
        noteColor,
      );
      drawLiftTail(context, spriteSheet, noteSize, centerX, endY, quantization);
    } else if (note.type === "tap") {
      drawNoteHead(
        context,
        spriteSheet,
        noteSize,
        centerX,
        startY,
        getPanel(note.lane, chart.tracks),
        quantization,
        noteColor,
      );
    }
  }
}

export async function renderStepchartImage(
  chart: PlayableSMXChart,
): Promise<HTMLCanvasElement> {
  const spriteSheet = await loadSpriteSheet();
  const layout = getStepchartLayout(chart);
  const tempoEventBeats = getTempoEventBeats(chart.timing);

  const canvas = document.createElement("canvas");
  canvas.width = layout.canvasWidth;
  canvas.height = layout.canvasHeight;

  const context = canvas.getContext("2d");

  if (!context) {
    throw new Error("Canvas 2D context is unavailable");
  }

  context.fillStyle = BACKGROUND_COLOR;
  context.fillRect(0, 0, layout.canvasWidth, layout.canvasHeight);

  drawHeader(context, chart, layout.canvasWidth);

  for (let columnIndex = 0; columnIndex < layout.totalColumns; columnIndex += 1) {
    const { x, y } = layout.getColumnPosition(columnIndex);

    drawColumn(
      context,
      chart,
      spriteSheet,
      columnIndex,
      x,
      y,
      layout.columnWidth,
      tempoEventBeats,
    );
  }

  return canvas;
}
