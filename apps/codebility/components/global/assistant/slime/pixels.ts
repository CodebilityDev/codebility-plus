import { SLIME_SIZE } from "./palette";
import type { Rgb } from "./palette";

export const WIDTH = SLIME_SIZE;

export const HEIGHT = SLIME_SIZE;

export function writePixel(
  buffer: Uint8ClampedArray,
  x: number,
  y: number,
  color: Rgb,
  alpha = 1,
): void {
  if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) return;
  const index = (y * WIDTH + x) * 4;
  if (alpha >= 1) {
    buffer[index] = color[0];
    buffer[index + 1] = color[1];
    buffer[index + 2] = color[2];
    buffer[index + 3] = 255;
    return;
  }
  const source = alpha <= 0 ? 0 : alpha;
  if (source <= 0) return;
  const destination = (buffer[index + 3] ?? 0) / 255;
  const result = source + destination * (1 - source);
  buffer[index] = (color[0] * source + (buffer[index] ?? 0) * destination * (1 - source)) / result;
  buffer[index + 1] =
    (color[1] * source + (buffer[index + 1] ?? 0) * destination * (1 - source)) / result;
  buffer[index + 2] =
    (color[2] * source + (buffer[index + 2] ?? 0) * destination * (1 - source)) / result;
  buffer[index + 3] = result * 255;
}

export function writeMaskedPixel(
  buffer: Uint8ClampedArray,
  mask: Uint8Array,
  x: number,
  y: number,
  color: Rgb,
  alpha = 1,
): void {
  if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) return;
  if ((mask[y * WIDTH + x] ?? 0) === 0) return;
  writePixel(buffer, x, y, color, alpha);
}
