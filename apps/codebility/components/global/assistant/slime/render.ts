import { blinkAt, clamp, clamp01, glitchAt, poseAt, rand01 } from "./motion";
import type { SlimePose } from "./motion";
import { getPalette, mixRgb, SLIME_SIZE } from "./palette";
import type { Rgb, SlimePalette, SlimeState } from "./palette";

export interface SlimeFrameParams {
  state?: SlimeState;
  time?: number;
  gazeX?: number;
  gazeY?: number;
  glitch?: number;
  still?: boolean;
  seed?: number;
}

const WIDTH = SLIME_SIZE;
const HEIGHT = SLIME_SIZE;
const CENTER_X = WIDTH / 2;
const GROUND = 58;
const BODY_RADIUS_X = 18;
const BODY_RADIUS_Y = 17.5;

const BAYER_4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

interface BodyGeometry {
  radiusX: number;
  radiusY: number;
  centerY: number;
  lift: number;
  time: number;
  state: SlimeState;
}

export function bayer(x: number, y: number): number {
  const index = ((y & 3) << 2) | (x & 3);
  return ((BAYER_4[index] ?? 0) + 0.5) / 16;
}

function writePixel(buffer: Uint8ClampedArray, x: number, y: number, color: Rgb, alpha = 1): void {
  if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) return;
  const index = (y * WIDTH + x) * 4;
  if (alpha >= 1) {
    buffer[index] = color[0];
    buffer[index + 1] = color[1];
    buffer[index + 2] = color[2];
    buffer[index + 3] = 255;
    return;
  }
  const a = clamp01(alpha);
  const inverse = 1 - a;
  buffer[index] = color[0] * a + (buffer[index] ?? 0) * inverse;
  buffer[index + 1] = color[1] * a + (buffer[index + 1] ?? 0) * inverse;
  buffer[index + 2] = color[2] * a + (buffer[index + 2] ?? 0) * inverse;
  buffer[index + 3] = 255;
}

function bodyContains(px: number, py: number, geometry: BodyGeometry): boolean {
  const nx = (px + 0.5 - CENTER_X) / geometry.radiusX;
  const ny = (py + 0.5 - geometry.centerY) / geometry.radiusY;
  const wobble =
    1 +
    0.045 * Math.sin((px - CENTER_X) * 0.48 + geometry.time * 2.4) +
    0.03 * Math.sin((px - CENTER_X) * 0.21 - geometry.time * 1.7);
  const shape = Math.abs(nx) ** 2.25 + Math.abs(ny) ** 2.55 * wobble;
  if (shape <= 1 && py + 0.5 <= GROUND) return true;
  return footContains(px, py, geometry) || armContains(px, py, geometry);
}

function footContains(px: number, py: number, geometry: BodyGeometry): boolean {
  if (geometry.lift > 0.9) return false;
  const lobes: readonly (readonly [number, number, number, number])[] = [
    [CENTER_X - 11.5, GROUND - 0.4, 3.6, 2.4],
    [CENTER_X, GROUND + 0.3, 4.6, 2],
    [CENTER_X + 11.5, GROUND - 0.4, 3.6, 2.4],
  ];
  for (const [centerX, centerY, radiusX, radiusY] of lobes) {
    const dx = (px + 0.5 - centerX) / radiusX;
    const dy = (py + 0.5 - centerY) / radiusY;
    if (dx * dx + dy * dy <= 1) return true;
  }
  return false;
}

function armContains(px: number, py: number, geometry: BodyGeometry): boolean {
  if (geometry.state !== "welcome") return false;
  const wave = Math.sin(geometry.time * 8.5) * 3.2;
  const handX = (px + 0.5 - (CENTER_X + geometry.radiusX + 2.4)) / 4.2;
  const handY = (py + 0.5 - (geometry.centerY - 8 + wave)) / 4;
  if (handX * handX + handY * handY <= 1) return true;
  const wristX = (px + 0.5 - (CENTER_X + geometry.radiusX - 0.6)) / 4;
  const wristY = (py + 0.5 - (geometry.centerY - 3.5)) / 4;
  return wristX * wristX + wristY * wristY <= 1;
}

function buildMask(geometry: BodyGeometry): Uint8Array {
  const mask = new Uint8Array(WIDTH * HEIGHT);
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      mask[y * WIDTH + x] = bodyContains(x, y, geometry) ? 1 : 0;
    }
  }
  return mask;
}

function paintBackground(buffer: Uint8ClampedArray, palette: SlimePalette): void {
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const dx = (x + 0.5 - CENTER_X) / (WIDTH * 0.5);
      const dy = (y + 0.5 - 34) / (HEIGHT * 0.62);
      const radial = clamp01(1 - Math.sqrt(dx * dx + dy * dy));
      const dither = bayer(x, y);
      const glow = radial * radial * 0.34 * (dither < 0.62 ? 1 : 0.3);
      let color = mixRgb(palette.background, palette.screen, glow);
      if (x % 16 === 4 || y % 16 === 4) {
        if (dither < 0.38) color = mixRgb(color, palette.grid, 0.5);
      }
      writePixel(buffer, x, y, color);
    }
  }
}

function paintShadow(buffer: Uint8ClampedArray, palette: SlimePalette, geometry: BodyGeometry, pose: SlimePose): void {
  const airborne = clamp01(pose.lift / 9);
  const radiusX = geometry.radiusX * (1.08 - airborne * 0.4);
  const radiusY = 3.1;
  const centerY = GROUND + 1.4;
  for (let y = GROUND - 1; y <= GROUND + 5; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const dx = (x + 0.5 - CENTER_X) / radiusX;
      const dy = (y + 0.5 - centerY) / radiusY;
      const distance = dx * dx + dy * dy;
      if (distance > 1) continue;
      const strength = (1 - distance) * (0.7 - airborne * 0.4);
      if (bayer(x, y) > strength + 0.3) continue;
      writePixel(buffer, x, y, palette.shadow, 0.8);
      if (distance > 0.5) writePixel(buffer, x, y, palette.ramp[2] ?? palette.hud, 0.1);
    }
  }
}

function paintHud(buffer: Uint8ClampedArray, palette: SlimePalette, time: number): void {
  const inset = 3;
  const length = 6;
  for (let i = 0; i < length; i += 1) {
    writePixel(buffer, inset + i, inset, palette.hud, 0.55);
    writePixel(buffer, inset, inset + i, palette.hud, 0.55);
    writePixel(buffer, WIDTH - 1 - inset - i, inset, palette.hud, 0.55);
    writePixel(buffer, WIDTH - 1 - inset, inset + i, palette.hud, 0.55);
    writePixel(buffer, inset + i, HEIGHT - 1 - inset, palette.hud, 0.55);
    writePixel(buffer, inset, HEIGHT - 1 - inset - i, palette.hud, 0.55);
    writePixel(buffer, WIDTH - 1 - inset - i, HEIGHT - 1 - inset, palette.hud, 0.55);
    writePixel(buffer, WIDTH - 1 - inset, HEIGHT - 1 - inset - i, palette.hud, 0.55);
  }
  const tickAlpha = 0.3 + 0.25 * Math.sin(time * 3.2);
  writePixel(buffer, CENTER_X - 4, 2, palette.hudAccent, tickAlpha);
  writePixel(buffer, CENTER_X + 3, 2, palette.hudAccent, tickAlpha);
  for (let x = 12; x <= 51; x += 1) {
    if ((x - 12) % 4 < 2) writePixel(buffer, x, GROUND + 4, palette.hud, 0.2);
  }
  writePixel(buffer, CENTER_X - 1, GROUND + 4, palette.hudAccent, 0.45);
  writePixel(buffer, CENTER_X, GROUND + 4, palette.hudAccent, 0.45);
  const pulse = 0.35 + 0.3 * Math.sin(time * 2.1);
  writePixel(buffer, WIDTH - 7, HEIGHT - 7, palette.hudAccent, pulse);
  writePixel(buffer, WIDTH - 6, HEIGHT - 7, palette.hudAccent, pulse * 0.6);
}

function paintHalo(buffer: Uint8ClampedArray, mask: Uint8Array, palette: SlimePalette): void {
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      if ((mask[y * WIDTH + x] ?? 0) > 0) continue;
      let nearest = 9;
      for (let offsetY = -2; offsetY <= 2; offsetY += 1) {
        for (let offsetX = -2; offsetX <= 2; offsetX += 1) {
          const sampleX = x + offsetX;
          const sampleY = y + offsetY;
          if (sampleX < 0 || sampleY < 0 || sampleX >= WIDTH || sampleY >= HEIGHT) continue;
          if ((mask[sampleY * WIDTH + sampleX] ?? 0) === 0) continue;
          const reach = Math.max(Math.abs(offsetX), Math.abs(offsetY));
          if (reach < nearest) nearest = reach;
        }
      }
      if (nearest > 2) continue;
      const strength = (3 - nearest) / 3;
      if (bayer(x, y) > 0.25 + strength * 0.6) continue;
      const upperLeft = x < CENTER_X && y < HEIGHT / 2;
      const color = upperLeft ? (palette.ramp[3] ?? palette.hud) : (palette.rim[2] ?? palette.hudAccent);
      writePixel(buffer, x, y, color, 0.16 + strength * 0.26);
    }
  }
}

function paintBody(buffer: Uint8ClampedArray, mask: Uint8Array, geometry: BodyGeometry, palette: SlimePalette): void {
  const ramp = palette.ramp;
  const rimRamp = palette.rim;
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      if ((mask[y * WIDTH + x] ?? 0) === 0) continue;
      const nx = (x + 0.5 - CENTER_X) / geometry.radiusX;
      const ny = (y + 0.5 - geometry.centerY) / geometry.radiusY;
      const depth = clamp01((Math.abs(nx) ** 2.2 + Math.abs(ny) ** 2.4) ** (1 / 2.3));
      const light = clamp01(0.46 - 0.28 * nx - 0.35 * ny - 0.08 * depth);
      const specular = clamp01(1 - Math.sqrt((nx + 0.4) ** 2 + (ny + 0.46) ** 2) / 0.24);
      const value = clamp01(Math.max(light, specular));
      const dither = bayer(x, y);
      const level = clamp(Math.floor(value * ramp.length + dither - 0.5), 0, ramp.length - 1);
      let color = ramp[level] ?? palette.background;
      const rim = clamp01((nx * 0.42 + ny * 0.82) * 1.3 - 0.12);
      if (rim > 0.24 && dither < rim * 0.85) {
        const rimLevel = clamp(Math.floor(((rim - 0.24) / 0.76) * rimRamp.length + dither - 0.5), 0, rimRamp.length - 1);
        color = rimRamp[rimLevel] ?? color;
      }
      writePixel(buffer, x, y, color);
    }
  }
}

function paintOutline(buffer: Uint8ClampedArray, mask: Uint8Array, geometry: BodyGeometry, palette: SlimePalette): void {
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      if ((mask[y * WIDTH + x] ?? 0) === 0) continue;
      const left = x > 0 && (mask[y * WIDTH + x - 1] ?? 0) > 0;
      const right = x < WIDTH - 1 && (mask[y * WIDTH + x + 1] ?? 0) > 0;
      const up = y > 0 && (mask[(y - 1) * WIDTH + x] ?? 0) > 0;
      const down = y < HEIGHT - 1 && (mask[(y + 1) * WIDTH + x] ?? 0) > 0;
      if (left && right && up && down) continue;
      const nx = (x + 0.5 - CENTER_X) / geometry.radiusX;
      const ny = (y + 0.5 - geometry.centerY) / geometry.radiusY;
      const lit = nx < -0.15 && ny < 0.35;
      writePixel(buffer, x, y, lit ? palette.ramp[2] ?? palette.outline : palette.outline);
    }
  }
}

function drawEye(
  buffer: Uint8ClampedArray,
  mask: Uint8Array,
  originX: number,
  originY: number,
  open: boolean,
  happy: boolean,
  gazeX: number,
  gazeY: number,
  palette: SlimePalette,
): void {
  if (happy) {
    const pixels: readonly [number, number][] = [
      [1, 0],
      [2, 0],
      [3, 0],
      [0, 1],
      [4, 1],
    ];
    for (const [offsetX, offsetY] of pixels) {
      const x = originX + offsetX;
      const y = originY + offsetY;
      if ((mask[y * WIDTH + x] ?? 0) > 0) writePixel(buffer, x, y, palette.eye);
    }
    return;
  }
  if (!open) {
    for (let offsetX = 1; offsetX <= 3; offsetX += 1) {
      const x = originX + offsetX;
      const y = originY + 3;
      if ((mask[y * WIDTH + x] ?? 0) > 0) writePixel(buffer, x, y, palette.pupil);
    }
    return;
  }
  const rows: readonly (readonly number[])[] = [
    [1, 2, 3],
    [0, 1, 2, 3, 4],
    [0, 1, 2, 3, 4],
    [0, 1, 2, 3, 4],
    [0, 1, 2, 3, 4],
    [1, 2, 3],
  ];
  for (let row = 0; row < rows.length; row += 1) {
    const columns = rows[row] ?? [];
    for (const column of columns) {
      const x = originX + column;
      const y = originY + row;
      if ((mask[y * WIDTH + x] ?? 0) > 0) writePixel(buffer, x, y, palette.eye);
    }
  }
  const pupilX = clamp(Math.round(originX + 1.4 + gazeX * 1.3), originX + 1, originX + 3);
  const pupilY = clamp(Math.round(originY + 2.2 + gazeY * 1.1), originY + 1, originY + 3);
  for (let offsetY = 0; offsetY < 3; offsetY += 1) {
    writePixel(buffer, pupilX, pupilY + offsetY, palette.pupil);
    writePixel(buffer, pupilX + 1, pupilY + offsetY, palette.pupil);
  }
  writePixel(buffer, pupilX, pupilY, palette.ramp[4] ?? palette.eye);
}

function paintFace(
  buffer: Uint8ClampedArray,
  mask: Uint8Array,
  geometry: BodyGeometry,
  palette: SlimePalette,
  state: SlimeState,
  gazeX: number,
  gazeY: number,
  blink: number,
): void {
  const eyeY = Math.round(geometry.centerY - 5);
  const eyeOffset = 7;
  const open = blink < 0.55;
  const happy = state === "welcome";
  drawEye(buffer, mask, Math.round(CENTER_X - eyeOffset) - 2, eyeY, open, happy, gazeX, gazeY, palette);
  drawEye(buffer, mask, Math.round(CENTER_X + eyeOffset) - 2, eyeY, open, happy, gazeX, gazeY, palette);
  const mouthY = Math.round(geometry.centerY + 6);
  const mouth = palette.mouth;
  if (state === "welcome") {
    writePixel(buffer, CENTER_X - 3, mouthY, mouth);
    writePixel(buffer, CENTER_X + 3, mouthY, mouth);
    writePixel(buffer, CENTER_X - 2, mouthY + 1, mouth);
    writePixel(buffer, CENTER_X - 1, mouthY + 1, palette.eye);
    writePixel(buffer, CENTER_X, mouthY + 1, palette.eye);
    writePixel(buffer, CENTER_X + 1, mouthY + 1, palette.eye);
    writePixel(buffer, CENTER_X + 2, mouthY + 1, mouth);
    writePixel(buffer, CENTER_X - 2, mouthY + 2, mouth);
    writePixel(buffer, CENTER_X - 1, mouthY + 2, palette.tongue);
    writePixel(buffer, CENTER_X, mouthY + 2, palette.tongue);
    writePixel(buffer, CENTER_X + 1, mouthY + 2, palette.tongue);
    writePixel(buffer, CENTER_X + 2, mouthY + 2, mouth);
    return;
  }
  if (state === "hover") {
    writePixel(buffer, CENTER_X - 2, mouthY, mouth);
    writePixel(buffer, CENTER_X + 2, mouthY, mouth);
    writePixel(buffer, CENTER_X - 1, mouthY + 1, mouth);
    writePixel(buffer, CENTER_X, mouthY + 1, palette.tongue);
    writePixel(buffer, CENTER_X + 1, mouthY + 1, mouth);
    return;
  }
  if (state === "open") {
    writePixel(buffer, CENTER_X - 1, mouthY, mouth);
    writePixel(buffer, CENTER_X, mouthY, mouth);
    writePixel(buffer, CENTER_X + 1, mouthY, mouth);
    writePixel(buffer, CENTER_X - 1, mouthY + 1, mouth);
    writePixel(buffer, CENTER_X, mouthY + 1, palette.tongue);
    writePixel(buffer, CENTER_X + 1, mouthY + 1, mouth);
    return;
  }
  writePixel(buffer, CENTER_X - 2, mouthY, mouth);
  writePixel(buffer, CENTER_X + 2, mouthY, mouth);
  writePixel(buffer, CENTER_X - 1, mouthY + 1, mouth);
  writePixel(buffer, CENTER_X, mouthY + 1, mouth);
  writePixel(buffer, CENTER_X + 1, mouthY + 1, mouth);
}

function paintGlints(buffer: Uint8ClampedArray, mask: Uint8Array, geometry: BodyGeometry, palette: SlimePalette, time: number): void {
  const glintX = Math.round(CENTER_X - geometry.radiusX * 0.5);
  const glintY = Math.round(geometry.centerY - geometry.radiusY * 0.5);
  const glintPixels: readonly [number, number][] = [
    [glintX, glintY],
    [glintX + 1, glintY],
    [glintX, glintY + 1],
  ];
  for (const [x, y] of glintPixels) {
    if ((mask[y * WIDTH + x] ?? 0) > 0) writePixel(buffer, x, y, palette.spark);
  }
  const fringeX = glintX + 2;
  if (bayer(fringeX, glintY) > 0.4 && (mask[glintY * WIDTH + fringeX] ?? 0) > 0) {
    writePixel(buffer, fringeX, glintY, palette.ramp[4] ?? palette.eye);
  }
  const rimX = Math.round(CENTER_X + geometry.radiusX * 0.6);
  const rimY = Math.round(geometry.centerY + geometry.radiusY * 0.35);
  if ((mask[rimY * WIDTH + rimX] ?? 0) > 0) writePixel(buffer, rimX, rimY, palette.rim[3] ?? palette.tongue);
  if (Math.sin(time * 1.9 + 0.7) > 0.55) {
    const twinkleX = Math.round(CENTER_X + geometry.radiusX * 0.42);
    const twinkleY = Math.round(geometry.centerY - geometry.radiusY * 0.62);
    if ((mask[twinkleY * WIDTH + twinkleX] ?? 0) > 0) writePixel(buffer, twinkleX, twinkleY, palette.spark);
  }
}

function paintCrt(buffer: Uint8ClampedArray, time: number): void {
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const index = (y * WIDTH + x) * 4;
      const dx = (x + 0.5 - CENTER_X) / (WIDTH * 0.5);
      const dy = (y + 0.5 - HEIGHT / 2) / (HEIGHT * 0.5);
      const vignette = clamp01((Math.sqrt(dx * dx + dy * dy) - 0.62) / 0.5);
      let factor = 1 - vignette * 0.4;
      if ((y & 1) === 1) factor *= 0.84;
      factor *= 1 + 0.03 * Math.sin((y / HEIGHT) * Math.PI * 2 + time * 0.9);
      buffer[index] = (buffer[index] ?? 0) * factor;
      buffer[index + 1] = (buffer[index + 1] ?? 0) * factor;
      buffer[index + 2] = (buffer[index + 2] ?? 0) * factor;
    }
  }
}

function applyGlitch(buffer: Uint8ClampedArray, palette: SlimePalette, intensity: number, time: number, seed: number): void {
  if (intensity <= 0.01) return;
  const snapshot = new Uint8ClampedArray(buffer);
  const frameSeed = Math.floor(time * 24);
  const bands = 2 + Math.floor(intensity * 2);
  for (let band = 0; band < bands; band += 1) {
    const bandSeed = seed * 131 + frameSeed * 977 + band * 37;
    const row = Math.floor(rand01(bandSeed) * HEIGHT);
    const height = 1 + Math.floor(rand01(bandSeed + 1) * 4);
    const shift = Math.round((rand01(bandSeed + 2) * 2 - 1) * 4 * intensity);
    const chroma = 1 + Math.floor(rand01(bandSeed + 3) * 2);
    for (let y = row; y < Math.min(HEIGHT, row + height); y += 1) {
      for (let x = 0; x < WIDTH; x += 1) {
        const sourceX = clamp(x + shift, 0, WIDTH - 1);
        const target = (y * WIDTH + x) * 4;
        const base = (y * WIDTH + sourceX) * 4;
        const redSource = (y * WIDTH + clamp(sourceX + chroma, 0, WIDTH - 1)) * 4;
        const blueSource = (y * WIDTH + clamp(sourceX - chroma, 0, WIDTH - 1)) * 4;
        buffer[target] = snapshot[redSource] ?? 0;
        buffer[target + 1] = snapshot[base + 1] ?? 0;
        buffer[target + 2] = snapshot[blueSource + 2] ?? 0;
        buffer[target + 3] = 255;
      }
    }
  }
  if (intensity > 0.45) {
    const tearY = Math.floor(rand01(seed * 53 + frameSeed * 19) * HEIGHT);
    for (let x = 0; x < WIDTH; x += 1) {
      if (rand01(seed * 7 + frameSeed * 23 + x) > 0.82) {
        writePixel(buffer, x, tearY, palette.spark, 0.55);
      }
    }
  }
  const noise = Math.round(intensity * 8);
  for (let index = 0; index < noise; index += 1) {
    const noiseX = Math.floor(rand01(seed * 17 + frameSeed * 31 + index * 7) * WIDTH);
    const noiseY = Math.floor(rand01(seed * 29 + frameSeed * 13 + index * 11) * HEIGHT);
    const bright = rand01(seed + frameSeed + index) > 0.5;
    writePixel(buffer, noiseX, noiseY, bright ? palette.spark : (palette.rim[3] ?? palette.tongue), 0.7);
  }
}

export function renderSlimeFrame(params: SlimeFrameParams = {}): Uint8ClampedArray {
  const state = params.state ?? "idle";
  const still = params.still === true;
  const seed = params.seed ?? 0;
  const time = still ? 0 : Math.max(0, params.time ?? 0);
  const pose: SlimePose = still ? { lift: 0, squash: 0 } : poseAt(time, state);
  const blink = still ? 0 : blinkAt(time, seed);
  const gazeX = still ? 0 : clamp(params.gazeX ?? 0, -1, 1);
  const gazeY = still ? 0 : clamp(params.gazeY ?? 0, -1, 1);
  const scheduled = still ? 0 : glitchAt(time, seed);
  const glitch = still ? 0 : Math.max(scheduled, clamp01(params.glitch ?? 0));
  const palette = getPalette(state, time);
  const radiusX = BODY_RADIUS_X * (1 + pose.squash * 0.17);
  const radiusY = BODY_RADIUS_Y * (1 - pose.squash * 0.21);
  const geometry: BodyGeometry = {
    radiusX,
    radiusY,
    centerY: GROUND - pose.lift - radiusY,
    lift: pose.lift,
    time,
    state,
  };
  const mask = buildMask(geometry);
  const buffer = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  paintBackground(buffer, palette);
  paintShadow(buffer, palette, geometry, pose);
  paintHud(buffer, palette, time);
  paintHalo(buffer, mask, palette);
  paintBody(buffer, mask, geometry, palette);
  paintOutline(buffer, mask, geometry, palette);
  paintFace(buffer, mask, geometry, palette, state, gazeX, gazeY, blink);
  paintGlints(buffer, mask, geometry, palette, time);
  paintCrt(buffer, time);
  applyGlitch(buffer, palette, glitch, time, seed);
  return buffer;
}
