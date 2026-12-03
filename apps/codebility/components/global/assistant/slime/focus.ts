import type { Rgb } from "./palette";

const OUTLINE_ALPHA = 128;
const OUTLINE_WIDTH = 2;
const OUTLINE_COLOR: Rgb = [255, 255, 255];

function touchesTransparency(
  frame: Uint8ClampedArray,
  size: number,
  x: number,
  y: number,
): boolean {
  for (let offsetY = -OUTLINE_WIDTH; offsetY <= OUTLINE_WIDTH; offsetY += 1) {
    for (let offsetX = -OUTLINE_WIDTH; offsetX <= OUTLINE_WIDTH; offsetX += 1) {
      const neighborX = x + offsetX;
      const neighborY = y + offsetY;

      if (
        neighborX < 0 ||
        neighborY < 0 ||
        neighborX >= size ||
        neighborY >= size
      ) {
        return true;
      }

      if ((frame[(neighborY * size + neighborX) * 4 + 3] ?? 0) <= OUTLINE_ALPHA) {
        return true;
      }
    }
  }

  return false;
}

export function applyFocusOutline(
  frame: Uint8ClampedArray,
  size: number,
  color: Rgb = OUTLINE_COLOR,
): Uint8ClampedArray {
  const source = new Uint8ClampedArray(frame);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = (y * size + x) * 4;

      if ((source[index + 3] ?? 0) <= OUTLINE_ALPHA) continue;
      if (!touchesTransparency(source, size, x, y)) continue;

      frame[index] = color[0];
      frame[index + 1] = color[1];
      frame[index + 2] = color[2];
      frame[index + 3] = 255;
    }
  }

  return frame;
}
