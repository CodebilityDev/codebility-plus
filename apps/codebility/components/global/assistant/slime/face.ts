import { clamp, clamp01 } from "./motion";
import type { Rgb, SlimeExpression, SlimePalette } from "./palette";
import { HEIGHT, WIDTH, writeMaskedPixel } from "./pixels";

export interface FaceGeometry {
  centerX: number;
  centerY: number;
  lean: number;
  time: number;
  melted: boolean;
  ground: number;
}

type Pattern = readonly (readonly number[])[];

const EYE_OFFSET = 15;
const EYE_RISE = 12;
const MOUTH_DROP = 6;
const EYE_WIDTH = 9;
const LID_ROWS = 9;
const MELT_EYE_OFFSET = 10;

const ROUND_EYE: Pattern = [
  [2, 3, 4, 5, 6],
  [1, 2, 3, 4, 5, 6, 7],
  [0, 1, 2, 3, 4, 5, 6, 7, 8],
  [0, 1, 2, 3, 4, 5, 6, 7, 8],
  [0, 1, 2, 3, 4, 5, 6, 7, 8],
  [0, 1, 2, 3, 4, 5, 6, 7, 8],
  [0, 1, 2, 3, 4, 5, 6, 7, 8],
  [1, 2, 3, 4, 5, 6, 7],
  [2, 3, 4, 5, 6],
];
const EYE_SOCKET: Pattern = [
  [3, 4, 5, 6, 7],
  [2, 3, 4, 5, 6, 7, 8],
  [1, 2, 3, 4, 5, 6, 7, 8, 9],
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  [1, 2, 3, 4, 5, 6, 7, 8, 9],
  [2, 3, 4, 5, 6, 7, 8],
  [3, 4, 5, 6, 7],
];
const ARCH_EYE: Pattern = [
  [3, 4, 5],
  [1, 2, 6, 7],
  [0, 8],
];
const CLOSED_EYE: Pattern = [
  [1, 2, 3, 4, 5, 6, 7],
  [0, 8],
];
const HALF_EYE: Pattern = [
  [2, 3, 4, 5, 6],
  [1, 2, 3, 4, 5, 6, 7],
];
const SMALL_SMILE: Pattern = [
  [1, 2, 3, 4, 5],
  [0, 6],
];
const SMALL_O: Pattern = [
  [1, 2],
  [1, 2],
  [1, 2],
];
const FLAT_MOUTH: Pattern = [[0, 1, 2, 3, 4]];
const WAVY_MOUTH: Pattern = [
  [0, 2, 4, 6, 8],
  [1, 3, 5, 7],
];
const OPEN_SMILE: Pattern = [
  [1, 2, 3, 4, 5, 6, 7],
  [0, 1, 2, 3, 4, 5, 6, 7, 8],
  [0, 1, 2, 3, 4, 5, 6, 7, 8],
  [0, 1, 2, 3, 4, 5, 6, 7, 8],
  [1, 2, 3, 4, 5, 6, 7],
];
const TALK_OPEN: Pattern = [
  [1, 2, 3],
  [0, 1, 2, 3, 4],
  [1, 2, 3],
];
const TALK_WIDE: Pattern = [
  [1, 2, 3, 4, 5],
  [0, 1, 2, 3, 4, 5, 6],
  [0, 1, 2, 3, 4, 5, 6],
  [1, 2, 3, 4, 5],
];
const YAWN: Pattern = [
  [1, 2, 3, 4, 5],
  [0, 1, 2, 3, 4, 5, 6],
  [0, 1, 2, 3, 4, 5, 6],
  [1, 2, 3, 4, 5],
];
const SQUINT_EYE: Pattern = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8],
  [0, 1, 2, 3, 4, 5, 6, 7, 8],
  [0, 1, 2, 3, 4, 5, 6, 7, 8],
];
const X_THICKNESS: readonly (readonly [number, number])[] = [
  [0, 0],
  [1, 0],
  [0, 1],
];

function paintPattern(
  buffer: Uint8ClampedArray,
  mask: Uint8Array,
  originX: number,
  originY: number,
  pattern: Pattern,
  color: Rgb,
): void {
  for (let row = 0; row < pattern.length; row += 1) {
    for (const column of pattern[row] ?? []) {
      writeMaskedPixel(buffer, mask, originX + column, originY + row, color);
    }
  }
}

function paintPatternRows(
  buffer: Uint8ClampedArray,
  mask: Uint8Array,
  originX: number,
  originY: number,
  pattern: Pattern,
  color: Rgb,
  startRow: number,
): void {
  for (let row = Math.max(0, startRow); row < pattern.length; row += 1) {
    for (const column of pattern[row] ?? []) {
      writeMaskedPixel(buffer, mask, originX + column, originY + row, color);
    }
  }
}

function patternWidth(pattern: Pattern): number {
  let width = 0;
  for (const row of pattern) {
    for (const column of row) width = Math.max(width, column + 1);
  }
  return width;
}

function paintMouth(
  buffer: Uint8ClampedArray,
  mask: Uint8Array,
  centerX: number,
  topY: number,
  pattern: Pattern,
  color: Rgb,
): void {
  const originX = Math.round(centerX - Math.floor(patternWidth(pattern) / 2));
  paintPattern(buffer, mask, originX, topY, pattern, color);
}

function shadePixel(
  buffer: Uint8ClampedArray,
  mask: Uint8Array,
  x: number,
  y: number,
  factor: number,
): void {
  if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) return;
  if ((mask[y * WIDTH + x] ?? 0) === 0) return;
  const index = (y * WIDTH + x) * 4;
  buffer[index] = (buffer[index] ?? 0) * factor;
  buffer[index + 1] = (buffer[index + 1] ?? 0) * factor;
  buffer[index + 2] = (buffer[index + 2] ?? 0) * factor;
}

function paintLiddedEye(
  buffer: Uint8ClampedArray,
  mask: Uint8Array,
  originX: number,
  originY: number,
  palette: SlimePalette,
  gazeX: number,
  gazeY: number,
  lid: number,
): void {
  const covered = Math.round(clamp01(lid) * LID_ROWS);
  if (covered > 0) {
    for (let row = 0; row < covered; row += 1) {
      for (let column = -2; column <= EYE_WIDTH + 1; column += 1) {
        shadePixel(buffer, mask, originX + column, originY + row, 0.74);
      }
    }
  }
  if (covered >= LID_ROWS) {
    paintPattern(buffer, mask, originX, originY + 4, CLOSED_EYE, palette.outline);
    paintPattern(buffer, mask, originX + 1, originY + 3, CLOSED_EYE, palette.pupil);
    return;
  }
  paintPatternRows(
    buffer,
    mask,
    originX - 1,
    originY - 1,
    EYE_SOCKET,
    palette.outline,
    covered,
  );
  if (covered > 0) {
    for (let column = -1; column <= EYE_WIDTH; column += 1) {
      writeMaskedPixel(buffer, mask, originX + column, originY + covered - 1, palette.outline);
    }
  }
  paintPatternRows(buffer, mask, originX, originY, ROUND_EYE, palette.eye, covered);
  const left = clamp(
    originX + 3 + Math.round(gazeX * 1.6),
    originX + 1,
    originX + EYE_WIDTH - 4,
  );
  const top = clamp(originY + 2 + Math.round(gazeY * 2.2), originY + 1, originY + 3);
  for (let row = 0; row < 5; row += 1) {
    if (top + row - originY < covered) continue;
    for (let column = 0; column < 4; column += 1) {
      writeMaskedPixel(buffer, mask, left + column, top + row, palette.pupil);
    }
  }
  if (top - originY >= covered) {
    writeMaskedPixel(buffer, mask, left, top, palette.eye);
    writeMaskedPixel(buffer, mask, left + 1, top, palette.eye);
  }
  if (top + 4 - originY >= covered) {
    writeMaskedPixel(buffer, mask, left + 3, top + 4, palette.ramp[4] ?? palette.eye);
  }
  if (6 >= covered) {
    writeMaskedPixel(buffer, mask, originX + 6, originY + 6, palette.ramp[4] ?? palette.eye);
  }
}

function paintBrow(
  buffer: Uint8ClampedArray,
  mask: Uint8Array,
  x: number,
  y: number,
  length: number,
  slope: number,
  palette: SlimePalette,
): void {
  for (let index = 0; index < length; index += 1) {
    const offset = Math.round(slope * (index - (length - 1) / 2));
    writeMaskedPixel(buffer, mask, x + index, y + offset, palette.pupil);
    writeMaskedPixel(buffer, mask, x + index, y + offset + 1, palette.outline);
  }
}

function paintOpenSmile(
  buffer: Uint8ClampedArray,
  mask: Uint8Array,
  centerX: number,
  topY: number,
  palette: SlimePalette,
): void {
  paintMouth(buffer, mask, centerX, topY, OPEN_SMILE, palette.outline);
  paintMouth(buffer, mask, centerX, topY, OPEN_SMILE, palette.mouth);
  const originX = Math.round(centerX) - 4;
  for (let column = 3; column <= 5; column += 1) {
    writeMaskedPixel(buffer, mask, originX + column, topY + 3, palette.tongue);
  }
  writeMaskedPixel(buffer, mask, originX + 3, topY, palette.spark);
  writeMaskedPixel(buffer, mask, originX + 5, topY, palette.spark);
}

function paintTalkingMouth(
  buffer: Uint8ClampedArray,
  mask: Uint8Array,
  centerX: number,
  topY: number,
  palette: SlimePalette,
  time: number,
): void {
  const frame = 1 + (Math.floor(time * 9) % 3);
  if (frame === 1) {
    paintMouth(buffer, mask, centerX, topY, TALK_WIDE, palette.outline);
    paintMouth(buffer, mask, centerX, topY, TALK_WIDE, palette.mouth);
    writeMaskedPixel(buffer, mask, Math.round(centerX), topY + 3, palette.tongue);
    return;
  }
  if (frame === 2) {
    paintMouth(buffer, mask, centerX, topY, TALK_OPEN, palette.outline);
    paintMouth(buffer, mask, centerX, topY, TALK_OPEN, palette.mouth);
    writeMaskedPixel(buffer, mask, Math.round(centerX), topY + 2, palette.tongue);
    return;
  }
  paintMouth(buffer, mask, centerX, topY, SMALL_O, palette.outline);
  paintMouth(buffer, mask, centerX, topY, SMALL_O, palette.mouth);
}

function paintSparkle(
  buffer: Uint8ClampedArray,
  mask: Uint8Array,
  x: number,
  y: number,
  palette: SlimePalette,
): void {
  writeMaskedPixel(buffer, mask, x, y, palette.spark);
  writeMaskedPixel(buffer, mask, x + 1, y + 1, palette.accent);
}

function paintMeltedFace(
  buffer: Uint8ClampedArray,
  mask: Uint8Array,
  geometry: FaceGeometry,
  palette: SlimePalette,
): void {
  const centerX = Math.round(geometry.centerX);
  const eyeY = Math.round(geometry.centerY) - 12;
  const eyeCenters = [centerX - MELT_EYE_OFFSET, centerX + MELT_EYE_OFFSET];
  for (const eyeX of eyeCenters) {
    for (let index = 0; index < 9; index += 1) {
      for (const [offsetX, offsetY] of X_THICKNESS) {
        writeMaskedPixel(buffer, mask, eyeX - 4 + index + offsetX, eyeY - 4 + index + offsetY, palette.outline);
        writeMaskedPixel(buffer, mask, eyeX + 4 - index + offsetX, eyeY - 4 + index + offsetY, palette.outline);
      }
    }
  }
  for (const eyeX of eyeCenters) {
    for (let index = 0; index < 7; index += 1) {
      writeMaskedPixel(buffer, mask, eyeX - 3 + index, eyeY - 3 + index, palette.accent);
      writeMaskedPixel(buffer, mask, eyeX + 3 - index, eyeY - 3 + index, palette.accent);
    }
    writeMaskedPixel(buffer, mask, eyeX, eyeY, palette.spark);
  }
  paintMouth(buffer, mask, centerX, Math.round(geometry.centerY) - 1, WAVY_MOUTH, palette.accent);
}

export function drawFace(
  buffer: Uint8ClampedArray,
  mask: Uint8Array,
  geometry: FaceGeometry,
  palette: SlimePalette,
  expression: SlimeExpression,
  gazeX: number,
  gazeY: number,
  blink: number,
): void {
  if (geometry.melted) {
    paintMeltedFace(buffer, mask, geometry, palette);
    return;
  }
  const contact = clamp(geometry.ground, 0, 1);
  const lid = clamp01(Math.max(contact * 0.72, blink));
  const brows = lid < 0.55;
  const drop = Math.round(contact * 4);
  const faceX = Math.round(geometry.centerX + geometry.lean * 2);
  const top = Math.round(geometry.centerY) - EYE_RISE + drop;
  const eyeOffset = EYE_OFFSET - Math.round(contact * 3);
  const leftX = faceX - eyeOffset - 4;
  const rightX = faceX + eyeOffset - 4;
  const mouthY = Math.round(geometry.centerY) + MOUTH_DROP - Math.round(contact * 3);
  const gazeLeft = clamp(gazeX, -1, 1);
  const gazeUp = clamp(gazeY, -1, 1);
  const paintEye = (eyeX: number): void => {
    paintLiddedEye(buffer, mask, eyeX, top, palette, gazeLeft, gazeUp, lid);
  };

  switch (expression) {
    case "curious": {
      paintEye(leftX);
      paintEye(rightX);
      if (brows) {
        paintBrow(buffer, mask, leftX - 1, top - 3, 6, 0.18, palette);
        paintBrow(buffer, mask, rightX + 1, top - 5, 6, -0.22, palette);
      }
      paintMouth(buffer, mask, faceX, mouthY, SMALL_O, palette.outline);
      paintMouth(buffer, mask, faceX, mouthY, SMALL_O, palette.mouth);
      break;
    }
    case "happy": {
      paintPattern(buffer, mask, leftX, top + 1, ARCH_EYE, palette.outline);
      paintPattern(buffer, mask, rightX, top + 1, ARCH_EYE, palette.outline);
      paintPattern(buffer, mask, leftX, top, ARCH_EYE, palette.eye);
      paintPattern(buffer, mask, rightX, top, ARCH_EYE, palette.eye);
      paintOpenSmile(buffer, mask, faceX, mouthY, palette);
      break;
    }
    case "talking": {
      paintEye(leftX);
      paintEye(rightX);
      paintTalkingMouth(buffer, mask, faceX, mouthY, palette, geometry.time);
      break;
    }
    case "thinking": {
      paintEye(leftX);
      paintEye(rightX);
      if (brows) {
        paintBrow(buffer, mask, leftX, top - 3, 6, -0.34, palette);
        paintBrow(buffer, mask, rightX + 1, top - 4, 6, -0.34, palette);
      }
      paintMouth(buffer, mask, faceX + 2, mouthY, FLAT_MOUTH, palette.outline);
      break;
    }
    case "confused": {
      paintEye(leftX);
      paintPattern(buffer, mask, rightX - 1, top - 1, EYE_SOCKET, palette.outline);
      paintPattern(buffer, mask, rightX, top + 4, SQUINT_EYE, palette.eye);
      for (let column = 0; column < EYE_WIDTH; column += 1) {
        writeMaskedPixel(buffer, mask, rightX + column, top + 3, palette.outline);
      }
      for (let column = 0; column < 2; column += 1) {
        writeMaskedPixel(buffer, mask, rightX + 4 + column, top + 5, palette.pupil);
        writeMaskedPixel(buffer, mask, rightX + 4 + column, top + 6, palette.pupil);
      }
      if (brows) {
        paintBrow(buffer, mask, leftX - 1, top - 4, 6, -0.3, palette);
        paintBrow(buffer, mask, rightX + 1, top - 1, 6, 0.34, palette);
      }
      paintMouth(buffer, mask, faceX, mouthY, WAVY_MOUTH, palette.outline);
      break;
    }
    case "sleepy": {
      for (const eyeX of [leftX, rightX]) {
        paintPattern(buffer, mask, eyeX, top + 4, HALF_EYE, palette.outline);
        paintPattern(buffer, mask, eyeX, top + 3, HALF_EYE, palette.eye);
        for (let column = 0; column < EYE_WIDTH; column += 1) {
          writeMaskedPixel(buffer, mask, eyeX + column, top + 2, palette.outline);
        }
        writeMaskedPixel(buffer, mask, eyeX + 4, top + 4, palette.pupil);
        writeMaskedPixel(buffer, mask, eyeX + 5, top + 4, palette.pupil);
      }
      if (brows) {
        paintBrow(buffer, mask, leftX - 1, top, 6, 0.3, palette);
        paintBrow(buffer, mask, rightX + 1, top, 6, 0.3, palette);
      }
      const yawn = geometry.time * 0.4;
      const pattern = yawn - Math.floor(yawn) < 0.3 ? YAWN : SMALL_O;
      paintMouth(buffer, mask, faceX, mouthY, pattern, palette.outline);
      paintMouth(buffer, mask, faceX, mouthY, pattern, palette.mouth);
      break;
    }
    case "excited": {
      paintEye(leftX);
      paintEye(rightX);
      if (brows) {
        paintBrow(buffer, mask, leftX - 1, top - 5, 6, -0.24, palette);
        paintBrow(buffer, mask, rightX + 1, top - 5, 6, 0.24, palette);
      }
      paintSparkle(buffer, mask, leftX - 3, top + 5, palette);
      paintSparkle(buffer, mask, rightX + 9, top + 5, palette);
      paintOpenSmile(buffer, mask, faceX, mouthY, palette);
      break;
    }
    case "welcome": {
      paintPattern(buffer, mask, leftX, top + 1, ARCH_EYE, palette.outline);
      paintPattern(buffer, mask, rightX, top + 1, ARCH_EYE, palette.outline);
      paintPattern(buffer, mask, leftX, top, ARCH_EYE, palette.eye);
      paintPattern(buffer, mask, rightX, top, ARCH_EYE, palette.eye);
      paintSparkle(buffer, mask, leftX - 3, top + 5, palette);
      paintSparkle(buffer, mask, rightX + 9, top + 5, palette);
      paintOpenSmile(buffer, mask, faceX, mouthY, palette);
      break;
    }
    default: {
      paintEye(leftX);
      paintEye(rightX);
      paintMouth(buffer, mask, faceX, mouthY, SMALL_SMILE, palette.outline);
      paintMouth(buffer, mask, faceX, mouthY, SMALL_SMILE, palette.mouth);
      break;
    }
  }
}
