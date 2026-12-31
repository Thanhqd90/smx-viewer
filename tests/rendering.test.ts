import { describe, expect, it } from "vitest";

import {
  beatToY,
  getHoldGeometry,
  getLaneGeometry,
  getPixelsPerBeat,
  isNoteVisible,
  laneCenterX,
  laneX,
} from "../lib/smx/rendering";

describe("chart rendering math", () => {
  it("centers lanes within the dynamic track count", () => {
    expect(laneX(500, 5, 0)).toBe(50);
    expect(laneX(500, 10, 9)).toBe(475);
  });

  it("places later beats below the receptor", () => {
    expect(beatToY(14, 14, 80)).toBe(80);
    expect(beatToY(14.5, 14, 80)).toBe(120);
  });

  it("keeps a hold visible when its body crosses the viewport", () => {
    expect(
      isNoteVisible(
        { beat: 10, endBeat: 15, lane: 0, type: "hold" },
        14,
        400,
        80,
      ),
    ).toBe(true);
  });

  it("centers lanes that are one arrow wide", () => {
    const geometry = getLaneGeometry(1000, 600, 5);

    expect(geometry.laneWidth).toBe(112);
    expect(geometry.left).toBe(220);
    expect(laneCenterX(geometry, 2)).toBe(500);
  });

  it("grows lanes with height and shrinks them to fit", () => {
    expect(getLaneGeometry(1600, 1000, 5).laneWidth).toBe(160);
    expect(getLaneGeometry(500, 600, 10).laneWidth).toBeCloseTo(48);
  });

  it("keeps beat spacing in proportion to the arrows", () => {
    expect(getPixelsPerBeat(200, 112)).toBe(200);
    expect(getPixelsPerBeat(200, 56)).toBe(100);
  });

  it("keeps a dedicated tail position for short holds", () => {
    expect(getHoldGeometry(100, 104, 100)).toEqual({
      top: 100,
      bodyHeight: 4,
      tailY: 104,
      tailRadius: 18,
    });
  });
});
