import { drawFace } from "./face";
import {
  applyGazeBias,
  blinkAt,
  clamp,
  clamp01,
  dripLength,
  glitchAt,
  GROUND_HEIGHT_SCALE,
  meltPulse,
  poseAt,
  rand01,
  smootherstep,
  staticPose,
} from "./motion";
import { getPalette, resolveExpression } from "./palette";
import type { Rgb, SlimeExpression, SlimePalette, SlimeState } from "./palette";
import { HEIGHT, WIDTH, writeMaskedPixel, writePixel } from "./pixels";

export interface SlimeFrameParams {
  state?: SlimeState;
  expression?: SlimeExpression;
  disconnected?: boolean;
  time?: number;
  gazeX?: number;
  gazeY?: number;
  glitch?: number;
  still?: boolean;
  seed?: number;
  peek?: number;
}

export const CENTER_X = WIDTH / 2;
export const GROUND = 82;
export const BODY_RADIUS_X = 26;
export const BODY_RADIUS_Y = 28;
const PUDDLE_DROPS: readonly (readonly [number, number, number, number])[] = [
  [-1, 0.32, 1.8, 0],
  [1, 0.55, 2.2, 1.7],
  [-1, 0.68, 1.5, 2.9],
];
const EDGE_DROPS: readonly (readonly [number, number, number, number])[] = [
  [-1, 40, 1.7, 0.7],
];
const MELT_CENTER_Y = 70;
const MELT_POOL_Y = 77;
const MELT_POOL_RX = 37.5;
const MELT_POOL_RY = 9;
const MELT_MOUND_Y = 67;
const MELT_MOUND_RX = 22;
const MELT_MOUND_RY = 16;
const MELT_DRIP_OFFSETS: readonly number[] = [-23, -7, 9, 25];
const MELT_DRIP_TOP = 83;
const PEEK_CENTER_X = 91;
const PEEK_RADIUS_X = 37;
const PEEK_RADIUS_Y = 28;
const PEEK_FACE_X = 76;
const PEEK_DRIP_X = WIDTH - 2.5;
const PEEK_FLOOR_DRIP_Y = GROUND + 5;
const PEEK_TOP_TENDRIL_RADIUS = 1.2;
const PEEK_MIDDLE_TENDRIL_RADIUS = 1;
const PEEK_BOTTOM_TENDRIL_RADIUS = 1.25;

const BAYER_4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

const HALO_OFFSETS: readonly (readonly [number, number])[] = [
  [-2, -2], [-1, -2], [0, -2], [1, -2], [2, -2],
  [-2, -1], [-1, -1], [0, -1], [1, -1], [2, -1],
  [-2, 0], [-1, 0], [1, 0], [2, 0],
  [-2, 1], [-1, 1], [0, 1], [1, 1], [2, 1],
  [-2, 2], [-1, 2], [0, 2], [1, 2], [2, 2],
];

interface BodyGeometry {
  centerX: number;
  centerY: number;
  radiusX: number;
  radiusY: number;
  lean: number;
  time: number;
  expression: SlimeExpression;
  melted: boolean;
  ground: number;
  splat: number;
  poolRadiusY: number;
  breathe: number;
  wave: number;
  pulse: number;
  drips: readonly number[];
  wobble: Float64Array;
  skew: Float64Array;
  faceX: number;
  peek: number;
  peel: number;
  stick: number;
}

export function bayer(x: number, y: number): number {
  const index = ((y & 3) << 2) | (x & 3);
  return ((BAYER_4[index] ?? 0) + 0.5) / 16;
}

function superellipse(
  x: number,
  y: number,
  centerX: number,
  centerY: number,
  radiusX: number,
  radiusY: number,
  exponentX = 2.2,
  exponentY = 2.2,
): boolean {
  const nx = (x - centerX) / radiusX;
  const ny = (y - centerY) / radiusY;
  return Math.abs(nx) ** exponentX + Math.abs(ny) ** exponentY <= 1;
}

function segmentDistance(
  x: number,
  y: number,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
): number {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq > 0 ? clamp01(((x - fromX) * dx + (y - fromY) * dy) / lengthSq) : 0;
  return Math.hypot(x - (fromX + dx * t), y - (fromY + dy * t));
}

function armContain(x: number, y: number, geometry: BodyGeometry): boolean {
  if (geometry.expression !== "welcome") return false;
  if (geometry.ground > 0.5) {
    const shoulderX = geometry.centerX + geometry.radiusX * 0.6;
    const shoulderY = GROUND - geometry.radiusY * 0.9;
    const handX = geometry.centerX + geometry.radiusX * 0.52;
    const handY = GROUND - geometry.radiusY * 2.15 - 3 + geometry.wave * 0.5;
    return (
      segmentDistance(x, y, shoulderX, shoulderY, handX, handY) <= 3 ||
      superellipse(x, y, handX, handY, 4, 3.6, 2, 2)
    );
  }
  const shoulderX = geometry.centerX + geometry.radiusX - 2;
  const shoulderY = geometry.centerY - geometry.radiusY * 0.15;
  const handX = geometry.centerX + Math.min(geometry.radiusX + 6, 31);
  const handY = geometry.centerY - geometry.radiusY * 0.35 - 13 + geometry.wave;
  return (
    segmentDistance(x, y, shoulderX, shoulderY, handX, handY) <= 3.4 ||
    superellipse(x, y, handX, handY, 4.2, 3.8, 2, 2)
  );
}

function dropletContain(x: number, y: number, geometry: BodyGeometry): boolean {
  if (y > GROUND) return false;
  const skew = geometry.skew[Math.floor(y)] ?? 0;
  const ny = (y - geometry.centerY) / geometry.radiusY;
  const taper = 1 - (0.12 + 0.04 * clamp01(geometry.ground)) * clamp01(ny);
  const nx = (x - (geometry.centerX + skew)) / (geometry.radiusX * taper);
  const wobble = geometry.wobble[Math.floor(x)] ?? 1;
  const shape = Math.abs(nx) ** 2.05 + Math.abs(ny) ** 2.5 * wobble;
  if (shape <= 1) return true;
  return armContain(x, y, geometry);
}

function puddleContain(x: number, y: number, geometry: BodyGeometry): boolean {
  if (y > GROUND || geometry.ground <= 0.01) return false;
  const grounded = geometry.ground;
  const centerX = geometry.centerX;
  const radiusX = geometry.radiusX;
  const radiusY = geometry.poolRadiusY;
  const baseY = GROUND - radiusY;
  const sway =
    (Math.sin(geometry.time * 0.82 + 0.4) * 0.9 +
      Math.sin(geometry.time * 0.37 + 2.2) * 0.45) *
    grounded;
  const centerShift = sway * 0.6;
  const angle = Math.atan2((y - baseY) * 1.7, x - centerX - centerShift);
  const ripple =
    1 +
    grounded *
      (0.016 * Math.sin(angle * 3 + geometry.time * 1.1) +
        0.011 * Math.sin(angle * 5 - geometry.time * 1.7 + 1.2) +
        0.007 * Math.sin(angle * 2 + 0.8 + geometry.time * 0.55) +
        geometry.breathe * 0.3);
  if (
    superellipse(
      x,
      y,
      centerX + centerShift,
      baseY,
      radiusX * ripple,
      radiusY * ripple,
      3.1,
      1.75,
    )
  ) {
    return true;
  }
  const moundX =
    centerX +
    geometry.lean * 2 +
    sway * 1.5 +
    Math.sin(geometry.time * 1.7) * 0.6 +
    Math.sin(geometry.time * 0.31 + 1.4) * 0.5;
  const moundY =
    GROUND - radiusY * 1.06 - Math.sin(geometry.time * 0.6 + 0.9) * grounded * 1.15;
  const moundRadiusX = radiusX * (0.67 + geometry.breathe * 0.6);
  const moundRadiusY = radiusY * 1.05 + grounded * 3.6;
  if (superellipse(x, y, moundX, moundY, moundRadiusX, moundRadiusY, 2.1, 2.3)) {
    return true;
  }
  const travel = (((geometry.time * 0.42) % 1) + 1) % 1;
  const rippleX = centerX + (travel * 2 - 1) * radiusX * 0.6 + sway * 0.8;
  const rippleY = GROUND - radiusY * 0.97 - Math.sin(travel * Math.PI) * 1.6;
  if (
    superellipse(
      x,
      y,
      rippleX,
      rippleY,
      radiusX * 0.2,
      radiusY * 0.5 + 1.2,
      2.1,
      2.2,
    )
  ) {
    return true;
  }
  const leftLobe = 0.44 + 0.02 * Math.sin(geometry.time * 0.53 + 1.1);
  const rightLobe = 0.37 + 0.018 * Math.sin(geometry.time * 0.71 + 2.7);
  const lobeLeftX = centerX - radiusX * (0.66 + sway * 0.015);
  const lobeLeftY =
    GROUND - radiusY * (0.52 + 0.09 * Math.sin(geometry.time * 0.47 + 0.5));
  if (
    superellipse(
      x,
      y,
      lobeLeftX,
      lobeLeftY,
      radiusX * leftLobe,
      radiusY * (0.68 + 0.1 * Math.sin(geometry.time * 0.61)),
      2.3,
      2.1,
    )
  ) {
    return true;
  }
  const lobeRightX = centerX + radiusX * (0.6 - sway * 0.015);
  const lobeRightY =
    GROUND - radiusY * (0.33 + 0.07 * Math.sin(geometry.time * 0.39 + 2.4));
  if (
    superellipse(
      x,
      y,
      lobeRightX,
      lobeRightY,
      radiusX * rightLobe,
      radiusY * (0.8 + 0.08 * Math.sin(geometry.time * 0.67 + 1.2)),
      2.2,
      2.1,
    )
  ) {
    return true;
  }
  for (const [side, dropY, size, phase] of PUDDLE_DROPS) {
    const dropOffset = dropBoundary(dropY);
    const dropX = centerX + side * radiusX * dropOffset + side * size * grounded * 0.2;
    const bob = Math.abs(Math.sin(geometry.time * 1.2 + phase)) * grounded * 0.9;
    const dropCenterY = GROUND - radiusY * (1 - dropY) - bob;
    const dropRadius = size * grounded;
    if (superellipse(x, y, dropX, dropCenterY, dropRadius, dropRadius * 0.85, 2, 2)) {
      return true;
    }
  }
  const edgeAlpha = clamp01((grounded - 0.55) / 0.35);
  if (edgeAlpha > 0) {
    for (const [side, distance, radius, phase] of EDGE_DROPS) {
      const drift = Math.sin(geometry.time * 0.55 + phase) * 0.6;
      const bob = Math.sin(geometry.time * 1.15 + phase * 1.7) * 0.8;
      const splash = geometry.splat * 3;
      const dropRadius = radius * (1 + geometry.splat * 0.2) * edgeAlpha;
      const dropX = clamp(
        centerX + side * (distance + drift + splash),
        4 + dropRadius,
        WIDTH - 5 - dropRadius,
      );
      const dropY = GROUND - radius - 1.3 - Math.abs(bob) + geometry.splat * 1.2;
      if (
        superellipse(x, y, dropX, dropY, dropRadius, dropRadius * 0.92, 2, 2)
      ) {
        return true;
      }
    }
  }
  return false;
}

function dropBoundary(normalizedY: number): number {
  const vertical = Math.abs(normalizedY) ** 1.75;
  return (1 - Math.min(1, vertical)) ** (1 / 3.1);
}

function meltedContain(x: number, y: number, geometry: BodyGeometry): boolean {
  if (x < CENTER_X - 42 || x > CENTER_X + 42) return false;
  if (y < MELT_MOUND_Y - MELT_MOUND_RY - 1 || y > 93) return false;
  const pulse = geometry.pulse;
  if (superellipse(x, y, CENTER_X, MELT_POOL_Y, MELT_POOL_RX + pulse * 1.8, MELT_POOL_RY, 2.6, 2.2)) {
    return true;
  }
  if (superellipse(x, y, CENTER_X, MELT_MOUND_Y, MELT_MOUND_RX, MELT_MOUND_RY, 2.1, 2.5)) {
    return true;
  }
  if (superellipse(x, y, CENTER_X - 16, 74, 12.5, 10.5)) return true;
  if (superellipse(x, y, CENTER_X + 16, 74, 12.5, 10.5)) return true;
  for (let index = 0; index < MELT_DRIP_OFFSETS.length; index += 1) {
    const dripX = CENTER_X + (MELT_DRIP_OFFSETS[index] ?? 0);
    const bottom = geometry.drips[index] ?? MELT_DRIP_TOP;
    if (Math.abs(x - dripX) <= 1.7 && y >= 82 && y <= bottom) return true;
    if (superellipse(x, y, dripX, bottom, 2.3, 2.2)) return true;
  }
  return false;
}

function buildMask(geometry: BodyGeometry): Uint8Array {
  const mask = new Uint8Array(WIDTH * HEIGHT);
  const top = geometry.melted
    ? Math.max(2, Math.floor(MELT_MOUND_Y - MELT_MOUND_RY - 2))
    : Math.max(2, Math.floor(geometry.centerY - geometry.radiusY * 1.55 - 4));
  const bottom = geometry.melted ? Math.min(HEIGHT - 2, 93) : GROUND + 1;
  for (let y = 0; y < HEIGHT; y += 1) {
    if (y < top || y > bottom) continue;
    for (let x = 0; x < WIDTH; x += 1) {
      const sampleX = x + 0.5;
      const sampleY = y + 0.5;
      let inside = false;
      if (geometry.melted) {
        inside = meltedContain(sampleX, sampleY, geometry);
      } else {
        inside =
          dropletContain(sampleX, sampleY, geometry) ||
          puddleContain(sampleX, sampleY, geometry);
      }
      if (inside) mask[y * WIDTH + x] = 1;
    }
  }
  return mask;
}

function peekAdhesiveContain(x: number, y: number, geometry: BodyGeometry): boolean {
  const presence = clamp01((geometry.peek - 0.28) / 0.5) * geometry.stick;
  if (presence <= 0.01) return false;
  const slack = 9 * geometry.peel;
  const startX = geometry.centerX - geometry.radiusX * 0.18 - slack;
  const thin = 0.5 + 0.5 * (1 - geometry.peel);
  const edgeX = WIDTH + 1.5;
  if (
    segmentDistance(
      x,
      y,
      startX,
      geometry.centerY - geometry.radiusY * 0.95,
      edgeX,
      geometry.centerY - geometry.radiusY * 1.28,
    ) <=
    PEEK_TOP_TENDRIL_RADIUS * thin * presence
  ) {
    return true;
  }
  if (
    segmentDistance(
      x,
      y,
      startX + 2.4,
      geometry.centerY - geometry.radiusY * 0.99,
      edgeX,
      geometry.centerY - geometry.radiusY * 1.04,
    ) <=
    PEEK_MIDDLE_TENDRIL_RADIUS * thin * presence
  ) {
    return true;
  }
  if (
    segmentDistance(
      x,
      y,
      startX,
      geometry.centerY + geometry.radiusY * 0.94,
      edgeX,
      geometry.centerY + geometry.radiusY * 1.26,
    ) <=
    PEEK_BOTTOM_TENDRIL_RADIUS * thin * presence
  ) {
    return true;
  }
  const film = geometry.radiusY * (1.16 + geometry.peel * 0.06) * geometry.stick;
  if (
    film > 0.5 &&
    superellipse(x, y, WIDTH + 1.5, geometry.centerY, 4.5 + geometry.stick, film)
  ) {
    return true;
  }
  const droplets = geometry.stick * clamp01((geometry.peek - 0.22) / 0.46);
  if (droplets <= 0.01) return false;
  if (
    superellipse(
      x,
      y,
      PEEK_DRIP_X,
      geometry.centerY - geometry.radiusY * 1.5,
      2.1 * droplets,
      2 * droplets,
    )
  ) {
    return true;
  }
  return superellipse(
    x,
    y,
    geometry.centerX - 1.4,
    PEEK_FLOOR_DRIP_Y,
    1.6 * droplets,
    1.5 * droplets,
  );
}

function buildPeekMask(geometry: BodyGeometry): Uint8Array {
  const mask = new Uint8Array(WIDTH * HEIGHT);
  const bodyTop = geometry.centerY - geometry.radiusY * 1.55 - 4;
  const dripTop = geometry.centerY - geometry.radiusY * 1.34 - 3;
  const top = Math.max(2, Math.floor(Math.min(bodyTop, dripTop, 24)));
  const bottom = Math.min(HEIGHT - 2, Math.ceil(PEEK_FLOOR_DRIP_Y + 5));
  for (let y = top; y <= bottom; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const sampleX = x + 0.5;
      const sampleY = y + 0.5;
      const inside =
        dropletContain(sampleX, sampleY, geometry) ||
        puddleContain(sampleX, sampleY, geometry) ||
        peekAdhesiveContain(sampleX, sampleY, geometry);
      if (inside) mask[y * WIDTH + x] = 1;
    }
  }
  return mask;
}

function paintContact(
  buffer: Uint8ClampedArray,
  mask: Uint8Array,
  geometry: BodyGeometry,
  palette: SlimePalette,
): void {
  if (geometry.peek <= 0 || geometry.stick <= 0.02) return;
  for (let y = 1; y < HEIGHT - 1; y += 1) {
    const bulge = clamp01(1 - Math.abs(y - geometry.centerY) / (geometry.radiusY * 1.15));
    const fromX = WIDTH - 2 - Math.round(bulge * 2);
    for (let x = fromX; x < WIDTH; x += 1) {
      const index = y * WIDTH + x;
      if ((mask[index] ?? 0) === 0) continue;
      const edge = x === WIDTH - 1 || (mask[index + 1] ?? 0) === 0;
      if (!edge) continue;
      const dither = bayer(x, y);
      const shimmer = 0.5 + 0.5 * Math.sin(y * 0.55 + geometry.time * 4.2);
      const contact = 0.55 + geometry.stick * (0.15 + shimmer * 0.3);
      const bright = dither < 0.35 + shimmer * 0.25;
      const color = bright
        ? (palette.ramp[5] ?? palette.eye)
        : dither < 0.72
          ? (palette.ramp[4] ?? palette.eye)
          : palette.spark;
      writePixel(buffer, x, y, color, clamp01(contact + (x === WIDTH - 1 ? 0.35 : 0)));
    }
  }
}

function paintHalo(buffer: Uint8ClampedArray, mask: Uint8Array, palette: SlimePalette): void {
  const painted = new Uint8Array(WIDTH * HEIGHT);
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      if ((mask[y * WIDTH + x] ?? 0) === 0) continue;
      for (const [offsetX, offsetY] of HALO_OFFSETS) {
        const sampleX = x + offsetX;
        const sampleY = y + offsetY;
        if (sampleX <= 0 || sampleY <= 0 || sampleX >= WIDTH - 1 || sampleY >= HEIGHT - 1) {
          continue;
        }
        const sample = sampleY * WIDTH + sampleX;
        if ((mask[sample] ?? 0) > 0 || (painted[sample] ?? 0) > 0) continue;
        const distance = Math.max(Math.abs(offsetX), Math.abs(offsetY));
        const strength = clamp01(1 - distance / 2.2);
        if (bayer(sampleX, sampleY) > 0.18 + strength * 0.82) continue;
        painted[sample] = 1;
        const lower = offsetY > 0 || (offsetY === 0 && offsetX > 0);
        const color = lower ? palette.accent : (palette.ramp[4] ?? palette.eye);
        writePixel(buffer, sampleX, sampleY, color, strength * 0.3);
      }
    }
  }
}

function paintBody(
  buffer: Uint8ClampedArray,
  mask: Uint8Array,
  geometry: BodyGeometry,
  palette: SlimePalette,
): void {
  const ramp = palette.ramp;
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      if ((mask[y * WIDTH + x] ?? 0) === 0) continue;
      const nx = (x + 0.5 - geometry.centerX) / geometry.radiusX;
      const ny = (y + 0.5 - geometry.centerY) / geometry.radiusY;
      const light = clamp01(0.62 - 0.2 * nx - 0.27 * ny);
      const specular = clamp01(1 - Math.hypot(nx + 0.42, ny + 0.5) / 0.3);
      const gain = geometry.melted ? 0.7 : 0.96;
      const value = clamp01(Math.max(light, specular) * gain);
      const dither = bayer(x, y);
      const level = clamp(Math.floor(value * ramp.length + dither - 0.5), 0, ramp.length - 2);
      writePixel(buffer, x, y, ramp[level] ?? palette.outline);
    }
  }
}

function buildEdgeDepths(mask: Uint8Array): Uint8Array {
  const depths = new Uint8Array(WIDTH * HEIGHT);
  for (let y = 1; y < HEIGHT - 1; y += 1) {
    for (let x = 1; x < WIDTH - 1; x += 1) {
      const index = y * WIDTH + x;
      if ((mask[index] ?? 0) === 0) continue;
      let edge = false;
      for (let offsetY = -1; offsetY <= 1 && !edge; offsetY += 1) {
        for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
          if (offsetX === 0 && offsetY === 0) continue;
          if ((mask[(y + offsetY) * WIDTH + x + offsetX] ?? 0) === 0) {
            edge = true;
            break;
          }
        }
      }
      if (edge) depths[index] = 1;
    }
  }
  for (let y = 1; y < HEIGHT - 1; y += 1) {
    for (let x = 1; x < WIDTH - 1; x += 1) {
      const index = y * WIDTH + x;
      if ((mask[index] ?? 0) === 0 || (depths[index] ?? 0) !== 0) continue;
      let inner = false;
      for (let offsetY = -1; offsetY <= 1 && !inner; offsetY += 1) {
        for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
          if (offsetX === 0 && offsetY === 0) continue;
          if ((depths[(y + offsetY) * WIDTH + x + offsetX] ?? 0) === 1) {
            inner = true;
            break;
          }
        }
      }
      if (inner) depths[index] = 2;
    }
  }
  return depths;
}

function paintRim(
  buffer: Uint8ClampedArray,
  mask: Uint8Array,
  depths: Uint8Array,
  geometry: BodyGeometry,
  palette: SlimePalette,
): void {
  for (let y = 1; y < HEIGHT - 1; y += 1) {
    for (let x = 1; x < WIDTH - 1; x += 1) {
      const index = y * WIDTH + x;
      const depth = depths[index] ?? 0;
      if (depth === 0) continue;
      const fourEdge =
        (mask[index - 1] ?? 0) === 0 ||
        (mask[index + 1] ?? 0) === 0 ||
        (mask[index - WIDTH] ?? 0) === 0 ||
        (mask[index + WIDTH] ?? 0) === 0;
      const dither = bayer(x, y);
      const ny = (y + 0.5 - geometry.centerY) / geometry.radiusY;
      const lower = ny > 0.12;
      if (fourEdge) {
        if (dither < (lower ? 0.35 : 0.25)) {
          writePixel(buffer, x, y, lower ? palette.accent : (palette.ramp[4] ?? palette.eye), 0.5);
        }
        continue;
      }
      if (depth === 1) {
        if (dither > (lower ? 0.55 : 0.6)) continue;
        writePixel(buffer, x, y, lower ? palette.accent : (palette.ramp[4] ?? palette.eye), 0.65);
        continue;
      }
      if (dither < (lower ? 0.42 : 0.3)) {
        writePixel(buffer, x, y, lower ? palette.accent : (palette.ramp[4] ?? palette.eye), 0.38);
      }
    }
  }
}

function paintOutline(
  buffer: Uint8ClampedArray,
  mask: Uint8Array,
  geometry: BodyGeometry,
  palette: SlimePalette,
): void {
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const index = y * WIDTH + x;
      if ((mask[index] ?? 0) === 0) continue;
      const left = x > 0 && (mask[index - 1] ?? 0) > 0;
      const right = x < WIDTH - 1 && (mask[index + 1] ?? 0) > 0;
      const up = y > 0 && (mask[index - WIDTH] ?? 0) > 0;
      const down = y < HEIGHT - 1 && (mask[index + WIDTH] ?? 0) > 0;
      if (left && right && up && down) continue;
      const nx = (x + 0.5 - geometry.centerX) / geometry.radiusX;
      const ny = (y + 0.5 - geometry.centerY) / geometry.radiusY;
      const dither = bayer(x, y);
      let color: Rgb = palette.outline;
      if (nx < -0.05 && ny < 0.45) {
        color = palette.ramp[3] ?? palette.eye;
      } else if (dither < 0.55) {
        color = palette.rim[1] ?? palette.outline;
      }
      writePixel(buffer, x, y, color);
    }
  }
}

function paintGlints(
  buffer: Uint8ClampedArray,
  mask: Uint8Array,
  geometry: BodyGeometry,
  palette: SlimePalette,
  expression: SlimeExpression,
  time: number,
): void {
  if (geometry.melted) {
    for (let index = 0; index < MELT_DRIP_OFFSETS.length; index += 1) {
      if (Math.sin(time * 2.1 + index) <= 0.2) continue;
      const x = Math.round(CENTER_X + (MELT_DRIP_OFFSETS[index] ?? 0));
      const y = Math.round(geometry.drips[index] ?? MELT_DRIP_TOP);
      writeMaskedPixel(buffer, mask, x, y, palette.spark);
    }
    if (Math.sin(time * 1.8) > 0.4) {
      writeMaskedPixel(buffer, mask, CENTER_X - 9, 79, palette.ramp[4] ?? palette.eye);
    }
    return;
  }
  const glintX = Math.round(geometry.centerX - geometry.radiusX * 0.5);
  const glintY = Math.round(geometry.centerY - geometry.radiusY * 0.62);
  writeMaskedPixel(buffer, mask, glintX, glintY, palette.spark);
  writeMaskedPixel(buffer, mask, glintX + 1, glintY, palette.spark);
  writeMaskedPixel(buffer, mask, glintX, glintY + 1, palette.spark);
  const fringeX = glintX + 2;
  if (bayer(fringeX, glintY) > 0.4) {
    writeMaskedPixel(buffer, mask, fringeX, glintY, palette.ramp[4] ?? palette.eye);
  }
  if (Math.sin(time * 1.9 + 0.7) > 0.55) {
    const twinkleX = Math.round(geometry.centerX + geometry.radiusX * 0.44);
    const twinkleY = Math.round(geometry.centerY - geometry.radiusY * 0.6);
    writeMaskedPixel(buffer, mask, twinkleX, twinkleY, palette.spark);
  }
  if (expression === "excited" || expression === "happy") {
    const sparkX = Math.round(geometry.centerX + geometry.radiusX * 0.5);
    const sparkY = Math.round(geometry.centerY - geometry.radiusY * 0.32);
    if (Math.sin(time * 3.1) > 0) writeMaskedPixel(buffer, mask, sparkX, sparkY, palette.accent);
  }
}

function applyScanlines(
  buffer: Uint8ClampedArray,
  mask: Uint8Array,
  time: number,
  expression: SlimeExpression,
): void {
  const rolling = Math.floor((((time * 7) % HEIGHT) + HEIGHT) % HEIGHT);
  for (let y = 0; y < HEIGHT; y += 1) {
    const odd = (y & 1) === 1;
    if (!odd && y !== rolling) continue;
    for (let x = 0; x < WIDTH; x += 1) {
      if ((mask[y * WIDTH + x] ?? 0) === 0) continue;
      let factor = odd ? 0.85 : 1;
      if (y === rolling) factor *= 1.08;
      if (expression === "melted") factor *= 0.96 + 0.04 * Math.sin(time * 6.4 + y * 0.35);
      const index = (y * WIDTH + x) * 4;
      buffer[index] = (buffer[index] ?? 0) * factor;
      buffer[index + 1] = (buffer[index + 1] ?? 0) * factor;
      buffer[index + 2] = (buffer[index + 2] ?? 0) * factor;
    }
  }
}

function applyGlitch(
  buffer: Uint8ClampedArray,
  mask: Uint8Array,
  palette: SlimePalette,
  intensity: number,
  time: number,
  seed: number,
): void {
  if (intensity <= 0.01) return;
  const snapshot = new Uint8ClampedArray(buffer);
  const frameSeed = Math.floor(time * 24);
  const bands = 2 + Math.floor(intensity * 3);
  for (let band = 0; band < bands; band += 1) {
    const bandSeed = seed * 131 + frameSeed * 977 + band * 37;
    const row = Math.floor(rand01(bandSeed) * HEIGHT);
    const height = 1 + Math.floor(rand01(bandSeed + 1) * 4);
    const shift = Math.round((rand01(bandSeed + 2) * 2 - 1) * 5 * intensity);
    const chroma = 1 + Math.floor(rand01(bandSeed + 3) * 2);
    for (let y = row; y < Math.min(HEIGHT, row + height); y += 1) {
      for (let x = 0; x < WIDTH; x += 1) {
        const index = y * WIDTH + x;
        if ((mask[index] ?? 0) === 0) continue;
        const sourceX = clamp(x + shift, 0, WIDTH - 1);
        const redSource = clamp(sourceX + chroma, 0, WIDTH - 1);
        const blueSource = clamp(sourceX - chroma, 0, WIDTH - 1);
        const target = index * 4;
        const base = (y * WIDTH + sourceX) * 4;
        buffer[target] = snapshot[(y * WIDTH + redSource) * 4] ?? 0;
        buffer[target + 1] = snapshot[base + 1] ?? 0;
        buffer[target + 2] = snapshot[(y * WIDTH + blueSource) * 4 + 2] ?? 0;
        buffer[target + 3] = 255;
      }
    }
  }
  if (intensity > 0.45) {
    const tearY = Math.floor(rand01(seed * 53 + frameSeed * 19) * HEIGHT);
    for (let x = 0; x < WIDTH; x += 1) {
      if ((mask[tearY * WIDTH + x] ?? 0) === 0) continue;
      if (rand01(seed * 7 + frameSeed * 23 + x) > 0.82) {
        writeMaskedPixel(buffer, mask, x, tearY, palette.spark, 0.55);
      }
    }
  }
  const noise = Math.round(intensity * 10);
  for (let index = 0; index < noise; index += 1) {
    const noiseX = Math.floor(rand01(seed * 17 + frameSeed * 31 + index * 7) * WIDTH);
    const noiseY = Math.floor(rand01(seed * 29 + frameSeed * 13 + index * 11) * HEIGHT);
    if ((mask[noiseY * WIDTH + noiseX] ?? 0) === 0) continue;
    const bright = rand01(seed + frameSeed + index) > 0.5;
    writeMaskedPixel(
      buffer,
      mask,
      noiseX,
      noiseY,
      bright ? palette.spark : (palette.rim[3] ?? palette.tongue),
      0.7,
    );
  }
}

export function renderSlimeFrame(params: SlimeFrameParams = {}): Uint8ClampedArray {
  const state = params.state ?? "idle";
  const expression = resolveExpression(state, params.expression, params.disconnected === true);
  const still = params.still === true;
  const seed = params.seed ?? 0;
  const time = still ? 0 : Math.max(0, params.time ?? 0);
  const melted = expression === "melted";
  const pose = still ? staticPose(expression) : poseAt(time, expression);
  const blink = still || melted ? 0 : blinkAt(time, seed);
  const gaze = applyGazeBias(expression, {
    x: still ? 0 : clamp(params.gazeX ?? 0, -1, 1),
    y: still ? 0 : clamp(params.gazeY ?? 0, -1, 1),
  });
  const glitch = still ? 0 : Math.max(glitchAt(time, seed), clamp01(params.glitch ?? 0));
  const palette = getPalette(state, time, expression);
  const rawPeek = params.peek ?? 0;
  const peek = clamp01(rawPeek);
  const peekActive = peek > 0 && !melted;
  const peekEase = peekActive ? smootherstep(peek) : 0;
  const peel = peekActive ? Math.sin(Math.PI * peek) : 0;
  const stick = peekActive ? smootherstep(clamp01((peek - 0.12) / 0.88)) : 0;
  const overshoot = peekActive ? clamp(rawPeek - 1, 0, 0.12) : 0;
  const baseRadiusX = melted ? MELT_POOL_RX : BODY_RADIUS_X * pose.widthScale;
  const baseRadiusY = melted ? 19 : BODY_RADIUS_Y * pose.heightScale;
  const radiusX = peekActive
    ? baseRadiusX + (PEEK_RADIUS_X - baseRadiusX) * peekEase
    : baseRadiusX;
  const radiusY = peekActive
    ? baseRadiusY + (PEEK_RADIUS_Y - baseRadiusY) * peekEase
    : baseRadiusY;
  const lift = melted ? 0 : pose.lift * (1 - peekEase);
  const lean = melted ? 0 : pose.lean * (1 - peekEase);
  const ground = melted ? 1 : pose.ground * (1 - peekEase);
  const splat = melted ? 0 : pose.splat * (1 - peekEase);
  const squash = melted ? 0 : pose.squash * (1 - peekEase);
  const breathe = melted ? 0 : pose.breathe * (1 - peekEase);
  const centerX = peekActive
    ? CENTER_X +
      (PEEK_CENTER_X - CENTER_X) * peekEase -
      2.6 * peel * (1 - 0.4 * peek) +
      overshoot * 7
    : CENTER_X;
  const centerY = melted ? MELT_CENTER_Y : GROUND - lift - radiusY;
  const faceX = peekActive ? CENTER_X + (PEEK_FACE_X - CENTER_X) * peekEase : CENTER_X;
  const wobble = new Float64Array(WIDTH);
  const skew = new Float64Array(HEIGHT);
  for (let x = 0; x < WIDTH; x += 1) {
    wobble[x] =
      1 +
      0.035 * Math.sin((x + 0.5 - CENTER_X) * 0.31 + time * 2.2) +
      0.025 * Math.sin((x + 0.5 - CENTER_X) * 0.17 - time * 1.5);
  }
  for (let y = 0; y < HEIGHT; y += 1) {
    skew[y] = melted ? 0 : lean * ((centerY - (y + 0.5)) / radiusY) * 4.2;
  }
  const geometry: BodyGeometry = {
    centerX,
    centerY,
    radiusX,
    radiusY,
    lean,
    time,
    expression,
    melted,
    ground,
    splat,
    poolRadiusY:
      BODY_RADIUS_Y *
      GROUND_HEIGHT_SCALE *
      (1 - splat * 0.1) *
      (1 - squash) *
      (1 - breathe * 0.8),
    breathe,
    wave: Math.sin(time * 8.5) * 3.5,
    pulse: meltPulse(time),
    drips: MELT_DRIP_OFFSETS.map((_, index) => MELT_DRIP_TOP + dripLength(time, index)),
    wobble,
    skew,
    faceX,
    peek: peekActive ? peek : 0,
    peel,
    stick,
  };
  const mask = geometry.peek > 0 ? buildPeekMask(geometry) : buildMask(geometry);
  const depths = buildEdgeDepths(mask);
  const buffer = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  paintHalo(buffer, mask, palette);
  paintBody(buffer, mask, geometry, palette);
  paintRim(buffer, mask, depths, geometry, palette);
  paintOutline(buffer, mask, geometry, palette);
  paintContact(buffer, mask, geometry, palette);
  drawFace(
    buffer,
    mask,
    {
      centerX: geometry.faceX,
      centerY: geometry.centerY,
      lean: geometry.peek > 0 ? 0 : geometry.lean,
      time,
      melted,
      ground: geometry.ground,
    },
    palette,
    expression,
    gaze.x,
    gaze.y,
    blink,
  );
  paintGlints(buffer, mask, geometry, palette, expression, time);
  applyScanlines(buffer, mask, time, expression);
  applyGlitch(buffer, mask, palette, glitch, time, seed);
  return buffer;
}
