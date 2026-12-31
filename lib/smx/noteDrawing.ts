import type { BeatQuantization } from "./rendering";
import { QUANTIZATION_COLORS } from "./rendering";
import {
  getLiftTailSprite,
  getMineSprite,
  getNoteHeadSprite,
  type SpriteRegion,
} from "./sprites";

export function drawNoteHead(
  context: CanvasRenderingContext2D,
  spriteSheet: CanvasImageSource | null,
  size: number,
  centerX: number,
  centerY: number,
  panel: number,
  quantization: BeatQuantization,
  fallbackColor: string,
): void {
  const sprite = getNoteHeadSprite(panel, quantization);

  if (!spriteSheet || !sprite) {
    context.fillStyle = fallbackColor;
    context.fillRect(centerX - size / 2, centerY - 7, size, 14);
    return;
  }

  context.save();
  context.translate(centerX, centerY);
  context.rotate((sprite.rotationDegrees * Math.PI) / 180);
  context.drawImage(
    spriteSheet,
    sprite.region.x,
    sprite.region.y,
    sprite.region.width,
    sprite.region.height,
    -size / 2,
    -size / 2,
    size,
    size,
  );
  context.restore();
}

export function drawMine(
  context: CanvasRenderingContext2D,
  spriteSheet: CanvasImageSource | null,
  size: number,
  centerX: number,
  centerY: number,
): void {
  const sprite = getMineSprite();

  if (!spriteSheet) {
    context.beginPath();
    context.fillStyle = "#e63946";
    context.arc(centerX, centerY, size / 2, 0, Math.PI * 2);
    context.fill();
    return;
  }

  context.drawImage(
    spriteSheet,
    sprite.region.x,
    sprite.region.y,
    sprite.region.width,
    sprite.region.height,
    centerX - size / 2,
    centerY - size / 2,
    size,
    size,
  );
}

export function drawLiftTail(
  context: CanvasRenderingContext2D,
  spriteSheet: CanvasImageSource | null,
  size: number,
  centerX: number,
  centerY: number,
  quantization: BeatQuantization,
): void {
  const sprite = getLiftTailSprite(quantization);

  if (!spriteSheet) {
    context.fillStyle = QUANTIZATION_COLORS[quantization];
    context.fillRect(centerX - size / 2, centerY - 7, size, 14);
    return;
  }

  context.drawImage(
    spriteSheet,
    sprite.region.x,
    sprite.region.y,
    sprite.region.width,
    sprite.region.height,
    centerX - size / 2,
    centerY - size / 2,
    size,
    size,
  );
}

export function drawObstacleBody(
  context: CanvasRenderingContext2D,
  spriteSheet: CanvasImageSource | null,
  region: SpriteRegion,
  centerX: number,
  top: number,
  size: number,
  bodyHeight: number,
): void {
  const bodyWidth = size * 0.36;

  if (!spriteSheet) {
    context.fillStyle = "#e63946";
    context.fillRect(centerX - bodyWidth / 2, top, bodyWidth, bodyHeight);
    return;
  }

  context.drawImage(
    spriteSheet,
    region.x,
    region.y,
    region.width,
    region.height,
    centerX - bodyWidth / 2,
    top,
    bodyWidth,
    bodyHeight,
  );
}
