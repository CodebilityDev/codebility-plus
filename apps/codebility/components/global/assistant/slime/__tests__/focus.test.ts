import { describe, expect, it } from "vitest";

import { applyFocusOutline } from "../focus";
import { SLIME_SIZE } from "../palette";

const SIZE = 12;
const BODY_MIN = 2;
const BODY_MAX = 9;
const BODY_COLOR = [12, 34, 56] as const;

function emptyFrame(size = SIZE): Uint8ClampedArray {
  return new Uint8ClampedArray(size * size * 4);
}

function fillBody(buffer: Uint8ClampedArray, alpha = 255): void {
  for (let y = BODY_MIN; y <= BODY_MAX; y += 1) {
    for (let x = BODY_MIN; x <= BODY_MAX; x += 1) {
      const index = (y * SIZE + x) * 4;
      buffer[index] = BODY_COLOR[0];
      buffer[index + 1] = BODY_COLOR[1];
      buffer[index + 2] = BODY_COLOR[2];
      buffer[index + 3] = alpha;
    }
  }
}

function pixelAt(
  buffer: Uint8ClampedArray,
  x: number,
  y: number,
): number[] {
  const start = (y * SIZE + x) * 4;
  return Array.from(buffer.slice(start, start + 4));
}

function bodyPixel(): number[] {
  return [BODY_COLOR[0], BODY_COLOR[1], BODY_COLOR[2], 255];
}

describe("applyFocusOutline", () => {
  it("leaves a transparent frame unchanged", () => {
    const buffer = emptyFrame();
    applyFocusOutline(buffer, SIZE);
    expect(buffer.every((value) => value === 0)).toBe(true);
  });

  it("paints a two-pixel white outline on the silhouette edge", () => {
    const buffer = emptyFrame();
    fillBody(buffer);
    applyFocusOutline(buffer, SIZE);
    expect(pixelAt(buffer, BODY_MIN, BODY_MIN)).toEqual([255, 255, 255, 255]);
    expect(pixelAt(buffer, 5, BODY_MIN)).toEqual([255, 255, 255, 255]);
    expect(pixelAt(buffer, BODY_MAX, BODY_MAX)).toEqual([255, 255, 255, 255]);
    expect(pixelAt(buffer, BODY_MIN + 1, BODY_MIN + 1)).toEqual([
      255, 255, 255, 255,
    ]);
  });

  it("leaves interior body pixels untouched", () => {
    const buffer = emptyFrame();
    fillBody(buffer);
    applyFocusOutline(buffer, SIZE);
    expect(pixelAt(buffer, 6, 6)).toEqual(bodyPixel());
    expect(pixelAt(buffer, 5, 6)).toEqual(bodyPixel());
    expect(pixelAt(buffer, 6, 5)).toEqual(bodyPixel());
  });

  it("keeps the frame length", () => {
    const buffer = emptyFrame(SLIME_SIZE);
    const output = applyFocusOutline(buffer, SLIME_SIZE);
    expect(output.length).toBe(SLIME_SIZE * SLIME_SIZE * 4);
  });

  it("uses the requested outline color", () => {
    const buffer = emptyFrame();
    fillBody(buffer);
    applyFocusOutline(buffer, SIZE, [255, 0, 0]);
    expect(pixelAt(buffer, BODY_MIN, BODY_MIN)).toEqual([255, 0, 0, 255]);
  });

  it("ignores pixels at or below the body alpha threshold", () => {
    const buffer = emptyFrame();
    fillBody(buffer, 128);
    applyFocusOutline(buffer, SIZE);
    expect(pixelAt(buffer, BODY_MIN, BODY_MIN)).toEqual([
      BODY_COLOR[0],
      BODY_COLOR[1],
      BODY_COLOR[2],
      128,
    ]);
  });
});
