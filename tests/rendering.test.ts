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

  it("centers the field and narrows only the center lane", () => {
    const { lanes, noteSize, fieldWidth } = getLaneGeometry(1000, 600, 5);

    expect(noteSize).toBe(112);
    expect(lanes.map((lane) => Math.round(lane.width * 10) / 10)).toEqual([
      112, 112, 78.4, 112, 112,
    ]);
    expect(lanes[0].left).toBeCloseTo((1000 - fieldWidth) / 2);
    expect(
      laneCenterX({ lanes, noteSize, fieldWidth }, 2),
    ).toBeCloseTo(500);
  });

  it("narrows both center lanes in Full and Dual", () => {
    const narrowLanes = (tracks: number) => {
      const { lanes, noteSize } = getLaneGeometry(2000, 600, tracks);

      return lanes.flatMap((lane, index) =>
        lane.width < noteSize ? [index] : [],
      );
    };

    expect(narrowLanes(10)).toEqual([2, 7]);
    expect(narrowLanes(6)).toEqual([1, 4]);
  });

  it("grows arrows with height and shrinks them to fit", () => {
    expect(getLaneGeometry(1600, 1000, 5).noteSize).toBe(160);
    expect(getLaneGeometry(500, 600, 10).fieldWidth).toBeCloseTo(480);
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
