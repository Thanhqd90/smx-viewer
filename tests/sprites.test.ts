import { describe, expect, it } from "vitest";

import {
  getLiftBodyRegion,
  getLiftTailSprite,
  getMineSprite,
  getNoteHeadSprite,
  getPitBodyRegion,
  getQuantizationRow,
  getRollBodyRegion,
  getSingleLaneRotation,
  SPRITE_CELL_SIZE,
} from "../lib/smx/sprites";
import { getPanel } from "../lib/smx/rendering";

describe("SMX sprite mapping", () => {
  it("maps quantization rows explicitly", () => {
    expect(getQuantizationRow("4th")).toBe(0);
    expect(getQuantizationRow("64th")).toBe(7);
    expect(getQuantizationRow("other")).toBe(8);
  });

  it("maps Single lanes to the documented rotations", () => {
    expect(getSingleLaneRotation(0)).toBe(-90);
    expect(getSingleLaneRotation(1)).toBe(180);
    expect(getSingleLaneRotation(2)).toBe(0);
    expect(getSingleLaneRotation(3)).toBe(0);
    expect(getSingleLaneRotation(4)).toBe(90);
  });

  it("uses directional and center columns without cropping padding", () => {
    expect(getNoteHeadSprite(0, "8th")).toEqual({
      region: { x: 0, y: SPRITE_CELL_SIZE, width: 128, height: 128 },
      rotationDegrees: -90,
    });
    expect(getNoteHeadSprite(2, "8th")).toEqual({
      region: { x: 128, y: SPRITE_CELL_SIZE, width: 128, height: 128 },
      rotationDegrees: 0,
    });
  });

  it("repeats the five panels for each stage in Full", () => {
    const panels = Array.from({ length: 10 }, (_, lane) => getPanel(lane, 10));

    expect(panels).toEqual([0, 1, 2, 3, 4, 0, 1, 2, 3, 4]);
  });

  it("uses only left, center and right panels in Dual", () => {
    const panels = Array.from({ length: 6 }, (_, lane) => getPanel(lane, 6));

    expect(panels).toEqual([0, 2, 4, 0, 2, 4]);
  });

  it("maps the mine icon to column 3, row 0", () => {
    expect(getMineSprite()).toEqual({
      region: { x: 384, y: 0, width: 128, height: 128 },
      rotationDegrees: 0,
    });
  });

  it("maps the pit and roll body art to their own isolated columns", () => {
    expect(getPitBodyRegion()).toEqual({
      x: 640,
      y: 0,
      width: 128,
      height: 755,
    });
    expect(getRollBodyRegion()).toEqual({
      x: 768,
      y: 0,
      width: 128,
      height: 827,
    });
  });

  it("maps the lift body to column 4 and the lift tail to column 2 per quantization row", () => {
    expect(getLiftBodyRegion()).toEqual({
      x: 512,
      y: 0,
      width: 128,
      height: 823,
    });
    expect(getLiftTailSprite("4th")).toEqual({
      region: { x: 256, y: 0, width: 128, height: 128 },
      rotationDegrees: 0,
    });
    expect(getLiftTailSprite("64th")).toEqual({
      region: { x: 256, y: SPRITE_CELL_SIZE * 7, width: 128, height: 128 },
      rotationDegrees: 0,
    });
  });
});
