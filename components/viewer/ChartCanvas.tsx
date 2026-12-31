"use client";

import { useEffect, useRef, useState } from "react";

import {
  drawLiftTail,
  drawMine,
  drawNoteHead,
  drawObstacleBody,
} from "@/lib/smx/noteDrawing";
import {
  beatToY,
  getHoldGeometry,
  getLaneGeometry,
  getBeatQuantization,
  getPanel,
  getPixelsPerBeat,
  isNoteVisible,
  laneCenterX,
  QUANTIZATION_COLORS,
} from "@/lib/smx/rendering";
import {
  getLiftBodyRegion,
  getPitBodyRegion,
  getRollBodyRegion,
  SMX_ARROW_SHEET,
} from "@/lib/smx/sprites";
import type { PlaytestSnapshot } from "@/lib/smx/playtest";
import type { PlayableSMXChart } from "@/lib/smx/types";

interface ChartCanvasProps {
  chart: PlayableSMXChart;
  currentBeat: number;
  scrollSpeed: number;
  loopStartBeat: number | null;
  loopEndBeat: number | null;
  playtest: PlaytestSnapshot | null;
  onClick: () => void;
  onFieldWidthChange: (width: number) => void;
}

const RECEPTOR_Y = 88;
const FEEDBACK_DURATION_MS = 700;

export default function ChartCanvas({
  chart,
  currentBeat,
  scrollSpeed,
  loopStartBeat,
  loopEndBeat,
  playtest,
  onClick,
  onFieldWidthChange,
}: ChartCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [spriteSheet, setSpriteSheet] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    const image = new Image();
    image.onload = () => setSpriteSheet(image);
    image.src = SMX_ARROW_SHEET.src;
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;

    if (!canvas) {
      return;
    }

    const resizeObserver = new ResizeObserver(() => {
      const { fieldWidth } = getLaneGeometry(
        canvas.clientWidth,
        canvas.clientHeight,
        chart.tracks,
      );

      onFieldWidthChange(fieldWidth);
    });
    resizeObserver.observe(canvas);

    return () => resizeObserver.disconnect();
  }, [chart.tracks, onFieldWidthChange]);

  useEffect(() => {
    const canvas = canvasRef.current;

    if (!canvas) {
      return;
    }

    const draw = () => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const devicePixelRatio = window.devicePixelRatio || 1;

      if (width === 0 || height === 0) {
        return;
      }

      canvas.width = Math.floor(width * devicePixelRatio);
      canvas.height = Math.floor(height * devicePixelRatio);

      const context = canvas.getContext("2d");

      if (!context) {
        return;
      }

      context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
      context.clearRect(0, 0, width, height);

      context.fillStyle = "#101720";
      context.fillRect(0, 0, width, height);

      const laneGeometry = getLaneGeometry(width, height, chart.tracks);
      const { noteSize } = laneGeometry;
      const pixelsPerBeat = getPixelsPerBeat(scrollSpeed, noteSize);

      for (const [lane, laneBounds] of laneGeometry.lanes.entries()) {
        const { left: laneLeft, width: laneWidth } = laneBounds;

        context.fillStyle = lane % 2 === 0 ? "#17212b" : "#1d2934";
        context.fillRect(laneLeft, 0, laneWidth, height);

        if (playtest?.heldLanes.has(lane)) {
          context.fillStyle = "rgba(244, 201, 93, 0.22)";
          context.fillRect(laneLeft, 0, laneWidth, height);
        }

        context.strokeStyle = "#344554";
        context.lineWidth = 1;
        context.beginPath();
        context.moveTo(laneLeft, 0);
        context.lineTo(laneLeft, height);
        context.stroke();
      }

      context.strokeStyle = "#66798a";
      context.beginPath();
      context.moveTo(width, 0);
      context.lineTo(width, height);
      context.stroke();

      context.strokeStyle = "#f4c95d";
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(0, RECEPTOR_Y);
      context.lineTo(width, RECEPTOR_Y);
      context.stroke();

      for (const [label, beat] of [
        ["A", loopStartBeat],
        ["B", loopEndBeat],
      ] as const) {
        if (beat === null) {
          continue;
        }

        const y = beatToY(beat, currentBeat, RECEPTOR_Y, pixelsPerBeat);

        context.strokeStyle = "#7cc7ff";
        context.lineWidth = 2;
        context.beginPath();
        context.moveTo(0, y);
        context.lineTo(width, y);
        context.stroke();
        context.fillStyle = "#7cc7ff";
        context.font = "bold 14px sans-serif";
        context.textAlign = "left";
        context.textBaseline = "bottom";
        context.fillText(label, 8, y - 4);
      }

      for (const [noteIndex, note] of chart.notes.entries()) {
        const isHit = playtest?.hitNotes.has(noteIndex) ?? false;
        const isHeldBody = isHit && note.type === "hold";

        // Hit notes disappear, but a hold stays at the receptor until it ends.
        if (
          isHit &&
          (!isHeldBody ||
            note.endBeat === undefined ||
            note.endBeat <= currentBeat)
        ) {
          continue;
        }

        if (
          note.type !== "tap" &&
          note.type !== "hold" &&
          note.type !== "mine" &&
          note.type !== "pit" &&
          note.type !== "roll" &&
          note.type !== "lift"
        ) {
          continue;
        }

        if (
          // Half an arrow of margin at each end, so arrows slide in and out.
          !isNoteVisible(
            note,
            currentBeat,
            height + noteSize,
            RECEPTOR_Y + noteSize / 2,
            pixelsPerBeat,
          )
        ) {
          continue;
        }

        const centerX = laneCenterX(laneGeometry, note.lane);
        const quantization = getBeatQuantization(note.beat);
        const noteColor = QUANTIZATION_COLORS[quantization];
        const startY = beatToY(
          isHeldBody ? Math.max(note.beat, currentBeat) : note.beat,
          currentBeat,
          RECEPTOR_Y,
          pixelsPerBeat,
        );

        if (note.type === "hold" && note.endBeat !== undefined) {
          const endY = beatToY(
            note.endBeat,
            currentBeat,
            RECEPTOR_Y,
            pixelsPerBeat,
          );
          const holdGeometry = getHoldGeometry(startY, endY, noteSize);

          context.fillStyle = "#52b788";
          context.fillRect(
            centerX - noteSize * 0.18,
            holdGeometry.top,
            noteSize * 0.36,
            holdGeometry.bodyHeight,
          );
          context.beginPath();
          context.fillStyle = "#b7f0cf";
          context.ellipse(
            centerX,
            holdGeometry.tailY,
            holdGeometry.tailRadius,
            holdGeometry.tailRadius * 0.7,
            0,
            0,
            Math.PI * 2,
          );
          context.fill();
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
        } else if (note.type === "pit" && note.endBeat !== undefined) {
          const endY = beatToY(
            note.endBeat,
            currentBeat,
            RECEPTOR_Y,
            pixelsPerBeat,
          );
          const holdGeometry = getHoldGeometry(startY, endY, noteSize);

          drawObstacleBody(
            context,
            spriteSheet,
            getPitBodyRegion(),
            centerX,
            holdGeometry.top,
            noteSize,
            holdGeometry.bodyHeight,
          );
          drawMine(context, spriteSheet, noteSize, centerX, startY);
        } else if (note.type === "roll" && note.endBeat !== undefined) {
          const endY = beatToY(
            note.endBeat,
            currentBeat,
            RECEPTOR_Y,
            pixelsPerBeat,
          );
          const holdGeometry = getHoldGeometry(startY, endY, noteSize);

          drawObstacleBody(
            context,
            spriteSheet,
            getRollBodyRegion(),
            centerX,
            holdGeometry.top,
            noteSize,
            holdGeometry.bodyHeight,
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

          if (note.requiredHits !== undefined) {
            const labelY = startY + noteSize * 0.42;
            const labelHeight = 16;
            const labelWidth = noteSize * 0.5;

            context.fillStyle = "#101720";
            context.fillRect(
              centerX - labelWidth / 2,
              labelY - labelHeight / 2,
              labelWidth,
              labelHeight,
            );
            context.strokeStyle = "#f4c95d";
            context.lineWidth = 1;
            context.strokeRect(
              centerX - labelWidth / 2,
              labelY - labelHeight / 2,
              labelWidth,
              labelHeight,
            );
            context.fillStyle = "#f4c95d";
            context.font = "bold 12px sans-serif";
            context.textAlign = "center";
            context.textBaseline = "middle";
            context.fillText(String(note.requiredHits), centerX, labelY + 1);
          }
        } else if (note.type === "lift" && note.endBeat !== undefined) {
          const endY = beatToY(
            note.endBeat,
            currentBeat,
            RECEPTOR_Y,
            pixelsPerBeat,
          );
          const holdGeometry = getHoldGeometry(startY, endY, noteSize);

          drawObstacleBody(
            context,
            spriteSheet,
            getLiftBodyRegion(),
            centerX,
            holdGeometry.top,
            noteSize,
            holdGeometry.bodyHeight,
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
          drawLiftTail(
            context,
            spriteSheet,
            noteSize,
            centerX,
            holdGeometry.tailY,
            quantization,
          );
        } else {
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

      if (playtest) {
        const now = performance.now();

        context.font = "bold 13px sans-serif";
        context.textAlign = "center";
        context.textBaseline = "middle";

        for (const [lane, feedback] of playtest.feedback) {
          if (now - feedback.atMs < FEEDBACK_DURATION_MS) {
            context.fillStyle = feedback.kind === "hit" ? "#b7f0cf" : "#ff9d9d";
            context.fillText(
              feedback.text,
              laneCenterX(laneGeometry, lane),
              18,
              laneGeometry.lanes[lane].width - 4,
            );
          }
        }
      }
    };

    draw();

    const resizeObserver = new ResizeObserver(draw);
    resizeObserver.observe(canvas);

    return () => resizeObserver.disconnect();
  }, [
    chart,
    currentBeat,
    loopEndBeat,
    loopStartBeat,
    playtest,
    scrollSpeed,
    spriteSheet,
  ]);

  return (
    <canvas
      ref={canvasRef}
      className="chart-canvas"
      aria-label="SMX chart"
      onClick={onClick}
    />
  );
}
