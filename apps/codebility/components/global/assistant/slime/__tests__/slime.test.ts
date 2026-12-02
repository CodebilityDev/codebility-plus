import { describe, expect, it } from "vitest";

import {
  applyGazeBias,
  blinkAt,
  clamp,
  clamp01,
  createPeekSpring,
  cyclePhases,
  dripLength,
  glitchAt,
  glitchBurst,
  meltPulse,
  pointerGaze,
  poseAt,
  SLIME_FRAME_INTERVAL_MS,
  SLIME_MAX_FPS,
  SLIME_MOTION,
  smoothGaze,
  staticPose,
  stepPeekSpring,
  transitionDurations,
} from "../motion";
import type { SlimePhase } from "../motion";
import {
  blendRamp,
  DEFAULT_SLIME_SIZE,
  getPalette,
  mixRgb,
  resolveExpression,
  SLIME_EXPRESSIONS,
  SLIME_SIZE,
  SLIME_STATES,
  STATE_EXPRESSION,
} from "../palette";
import type { SlimeExpression, SlimeState } from "../palette";
import { BODY_RADIUS_Y, bayer, GROUND, renderSlimeFrame } from "../render";

const STATES: readonly SlimeState[] = SLIME_STATES;
const EXPRESSIONS: readonly SlimeExpression[] = SLIME_EXPRESSIONS;
const ANIMATED: readonly SlimeExpression[] = EXPRESSIONS.filter(
  (expression) => expression !== "melted",
);
const PHASES: readonly SlimePhase[] = [
  "rest",
  "anticipate",
  "launch",
  "rise",
  "apex",
  "fall",
  "impact",
  "settle",
];

function pixelIndex(x: number, y: number): number {
  return (y * SLIME_SIZE + x) * 4;
}

function alphaAt(frame: Uint8ClampedArray, x: number, y: number): number {
  return frame[pixelIndex(x, y) + 3] ?? 0;
}

function pixelLuma(frame: Uint8ClampedArray, x: number, y: number): number {
  const index = pixelIndex(x, y);
  return (
    (frame[index] ?? 0) * 0.2126 +
    (frame[index + 1] ?? 0) * 0.7152 +
    (frame[index + 2] ?? 0) * 0.0722
  );
}

function isEyeWhite(frame: Uint8ClampedArray, x: number, y: number): boolean {
  const index = pixelIndex(x, y);
  return (
    (frame[index] ?? 0) > 195 &&
    (frame[index + 1] ?? 0) > 200 &&
    (frame[index + 2] ?? 0) > 200 &&
    (frame[index + 3] ?? 0) > 200
  );
}

function regionDifference(
  first: Uint8ClampedArray,
  second: Uint8ClampedArray,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): number {
  let changed = 0;
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const index = pixelIndex(x, y);
      if (
        (first[index] ?? 0) !== (second[index] ?? 0) ||
        (first[index + 1] ?? 0) !== (second[index + 1] ?? 0) ||
        (first[index + 2] ?? 0) !== (second[index + 2] ?? 0) ||
        (first[index + 3] ?? 0) !== (second[index + 3] ?? 0)
      ) {
        changed += 1;
      }
    }
  }
  return changed;
}

function frameKey(frame: Uint8ClampedArray): string {
  return Buffer.from(frame).toString("base64");
}

function rowsCoverage(frame: Uint8ClampedArray, fromY: number, toY: number): number {
  let covered = 0;
  for (let y = fromY; y < toY; y += 1) {
    for (let x = 0; x < SLIME_SIZE; x += 1) {
      if (alphaAt(frame, x, y) > 0) covered += 1;
    }
  }
  return covered;
}

interface BodyBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
  pixels: number;
}

function bodyBounds(frame: Uint8ClampedArray): BodyBounds {
  let minX = SLIME_SIZE;
  let maxX = -1;
  let minY = SLIME_SIZE;
  let maxY = -1;
  let pixels = 0;
  for (let y = 0; y < SLIME_SIZE; y += 1) {
    for (let x = 0; x < SLIME_SIZE; x += 1) {
      if (alphaAt(frame, x, y) <= 200) continue;
      pixels += 1;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return {
    minX,
    maxX,
    minY,
    maxY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
    pixels,
  };
}

function phaseTime(expression: SlimeExpression, phase: SlimePhase, local = 0.5): number {
  const span = cyclePhases(expression).find((candidate) => candidate.phase === phase);
  if (!span) return 0;
  return (span.start + (span.end - span.start) * local) * SLIME_MOTION[expression].period;
}

function frameAt(expression: SlimeExpression, phase: SlimePhase, local = 0.5): Uint8ClampedArray {
  return renderSlimeFrame({ expression, time: phaseTime(expression, phase, local) });
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

interface FrameComponent {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
  pixels: number;
  mask: Uint8Array;
}

function frameComponents(frame: Uint8ClampedArray): FrameComponent[] {
  const seen = new Uint8Array(SLIME_SIZE * SLIME_SIZE);
  const found: FrameComponent[] = [];
  for (let y = 0; y < SLIME_SIZE; y += 1) {
    for (let x = 0; x < SLIME_SIZE; x += 1) {
      const origin = y * SLIME_SIZE + x;
      if (seen[origin] === 1 || alphaAt(frame, x, y) <= 200) continue;
      const mask = new Uint8Array(SLIME_SIZE * SLIME_SIZE);
      const stack: number[] = [origin];
      seen[origin] = 1;
      let minX = SLIME_SIZE;
      let maxX = -1;
      let minY = SLIME_SIZE;
      let maxY = -1;
      let pixels = 0;
      while (stack.length > 0) {
        const index = stack.pop();
        if (index === undefined) break;
        const px = index % SLIME_SIZE;
        const py = (index - px) / SLIME_SIZE;
        mask[index] = 1;
        pixels += 1;
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
        for (const [nx, ny] of [
          [px - 1, py],
          [px + 1, py],
          [px, py - 1],
          [px, py + 1],
        ] as const) {
          if (nx < 0 || ny < 0 || nx >= SLIME_SIZE || ny >= SLIME_SIZE) continue;
          const neighbour = ny * SLIME_SIZE + nx;
          if (seen[neighbour] === 1 || alphaAt(frame, nx, ny) <= 200) continue;
          seen[neighbour] = 1;
          stack.push(neighbour);
        }
      }
      found.push({
        minX,
        maxX,
        minY,
        maxY,
        width: maxX - minX + 1,
        height: maxY - minY + 1,
        pixels,
        mask,
      });
    }
  }
  found.sort((a, b) => b.pixels - a.pixels);
  return found;
}

function largestComponent(frame: Uint8ClampedArray): FrameComponent {
  const found = frameComponents(frame);
  const first = found[0];
  return (
    first ?? {
      minX: 0,
      maxX: 0,
      minY: 0,
      maxY: 0,
      width: 0,
      height: 0,
      pixels: 0,
      mask: new Uint8Array(SLIME_SIZE * SLIME_SIZE),
    }
  );
}

function eyeWhiteCount(
  frame: Uint8ClampedArray,
  time: number,
  expression: SlimeExpression,
): number {
  const pose = poseAt(time, expression);
  const radiusY = BODY_RADIUS_Y * pose.heightScale;
  const centerY = GROUND - pose.lift - radiusY;
  const faceX = Math.round(SLIME_SIZE / 2 + pose.lean * 2);
  const top = Math.round(centerY) - 12 + Math.round(pose.ground * 4);
  const offset = 15 - Math.round(pose.ground * 3);
  let white = 0;
  for (const eyeX of [faceX - offset - 4, faceX + offset - 4]) {
    for (let y = top - 1; y <= top + 10; y += 1) {
      for (let x = eyeX - 1; x <= eyeX + 10; x += 1) {
        if (x < 0 || y < 0 || x >= SLIME_SIZE || y >= SLIME_SIZE) continue;
        if (isEyeWhite(frame, x, y)) white += 1;
      }
    }
  }
  return white;
}

function glitchFreeStart(window: number): number {
  for (let start = 0; start < 60; start += 1 / 60) {
    let clean = true;
    for (let step = 0; step <= Math.ceil(window * 60); step += 1) {
      if (glitchAt(start + step / 60) > 0) {
        clean = false;
        break;
      }
    }
    if (clean) return start;
  }
  return 0;
}

function puddleAsymmetry(frame: Uint8ClampedArray): { mean: number; max: number } {
  const main = largestComponent(frame);
  let total = 0;
  let worst = 0;
  let rows = 0;
  for (let y = main.minY; y <= main.maxY; y += 1) {
    let left = SLIME_SIZE;
    let right = -1;
    for (let x = main.minX; x <= main.maxX; x += 1) {
      if (main.mask[y * SLIME_SIZE + x] !== 1) continue;
      if (x < left) left = x;
      if (x > right) right = x;
    }
    if (right - left < 20) continue;
    const asymmetry = Math.abs((SLIME_SIZE / 2 - left) - (right - SLIME_SIZE / 2));
    total += asymmetry;
    if (asymmetry > worst) worst = asymmetry;
    rows += 1;
  }
  return { mean: rows > 0 ? total / rows : 0, max: worst };
}

function maxDarkRun(
  frame: Uint8ClampedArray,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
): number {
  let longest = 0;
  for (let x = x0; x < x1; x += 1) {
    let run = 0;
    for (let y = y0; y < y1; y += 1) {
      const index = pixelIndex(x, y);
      const dark =
        (frame[index + 3] ?? 0) > 200 &&
        (frame[index] ?? 0) * 0.2126 +
          (frame[index + 1] ?? 0) * 0.7152 +
          (frame[index + 2] ?? 0) * 0.0722 <
          90;
      if (dark) {
        run += 1;
        if (run > longest) longest = run;
      } else {
        run = 0;
      }
    }
  }
  return longest;
}

describe("slime palette", () => {
  it("keeps every color valid for every state and expression", () => {
    for (const state of STATES) {
      for (const expression of EXPRESSIONS) {
        const palette = getPalette(state, 0.7, expression);
        expect(palette.ramp).toHaveLength(6);
        expect(palette.rim).toHaveLength(4);
        for (const color of [
          ...palette.ramp,
          ...palette.rim,
          palette.outline,
          palette.eye,
          palette.pupil,
          palette.mouth,
          palette.tongue,
          palette.spark,
          palette.accent,
        ]) {
          expect(color).toHaveLength(3);
          for (const channel of color) {
            expect(channel).toBeGreaterThanOrEqual(0);
            expect(channel).toBeLessThanOrEqual(255);
          }
        }
      }
    }
  });

  it("cycles the welcome ramp while idle stays fixed", () => {
    expect(getPalette("welcome", 0.2).ramp).not.toEqual(getPalette("welcome", 1.1).ramp);
    expect(getPalette("idle", 0.2).ramp).toEqual(getPalette("idle", 3).ramp);
    expect(blendRamp(getPalette("idle").ramp, getPalette("welcome").ramp, 0.5)).toHaveLength(6);
  });

  it("separates states and expressions", () => {
    const idle = getPalette("idle", 0, "neutral");
    expect(getPalette("hover", 0, "neutral")).not.toEqual(idle);
    expect(getPalette("open", 0, "neutral")).not.toEqual(idle);
    expect(getPalette("idle", 0, "happy")).not.toEqual(getPalette("idle", 0, "neutral"));
    expect(getPalette("idle", 0, "melted").ramp).not.toEqual(idle.ramp);
    expect(getPalette("idle", 0, "sleepy").ramp).not.toEqual(idle.ramp);
    expect(getPalette("idle", 0, "thinking").ramp).not.toEqual(idle.ramp);
  });

  it("mixes colors and clamps the amount", () => {
    expect(mixRgb([0, 0, 0], [100, 50, 20], 2)).toEqual([100, 50, 20]);
    expect(mixRgb([0, 0, 0], [100, 50, 20], 0.5)).toEqual([50, 25, 10]);
  });
});

describe("slime expression mapping", () => {
  it("maps states to default expressions", () => {
    for (const state of STATES) {
      expect(resolveExpression(state)).toBe(STATE_EXPRESSION[state]);
    }
    expect(resolveExpression("idle", "thinking")).toBe("thinking");
  });

  it("forces melted when disconnected", () => {
    expect(resolveExpression("open", "happy", true)).toBe("melted");
    expect(resolveExpression("welcome", undefined, true)).toBe("melted");
    expect(resolveExpression("idle", "melted")).toBe("melted");
  });

  it("exposes a larger default size", () => {
    expect(SLIME_SIZE).toBeGreaterThanOrEqual(80);
    expect(DEFAULT_SLIME_SIZE).toBeGreaterThanOrEqual(96);
    expect(DEFAULT_SLIME_SIZE).toBeLessThanOrEqual(112);
  });

  it("renders the resting pose on the ground", () => {
    for (const expression of EXPRESSIONS) {
      const pose = staticPose(expression);
      expect(pose.ground).toBe(1);
      expect(pose.lift).toBe(0);
      expect(pose.phase).toBe("rest");
    }
  });
});

describe("slime contact state machine", () => {
  it("orders the contact phases across one cycle", () => {
    for (const expression of EXPRESSIONS) {
      const spans = cyclePhases(expression);
      if (expression === "melted") {
        expect(spans).toHaveLength(1);
        expect(spans[0]?.phase).toBe("rest");
        continue;
      }
      expect(spans.map((span) => span.phase)).toEqual(PHASES);
      expect(spans[0]?.start).toBe(0);
      expect(spans[spans.length - 1]?.end).toBeCloseTo(1, 6);
      for (let index = 1; index < spans.length; index += 1) {
        expect(spans[index]?.start).toBeCloseTo(spans[index - 1]?.end ?? 0, 6);
      }
      const rest = spans[0];
      expect(rest ? rest.end - rest.start : 0).toBeGreaterThan(0.5);
    }
  });

  it("runs the phases in order through a cycle", () => {
    for (const expression of ANIMATED) {
      const motion = SLIME_MOTION[expression];
      const seen: SlimePhase[] = [];
      for (let step = 0; step < 600; step += 1) {
        const phase = poseAt((step / 600) * motion.period, expression).phase;
        if (seen[seen.length - 1] !== phase) seen.push(phase);
      }
      expect(seen).toEqual(PHASES);
    }
  });

  it("rests as a puddle for most of the cycle", () => {
    for (const expression of ANIMATED) {
      const motion = SLIME_MOTION[expression];
      const samples = 400;
      let grounded = 0;
      let airborne = 0;
      for (let step = 0; step < samples; step += 1) {
        const pose = poseAt((step / samples) * motion.period, expression);
        if (pose.ground >= 1 && pose.lift === 0) grounded += 1;
        if (pose.lift > 1) airborne += 1;
      }
      expect(grounded / samples).toBeGreaterThan(0.6);
      expect(grounded / samples).toBeLessThanOrEqual(0.95);
      expect(airborne / samples).toBeLessThan(0.35);
      expect(airborne).toBeGreaterThan(0);
    }
  });

  it("separates the resting puddle from the airborne droplet", () => {
    for (const expression of ANIMATED) {
      const motion = SLIME_MOTION[expression];
      const grounded = poseAt(phaseTime(expression, "rest"), expression);
      const airborne = poseAt(phaseTime(expression, "apex"), expression);
      expect(grounded.ground).toBe(1);
      expect(grounded.lift).toBe(0);
      expect(grounded.stretch).toBeLessThan(0.02);
      expect(airborne.ground).toBe(0);
      expect(airborne.lift).toBeGreaterThan(0);
      expect(airborne.lift).toBeLessThanOrEqual(motion.height + 1e-9);
      expect(grounded.heightScale).toBeLessThan(airborne.heightScale * 0.6);
      expect(grounded.widthScale).toBeGreaterThan(airborne.widthScale * 1.12);
    }
  });

  it("winds up before the launch and splats on impact", () => {
    for (const expression of ANIMATED) {
      const rest = poseAt(phaseTime(expression, "rest"), expression);
      const windup = poseAt(phaseTime(expression, "anticipate", 0.95), expression);
      expect(windup.ground).toBe(1);
      expect(windup.widthScale).toBeGreaterThan(rest.widthScale);
      expect(windup.heightScale).toBeLessThan(rest.heightScale);
      const launch = poseAt(phaseTime(expression, "launch", 0.95), expression);
      expect(launch.lift).toBe(0);
      expect(launch.ground).toBeLessThan(0.01);
      expect(launch.stretch).toBeGreaterThan(0.2);
      const rising = poseAt(phaseTime(expression, "rise", 0.9), expression);
      expect(rising.lift).toBeGreaterThan(0);
      const impact = poseAt(phaseTime(expression, "impact", 0.4), expression);
      expect(impact.ground).toBe(1);
      expect(impact.lift).toBe(0);
      expect(impact.splat).toBeGreaterThan(0.9);
      const settled = poseAt(phaseTime(expression, "settle", 0.99), expression);
      expect(Math.abs(settled.splat)).toBeLessThan(0.02);
    }
  });

  it("keeps every hop inside its height budget", () => {
    for (const expression of ANIMATED) {
      const motion = SLIME_MOTION[expression];
      for (let step = 0; step <= 240; step += 1) {
        const pose = poseAt((step / 240) * motion.period, expression);
        expect(pose.lift).toBeGreaterThanOrEqual(0);
        expect(pose.lift).toBeLessThanOrEqual(motion.height + 1e-9);
        expect(pose.stretch).toBeGreaterThanOrEqual(-1e-9);
        expect(pose.stretch).toBeLessThanOrEqual(0.31);
        expect(pose.ground).toBeGreaterThanOrEqual(0);
        expect(pose.ground).toBeLessThanOrEqual(1);
        expect(pose.widthScale).toBeGreaterThan(0.7);
        expect(pose.heightScale).toBeGreaterThan(0.3);
      }
    }
  });

  it("bounces taller for energetic expressions", () => {
    const meanLift = (expression: SlimeExpression): number => {
      const motion = SLIME_MOTION[expression];
      let total = 0;
      for (let step = 0; step < 240; step += 1) {
        total += poseAt((step / 240) * motion.period, expression).lift;
      }
      return total / 240;
    };
    expect(meanLift("happy")).toBeGreaterThan(meanLift("neutral"));
    expect(meanLift("curious")).toBeGreaterThan(meanLift("neutral"));
    expect(meanLift("excited")).toBeGreaterThan(meanLift("happy"));
    expect(meanLift("welcome")).toBeGreaterThan(meanLift("neutral"));
    expect(meanLift("sleepy")).toBeLessThan(meanLift("neutral"));
    expect(poseAt(1.2, "melted").lift).toBe(0);
    expect(poseAt(1.2, "melted").ground).toBe(1);
  });

  it("blinks briefly and stays open otherwise", () => {
    expect(blinkAt(0)).toBe(0);
    let closed = 0;
    const samples = 600;
    for (let step = 0; step < samples; step += 1) {
      const value = blinkAt(step / 60);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
      if (value > 0.5) closed += 1;
    }
    expect(closed).toBeGreaterThan(0);
    expect(closed / samples).toBeLessThan(0.15);
  });

  it("glitches rarely and never outside its envelope", () => {
    let active = 0;
    const samples = 1800;
    for (let step = 0; step < samples; step += 1) {
      const value = glitchAt(step / 60);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
      if (value > 0) active += 1;
    }
    expect(active).toBeGreaterThan(0);
    expect(active / samples).toBeLessThan(0.2);
    expect(glitchAt(3.3)).toBe(glitchAt(3.3));
  });

  it("tracks the pointer and eases the gaze", () => {
    expect(pointerGaze({ x: 5, y: -5 }, 0)).toEqual({ x: 1, y: -1 });
    expect(pointerGaze({ x: 0.5, y: -0.5 }, 0)).toEqual({ x: 0.5, y: -0.5 });
    const wandered = pointerGaze(null, 2.4);
    expect(Math.abs(wandered.x)).toBeLessThanOrEqual(0.55);
    const target = pointerGaze({ x: 0.8, y: -0.6 }, 0);
    const eased = smoothGaze({ x: 0, y: 0 }, target, 0.05);
    expect(eased.x).toBeGreaterThan(0);
    expect(eased.x).toBeLessThan(0.8);
    expect(eased.y).toBeLessThan(0);
  });

  it("biases the gaze per expression without killing pointer tracking", () => {
    expect(applyGazeBias("thinking", { x: 0, y: 0 }).y).toBeLessThan(0);
    expect(applyGazeBias("sleepy", { x: 0, y: 0 }).y).toBeGreaterThan(0);
    const tracked = applyGazeBias("neutral", { x: 1, y: -1 });
    expect(tracked.x).toBeGreaterThan(0);
    expect(tracked.y).toBeLessThan(0);
    expect(Math.abs(tracked.x)).toBeLessThanOrEqual(1);
  });

  it("animates melt drips inside a bounded length", () => {
    for (let index = 0; index < 4; index += 1) {
      const early = dripLength(0.1, index);
      const later = dripLength(0.9, index);
      expect(early).toBeGreaterThanOrEqual(2);
      expect(early).toBeLessThanOrEqual(6);
      expect(later).toBeGreaterThanOrEqual(2);
      expect(later).toBeLessThanOrEqual(6);
    }
    expect(dripLength(0.1, 0)).not.toBe(dripLength(0.9, 0));
    for (let step = 0; step < 40; step += 1) {
      expect(meltPulse(step / 20)).toBeGreaterThanOrEqual(0);
      expect(meltPulse(step / 20)).toBeLessThanOrEqual(1);
    }
  });

  it("fades a state-change glitch burst", () => {
    expect(glitchBurst(1, -1)).toBe(0);
    expect(glitchBurst(0.12, 0)).toBeGreaterThan(0);
    expect(glitchBurst(1, 0)).toBe(0);
  });

  it("clamps values", () => {
    expect(clamp(-2, 0, 1)).toBe(0);
    expect(clamp(2, 0, 1)).toBe(1);
    expect(clamp01(0.42)).toBe(0.42);
  });
});

describe("puddle silhouette", () => {
  it("rests as a wide puddle and jumps back into a droplet", () => {
    for (const expression of ANIMATED) {
      if (expression === "welcome") continue;
      const rest = bodyBounds(frameAt(expression, "rest"));
      const air = bodyBounds(frameAt(expression, "apex"));
      expect(rest.width / rest.height).toBeGreaterThan(2);
      expect(air.width / air.height).toBeLessThan(1.1);
      expect(rest.width / air.width).toBeGreaterThan(1.2);
      expect(rest.width / air.width).toBeLessThan(1.55);
      expect(rest.height / air.height).toBeGreaterThan(0.4);
      expect(rest.height / air.height).toBeLessThan(0.6);
      expect(rest.maxY).toBeGreaterThanOrEqual(80);
      expect(air.maxY).toBeLessThan(rest.maxY);
      expect(rest.maxX - rest.minX).toBeGreaterThan(air.maxX - air.minX);
    }
  });

  it("stays wide for the whole resting phase", () => {
    for (const expression of ANIMATED) {
      for (let step = 0; step <= 6; step += 1) {
        const bounds = bodyBounds(frameAt(expression, "rest", step / 6));
        expect(bounds.width / bounds.height).toBeGreaterThan(1.8);
        expect(bounds.maxY).toBeGreaterThanOrEqual(80);
      }
    }
  });

  it("overshoots the resting width on impact", () => {
    for (const expression of ANIMATED) {
      if (expression === "welcome") continue;
      const rest = bodyBounds(frameAt(expression, "rest"));
      let peak = rest.width;
      let impactHeight = rest.height;
      for (let step = 0; step <= 8; step += 1) {
        const bounds = bodyBounds(frameAt(expression, "impact", step / 8));
        if (bounds.width > peak) peak = bounds.width;
        if (step === 3) impactHeight = bounds.height;
      }
      expect(peak / rest.width).toBeGreaterThan(1.06);
      expect(peak / rest.width).toBeLessThan(1.35);
      expect(impactHeight).toBeLessThan(rest.height);
    }
  });

  it("keeps the widest splat inside the framebuffer", () => {
    const samples = 24;
    for (const expression of EXPRESSIONS) {
      const period = SLIME_MOTION[expression].period > 0 ? SLIME_MOTION[expression].period : 1;
      for (let step = 0; step < samples; step += 1) {
        const frame = renderSlimeFrame({ expression, time: (step / samples) * period });
        for (let index = 0; index < SLIME_SIZE; index += 1) {
          expect(alphaAt(frame, index, 0)).toBe(0);
          expect(alphaAt(frame, index, SLIME_SIZE - 1)).toBe(0);
          expect(alphaAt(frame, 0, index)).toBe(0);
          expect(alphaAt(frame, SLIME_SIZE - 1, index)).toBe(0);
        }
        const bounds = bodyBounds(frame);
        expect(bounds.minX).toBeGreaterThanOrEqual(3);
        expect(bounds.maxX).toBeLessThanOrEqual(SLIME_SIZE - 4);
        expect(bounds.minY).toBeGreaterThanOrEqual(3);
        expect(bounds.maxY).toBeLessThanOrEqual(SLIME_SIZE - 4);
      }
    }
  }, 20_000);
});

describe("slime face", () => {
  it("squints on the ground and opens the eyes in the air", () => {
    const grounded = frameAt("neutral", "rest");
    const airborne = frameAt("neutral", "apex");
    const groundRun = maxDarkRun(grounded, 28, 68, 56, 76);
    const airRun = maxDarkRun(airborne, 22, 74, 28, 58);
    expect(groundRun).toBeLessThanOrEqual(5);
    expect(airRun).toBeGreaterThanOrEqual(6);
    expect(airRun).toBeGreaterThanOrEqual(groundRun + 2);
  });

  it("composites the face onto the puddle", () => {
    const frame = frameAt("neutral", "rest");
    let white = 0;
    for (let y = 52; y < 82; y += 1) {
      for (let x = 24; x < 72; x += 1) {
        if (isEyeWhite(frame, x, y)) white += 1;
      }
    }
    expect(white).toBeGreaterThan(10);
  });

  it("moves the pupils when the pointer gaze changes", () => {
    const left = renderSlimeFrame({
      expression: "neutral",
      time: phaseTime("neutral", "rest"),
      gazeX: -1,
      gazeY: 0,
    });
    const right = renderSlimeFrame({
      expression: "neutral",
      time: phaseTime("neutral", "rest"),
      gazeX: 1,
      gazeY: 0,
    });
    expect(regionDifference(left, right, 24, 56, 72, 74)).toBeGreaterThan(4);
  });

  it("animates the talking mouth", () => {
    const first = renderSlimeFrame({ expression: "talking", time: 0.1 });
    const second = renderSlimeFrame({ expression: "talking", time: 0.3 });
    expect(regionDifference(first, second, 32, 66, 64, 82)).toBeGreaterThan(4);
  });

  it("changes the head for every non-neutral expression", () => {
    const neutral = renderSlimeFrame({ expression: "neutral", still: true });
    for (const expression of EXPRESSIONS) {
      if (expression === "neutral") continue;
      const varied = renderSlimeFrame({ expression, still: true });
      expect(regionDifference(neutral, varied, 24, 46, 72, 82)).toBeGreaterThan(12);
    }
  });
});

describe("ordered dithering", () => {
  it("covers a full 4x4 tile deterministically", () => {
    const values = new Set<number>();
    for (let y = 0; y < 4; y += 1) {
      for (let x = 0; x < 4; x += 1) {
        const value = bayer(x, y);
        expect(value).toBeGreaterThan(0);
        expect(value).toBeLessThan(1);
        values.add(value);
      }
    }
    expect(values.size).toBe(16);
    expect(bayer(5, 7)).toBe(bayer(1, 3));
  });
});

describe("slime frame", () => {
  it("renders a transparent framebuffer with no visible container", () => {
    const frame = renderSlimeFrame({ time: 0.6 });
    expect(frame).toHaveLength(SLIME_SIZE * SLIME_SIZE * 4);
    for (let index = 3; index < frame.length; index += 4) {
      expect(frame[index]).toBeGreaterThanOrEqual(0);
      expect(frame[index]).toBeLessThanOrEqual(255);
    }
    for (const [x, y] of [
      [0, 0],
      [SLIME_SIZE - 1, 0],
      [0, SLIME_SIZE - 1],
      [SLIME_SIZE - 1, SLIME_SIZE - 1],
      [2, SLIME_SIZE / 2],
      [SLIME_SIZE - 3, SLIME_SIZE / 2],
    ] as const) {
      expect(alphaAt(frame, x, y)).toBe(0);
    }
    for (let x = 0; x < SLIME_SIZE; x += 1) {
      expect(alphaAt(frame, x, 0)).toBe(0);
      expect(alphaAt(frame, x, SLIME_SIZE - 1)).toBe(0);
    }
    for (let y = 0; y < SLIME_SIZE; y += 1) {
      expect(alphaAt(frame, 0, y)).toBe(0);
      expect(alphaAt(frame, SLIME_SIZE - 1, y)).toBe(0);
    }
    let transparent = 0;
    let solid = 0;
    for (let index = 3; index < frame.length; index += 4) {
      if (frame[index] === 0) transparent += 1;
      if (frame[index] === 255) solid += 1;
    }
    expect(transparent).toBeGreaterThan(SLIME_SIZE * SLIME_SIZE * 0.55);
    expect(solid).toBeGreaterThan(500);
    expect(alphaAt(frame, SLIME_SIZE / 2, Math.round(SLIME_SIZE * 0.62))).toBe(255);
  });

  it("is deterministic and animated", () => {
    const first = Buffer.from(renderSlimeFrame({ time: 0.5 }));
    const second = Buffer.from(renderSlimeFrame({ time: 0.5 }));
    expect(first.equals(second)).toBe(true);
    expect(first.equals(Buffer.from(renderSlimeFrame({ time: 2.9 })))).toBe(false);
  });

  it("freezes to one frame when reduced motion is requested", () => {
    const still = Buffer.from(renderSlimeFrame({ still: true }));
    const later = Buffer.from(
      renderSlimeFrame({
        still: true,
        time: 9,
        gazeX: 1,
        gazeY: -1,
        glitch: 1,
        expression: "excited",
        disconnected: true,
      }),
    );
    expect(still.equals(later)).toBe(false);
    const neutralStill = Buffer.from(renderSlimeFrame({ still: true, expression: "neutral" }));
    const neutralLater = Buffer.from(
      renderSlimeFrame({
        still: true,
        time: 9,
        gazeX: 1,
        gazeY: -1,
        glitch: 1,
        expression: "neutral",
        state: "idle",
      }),
    );
    expect(neutralStill.equals(neutralLater)).toBe(true);
  });

  it("draws a bright cyan character on transparency", () => {
    const frame = renderSlimeFrame({ time: 0.6 });
    let bright = 0;
    let cyan = 0;
    for (let y = 44; y < 88; y += 1) {
      for (let x = 8; x < 88; x += 1) {
        if (pixelLuma(frame, x, y) > 200) bright += 1;
        const index = pixelIndex(x, y);
        const red = frame[index] ?? 0;
        const green = frame[index + 1] ?? 0;
        const blue = frame[index + 2] ?? 0;
        if (green > 180 && blue > 180 && red < 160) cyan += 1;
      }
    }
    expect(bright).toBeGreaterThan(20);
    expect(cyan).toBeGreaterThan(300);
  });

  it("keeps scanlines on the body instead of the background", () => {
    const frame = renderSlimeFrame({ still: true });
    let even = 0;
    let odd = 0;
    let evenRows = 0;
    let oddRows = 0;
    for (let y = 60; y < 78; y += 1) {
      for (let x = 30; x < 42; x += 1) {
        const luma = pixelLuma(frame, x, y);
        if (y % 2 === 0) {
          even += luma;
        } else {
          odd += luma;
        }
      }
      if (y % 2 === 0) evenRows += 1;
      else oddRows += 1;
    }
    expect(even / evenRows).toBeGreaterThan(odd / oddRows);
    expect(alphaAt(frame, 4, 50)).toBe(0);
    expect(alphaAt(frame, 4, 51)).toBe(0);
  });

  it("changes the silhouette and palette per state", () => {
    const idle = Buffer.from(renderSlimeFrame({ state: "idle", time: 0.6 }));
    for (const state of STATES) {
      if (state === "idle") continue;
      expect(idle.equals(Buffer.from(renderSlimeFrame({ state, time: 0.6 })))).toBe(false);
    }
  });

  it("renders ten visually distinct expressions", () => {
    const keys = new Set<string>();
    for (const expression of EXPRESSIONS) {
      const first = renderSlimeFrame({ expression, time: phaseTime(expression, "rest", 0.2) });
      const second = renderSlimeFrame({ expression, time: phaseTime(expression, "rest", 0.7) });
      keys.add(frameKey(first) + frameKey(second));
    }
    expect(keys.size).toBe(EXPRESSIONS.length);
  });

  it("droops into a melted puddle with X eyes", () => {
    const standing = renderSlimeFrame({ expression: "neutral", time: 0.3 });
    const melted = renderSlimeFrame({ expression: "melted", time: 0.3 });
    expect(rowsCoverage(melted, 86, 94)).toBeGreaterThan(rowsCoverage(standing, 86, 94) + 10);
    let maxY = 0;
    for (let y = 0; y < SLIME_SIZE; y += 1) {
      for (let x = 0; x < SLIME_SIZE; x += 1) {
        if (alphaAt(melted, x, y) > 0 && y > maxY) maxY = y;
      }
    }
    expect(maxY).toBeGreaterThan(88);
    let accent = 0;
    for (let y = 52; y < 64; y += 1) {
      for (let x = 32; x < 64; x += 1) {
        const index = pixelIndex(x, y);
        const red = melted[index] ?? 0;
        const green = melted[index + 1] ?? 0;
        const blue = melted[index + 2] ?? 0;
        if (red > 200 && green < 140 && blue > 140) accent += 1;
      }
    }
    expect(accent).toBeGreaterThan(10);
  });

  it("forces the melted state when disconnected", () => {
    const melted = Buffer.from(renderSlimeFrame({ expression: "melted", time: 0.3 }));
    const disconnected = Buffer.from(renderSlimeFrame({ disconnected: true, time: 0.3 }));
    expect(melted.equals(disconnected)).toBe(true);
    const open = Buffer.from(renderSlimeFrame({ state: "open", time: 0.3 }));
    expect(open.equals(disconnected)).toBe(false);
  });

  it("tears body rows during a glitch without touching transparency", () => {
    let time = 0.9;
    while (glitchAt(time) > 0) time += 0.01;
    const calm = renderSlimeFrame({ time });
    const glitched = renderSlimeFrame({ time, glitch: 1 });
    expect(Buffer.from(calm).equals(Buffer.from(glitched))).toBe(false);
    let changed = 0;
    for (let y = 0; y < SLIME_SIZE; y += 1) {
      for (let x = 0; x < SLIME_SIZE; x += 1) {
        const index = pixelIndex(x, y);
        const calmAlpha = calm[index + 3] ?? 0;
        const glitchAlpha = glitched[index + 3] ?? 0;
        if (calmAlpha === 0) {
          expect(glitchAlpha).toBe(0);
          expect(glitched[index]).toBe(0);
          expect(glitched[index + 1]).toBe(0);
          expect(glitched[index + 2]).toBe(0);
        }
        const differs =
          (calm[index] ?? 0) !== (glitched[index] ?? 0) ||
          (calm[index + 1] ?? 0) !== (glitched[index + 1] ?? 0) ||
          (calm[index + 2] ?? 0) !== (glitched[index + 2] ?? 0) ||
          calmAlpha !== glitchAlpha;
        if (differs) changed += 1;
      }
    }
    expect(changed).toBeGreaterThan(12);
  });

  it("keeps every expression body inside the framebuffer", () => {
    for (const expression of EXPRESSIONS) {
      const frame = renderSlimeFrame({ expression, still: true });
      const corners = [
        alphaAt(frame, 0, 0),
        alphaAt(frame, SLIME_SIZE - 1, 0),
        alphaAt(frame, 0, SLIME_SIZE - 1),
        alphaAt(frame, SLIME_SIZE - 1, SLIME_SIZE - 1),
      ];
      expect(corners).toEqual([0, 0, 0, 0]);
      let opaque = 0;
      for (let index = 3; index < frame.length; index += 4) {
        if (frame[index] === 255) opaque += 1;
      }
      expect(opaque).toBeLessThan(SLIME_SIZE * SLIME_SIZE * 0.65);
    }
  });
});

describe("organic polish", () => {
  it("spans both contact morphs across 120-160ms", () => {
    for (const expression of ANIMATED) {
      const timing = transitionDurations(expression);
      expect(timing.takeoff).toBeGreaterThanOrEqual(0.12);
      expect(timing.takeoff).toBeLessThanOrEqual(0.16);
      expect(timing.landing).toBeGreaterThanOrEqual(0.12);
      expect(timing.landing).toBeLessThanOrEqual(0.16);
      const phases = cyclePhases(expression);
      const rest = phases[0];
      expect(rest ? rest.start : -1).toBe(0);
      const settle = phases[phases.length - 1];
      expect(settle ? settle.end : 0).toBeCloseTo(1, 6);
    }
  });

  it("lifts the jump high enough to separate from the puddle", () => {
    const motion = SLIME_MOTION.neutral;
    let peak = 0;
    for (let step = 0; step <= 240; step += 1) {
      peak = Math.max(peak, poseAt((step / 240) * motion.period).lift);
    }
    expect(peak).toBeGreaterThanOrEqual(10);
    expect(peak).toBeLessThanOrEqual(14);
    const rest = bodyBounds(frameAt("neutral", "rest"));
    const apex = bodyBounds(frameAt("neutral", "apex"));
    expect(apex.minY).toBeLessThan(rest.minY - 25);
    expect(apex.maxY).toBeLessThanOrEqual(rest.maxY - 8);
  });

  it("balances puddle volume against airborne volume", () => {
    const restWidths: number[] = [];
    const restHeights: number[] = [];
    const restAreas: number[] = [];
    const airWidths: number[] = [];
    const airHeights: number[] = [];
    const airAreas: number[] = [];
    const motion = SLIME_MOTION.neutral;
    const restSpan = cyclePhases("neutral")[0];
    const apexSpan = cyclePhases("neutral").find((span) => span.phase === "apex");
    for (let step = 0; step < 24; step += 1) {
      const restTime =
        ((restSpan?.start ?? 0) +
          (((restSpan?.end ?? 1) - (restSpan?.start ?? 0)) * (step + 0.5)) / 24) *
        motion.period;
      const rest = largestComponent(renderSlimeFrame({ expression: "neutral", time: restTime }));
      restWidths.push(rest.width);
      restHeights.push(rest.height);
      restAreas.push(rest.pixels);
    }
    for (let step = 0; step < 12; step += 1) {
      const apexTime =
        ((apexSpan?.start ?? 0) +
          (((apexSpan?.end ?? 1) - (apexSpan?.start ?? 0)) * (step + 0.5)) / 12) *
        motion.period;
      const air = largestComponent(renderSlimeFrame({ expression: "neutral", time: apexTime }));
      airWidths.push(air.width);
      airHeights.push(air.height);
      airAreas.push(air.pixels);
    }
    const restArea = median(restAreas);
    const airArea = median(airAreas);
    expect(restArea / airArea).toBeGreaterThanOrEqual(0.68);
    expect(restArea / airArea).toBeLessThanOrEqual(0.78);
    expect(median(restWidths) / median(airWidths)).toBeGreaterThanOrEqual(1.25);
    expect(median(restWidths) / median(airWidths)).toBeLessThanOrEqual(1.38);
    expect(median(restHeights) / median(airHeights)).toBeGreaterThanOrEqual(0.5);
    expect(median(restHeights) / median(airHeights)).toBeLessThanOrEqual(0.6);
  });

  it("keeps every frame delta inside its budget", () => {
    const expression: SlimeExpression = "neutral";
    const period = SLIME_MOTION[expression].period;
    const start = glitchFreeStart(period);
    let previous: { height: number; width: number; white: number } | null = null;
    let maxHeight = 0;
    let maxWidth = 0;
    let maxWhite = 0;
    for (let step = 0; step <= Math.ceil(period * 60); step += 1) {
      const time = start + step / 60;
      const frame = renderSlimeFrame({ expression, time });
      const bounds = bodyBounds(frame);
      const white = eyeWhiteCount(frame, time, expression);
      if (previous) {
        maxHeight = Math.max(maxHeight, Math.abs(bounds.height - previous.height));
        maxWidth = Math.max(maxWidth, Math.abs(bounds.width - previous.width));
        maxWhite = Math.max(maxWhite, Math.abs(white - previous.white));
      }
      previous = { height: bounds.height, width: bounds.width, white };
    }
    expect(maxHeight).toBeLessThan(12);
    expect(maxWidth).toBeLessThan(13);
    expect(maxWhite).toBeLessThan(20);
  });

  it("leaves a detached edge droplet and an uneven silhouette", () => {
    const expression: SlimeExpression = "neutral";
    const period = SLIME_MOTION[expression].period;
    const restSpan = cyclePhases(expression)[0];
    const asymmetryMean: number[] = [];
    const asymmetryMax: number[] = [];
    for (let cycle = 0; cycle < 5; cycle += 1) {
      for (let step = 0; step < 4; step += 1) {
        const restTime =
          ((restSpan?.start ?? 0) +
            (((restSpan?.end ?? 1) - (restSpan?.start ?? 0)) * (step + 0.5)) / 4) *
            period +
          cycle * period;
        const frame = renderSlimeFrame({ expression, time: restTime });
        const components = frameComponents(frame);
        expect(components.length).toBeGreaterThanOrEqual(2);
        const largest = components[0];
        const total = components.reduce((sum, item) => sum + item.pixels, 0);
        expect(largest ? largest.pixels / total : 0).toBeGreaterThan(0.85);
        const satellite = components[1];
        expect(satellite ? satellite.pixels : 0).toBeGreaterThanOrEqual(4);
        expect(satellite ? satellite.pixels : 0).toBeLessThanOrEqual(40);
        expect(satellite ? satellite.maxY : 0).toBeGreaterThanOrEqual(GROUND - 12);
        expect(satellite ? satellite.minX : 0).toBeGreaterThanOrEqual(3);
        if (step === 0) {
          const asymmetry = puddleAsymmetry(frame);
          asymmetryMean.push(asymmetry.mean);
          asymmetryMax.push(asymmetry.max);
        }
      }
    }
    expect(Math.min(...asymmetryMean)).toBeGreaterThanOrEqual(1.2);
    expect(Math.max(...asymmetryMax)).toBeGreaterThanOrEqual(3);
  });

  it("sways the puddle width by a few pixels while resting", () => {
    const expression: SlimeExpression = "neutral";
    const period = SLIME_MOTION[expression].period;
    const restSpan = cyclePhases(expression)[0];
    const widths: number[] = [];
    for (let cycle = 0; cycle < 8; cycle += 1) {
      for (let step = 0; step < 6; step += 1) {
        const restTime =
          ((restSpan?.start ?? 0) +
            (((restSpan?.end ?? 1) - (restSpan?.start ?? 0)) * (step + 0.5)) / 6) *
            period +
          cycle * period;
        const frame = renderSlimeFrame({ expression, time: restTime });
        widths.push(bodyBounds(frame).width);
      }
    }
    const range = Math.max(...widths) - Math.min(...widths);
    expect(range).toBeGreaterThanOrEqual(3);
    expect(range).toBeLessThanOrEqual(7);
  });

  it("closes and opens the eyes continuously", () => {
    const expression: SlimeExpression = "neutral";
    const rest = frameAt(expression, "rest");
    const apex = frameAt(expression, "apex");
    const restTime = phaseTime(expression, "rest");
    const apexTime = phaseTime(expression, "apex");
    const restWhite = eyeWhiteCount(rest, restTime, expression);
    const apexWhite = eyeWhiteCount(apex, apexTime, expression);
    expect(restWhite).toBeGreaterThan(10);
    expect(restWhite).toBeLessThan(apexWhite * 0.65);
    const phases = cyclePhases(expression);
    const launch = phases.find((span) => span.phase === "launch");
    const previousWhite = eyeWhiteCount(
      renderSlimeFrame({ expression, time: (launch?.start ?? 0) * SLIME_MOTION[expression].period }),
      (launch?.start ?? 0) * SLIME_MOTION[expression].period,
      expression,
    );
    let last = previousWhite;
    for (let step = 1; step <= 8; step += 1) {
      const span = launch ?? { start: 0, end: 1 };
      const time = (span.start + ((span.end - span.start) * step) / 8) * SLIME_MOTION[expression].period;
      const white = eyeWhiteCount(renderSlimeFrame({ expression, time }), time, expression);
      expect(white).toBeGreaterThanOrEqual(last - 2);
      last = white;
    }
  });

  it("caps the animation at 30fps", () => {
    expect(SLIME_MAX_FPS).toBe(30);
    expect(SLIME_FRAME_INTERVAL_MS).toBeCloseTo(1000 / 30, 6);
  });
});
describe("right-edge peek", () => {
  function trimFrame(peek: number, still = true): Uint8ClampedArray {
    return renderSlimeFrame({ expression: "neutral", still, peek });
  }

  function calmTime(): number {
    for (let time = 0; time < 12; time += 1 / 60) {
      if (glitchAt(time) === 0 && blinkAt(time) === 0) return time;
    }
    return 0;
  }

  it("keeps the organic puddle untouched at zero peek", () => {
    for (const expression of EXPRESSIONS) {
      for (const time of [0.2, 1.4, 2.7]) {
        const plain = Buffer.from(renderSlimeFrame({ expression, time }));
        const zero = Buffer.from(renderSlimeFrame({ expression, time, peek: 0 }));
        expect(zero.equals(plain)).toBe(true);
      }
    }
    expect(
      Buffer.from(renderSlimeFrame({ still: true, peek: 0 })).equals(
        Buffer.from(renderSlimeFrame({ still: true })),
      ),
    ).toBe(true);
  });

  it("squeezes an upright head mostly past the right edge", () => {
    const rest = bodyBounds(trimFrame(0));
    const peek = bodyBounds(trimFrame(1));
    expect(peek.maxX).toBe(SLIME_SIZE - 1);
    expect(peek.minX).toBeGreaterThan(SLIME_SIZE / 2);
    expect(peek.minX).toBeGreaterThan(rest.minX + 30);
    expect(peek.height).toBeGreaterThan(peek.width);
    expect(peek.height).toBeGreaterThan(rest.height * 1.8);
    expect(peek.width).toBeLessThan(rest.width * 0.7);
  });

  it("adheres to the right edge with a bright broken contact rim", () => {
    const frame = trimFrame(1);
    const contactRows: number[] = [];
    for (let y = 0; y < SLIME_SIZE; y += 1) {
      if (alphaAt(frame, SLIME_SIZE - 1, y) > 200) contactRows.push(y);
    }
    expect(contactRows.length).toBeGreaterThan(40);
    const first = contactRows[0] ?? 0;
    const last = contactRows[contactRows.length - 1] ?? 0;
    expect(first).toBeLessThan(30);
    expect(last).toBeGreaterThan(78);
    let runs = 0;
    let previous = -2;
    for (const y of contactRows) {
      if (y !== previous + 1) runs += 1;
      previous = y;
    }
    expect(runs).toBeGreaterThanOrEqual(3);
    let bright = 0;
    for (let y = 0; y < SLIME_SIZE; y += 1) {
      for (let x = SLIME_SIZE - 4; x < SLIME_SIZE; x += 1) {
        if (alphaAt(frame, x, y) === 255 && pixelLuma(frame, x, y) > 170) bright += 1;
      }
    }
    expect(bright).toBeGreaterThan(40);
    expect(alphaAt(trimFrame(0), SLIME_SIZE - 1, 48)).toBe(0);
  });

  it("hangs sticky tendrils and droplets off the pressed head", () => {
    const frame = trimFrame(1);
    const main = largestComponent(frame);
    const components = frameComponents(frame);
    expect(components.length).toBeGreaterThanOrEqual(2);
    const droplet = components[1];
    expect(droplet?.minX ?? 0).toBeGreaterThanOrEqual(86);
    expect(droplet?.minY ?? SLIME_SIZE).toBeLessThan(main.minY);
    expect(droplet?.pixels ?? 0).toBeGreaterThanOrEqual(8);
    expect(droplet?.pixels ?? 0).toBeLessThanOrEqual(40);
    let upper = 0;
    let upperRows = 0;
    for (let y = 12; y < 27; y += 1) {
      let row = 0;
      for (let x = 85; x < SLIME_SIZE; x += 1) {
        if (alphaAt(frame, x, y) > 200) row += 1;
      }
      if (row > 0) {
        upperRows += 1;
        upper += row;
      }
    }
    expect(upper).toBeGreaterThan(20);
    expect(upperRows).toBeGreaterThanOrEqual(4);
    let lower = 0;
    let lowerRows = 0;
    for (let y = 83; y < 92; y += 1) {
      let row = 0;
      for (let x = 84; x < SLIME_SIZE; x += 1) {
        if (alphaAt(frame, x, y) > 200) row += 1;
      }
      if (row > 0) {
        lowerRows += 1;
        lower += row;
      }
    }
    expect(lower).toBeGreaterThan(10);
    expect(lowerRows).toBeGreaterThanOrEqual(3);
  });

  it("stretches and lags through the peel instead of sliding", () => {
    const rest = bodyBounds(trimFrame(0));
    const middle = bodyBounds(trimFrame(0.5));
    const peek = bodyBounds(trimFrame(1));
    expect(middle.width).toBeGreaterThan(peek.width + 10);
    expect(middle.height).toBeLessThan(peek.height - 10);
    expect(middle.pixels).toBeGreaterThan(peek.pixels);
    expect(middle.minX).toBeLessThan(peek.minX - 20);
    expect(peek.minX).toBeGreaterThan(rest.minX + 40);
  });

  it("never clips the silhouette against the top or left margin", () => {
    for (const peek of [0.25, 0.5, 0.75, 1]) {
      const frame = trimFrame(peek);
      const bounds = bodyBounds(frame);
      expect(bounds.minX).toBeGreaterThanOrEqual(3);
      expect(bounds.minY).toBeGreaterThanOrEqual(3);
      for (let edge = 0; edge < 3; edge += 1) {
        for (let axis = 0; axis < SLIME_SIZE; axis += 1) {
          expect(alphaAt(frame, axis, edge)).toBe(0);
          expect(alphaAt(frame, edge, axis)).toBe(0);
        }
      }
    }
  });

  it("peels from the puddle to the hidden head without jumps", () => {
    const samples = Array.from({ length: 13 }, (_, step) => bodyBounds(trimFrame(step / 12)));
    expect(samples[0]?.minX ?? SLIME_SIZE).toBeLessThan(12);
    expect(samples[12]?.minX ?? 0).toBeGreaterThan(50);
    for (let index = 1; index < samples.length; index += 1) {
      const previous = samples[index - 1];
      const current = samples[index];
      if (!previous || !current) continue;
      expect(Math.abs(current.width - previous.width)).toBeLessThanOrEqual(10);
      expect(Math.abs(current.height - previous.height)).toBeLessThanOrEqual(14);
      expect(current.maxX).toBeGreaterThanOrEqual(previous.maxX);
      expect(current.minY).toBeLessThanOrEqual(previous.minY);
    }
    expect(
      regionDifference(trimFrame(0), trimFrame(0.02), 0, 0, SLIME_SIZE, SLIME_SIZE),
    ).toBeLessThan(400);
  });

  it("keeps the face, gaze and blink while peeking", () => {
    const calm = calmTime();
    const frame = renderSlimeFrame({ expression: "neutral", time: calm, peek: 1 });
    let whites = 0;
    for (let y = 30; y < 62; y += 1) {
      for (let x = 50; x < SLIME_SIZE; x += 1) {
        if (isEyeWhite(frame, x, y)) whites += 1;
      }
    }
    expect(whites).toBeGreaterThan(40);
    const left = renderSlimeFrame({ expression: "neutral", time: calm, peek: 1, gazeX: -1, gazeY: 0 });
    const right = renderSlimeFrame({ expression: "neutral", time: calm, peek: 1, gazeX: 1, gazeY: 0 });
    expect(regionDifference(left, right, 50, 30, SLIME_SIZE, 62)).toBeGreaterThan(8);
    let blinkTime = -1;
    for (let time = 0; time < 12; time += 1 / 60) {
      if (glitchAt(time) === 0 && blinkAt(time) > 0.95) {
        blinkTime = time;
        break;
      }
    }
    expect(blinkTime).toBeGreaterThanOrEqual(0);
    const closed = renderSlimeFrame({ expression: "neutral", time: blinkTime, peek: 1 });
    expect(regionDifference(frame, closed, 50, 30, SLIME_SIZE, 62)).toBeGreaterThan(20);
  });

  it("freezes the peek for reduced motion", () => {
    const still = Buffer.from(renderSlimeFrame({ expression: "neutral", still: true, peek: 1 }));
    const later = Buffer.from(
      renderSlimeFrame({
        expression: "neutral",
        still: true,
        peek: 1,
        time: 9,
        gazeX: 1,
        gazeY: -1,
        glitch: 1,
      }),
    );
    expect(still.equals(later)).toBe(true);
    expect(still.equals(Buffer.from(renderSlimeFrame({ expression: "neutral", still: true })))).toBe(
      false,
    );
  });
});

describe("peek spring", () => {
  it("hides the head with a short elastic overshoot", () => {
    let spring = createPeekSpring(0);
    let peak = 0;
    for (let step = 0; step < 90; step += 1) {
      spring = stepPeekSpring(spring, 1, 1 / 60);
      peak = Math.max(peak, spring.value);
    }
    expect(spring.value).toBeCloseTo(1, 3);
    expect(peak).toBeGreaterThan(1.005);
    expect(peak).toBeLessThan(1.12);
  });

  it("reveals past the full pose before settling", () => {
    let spring = createPeekSpring(1);
    let trough = 1;
    for (let step = 0; step < 90; step += 1) {
      spring = stepPeekSpring(spring, 0, 1 / 60);
      trough = Math.min(trough, spring.value);
    }
    expect(spring.value).toBeCloseTo(0, 3);
    expect(trough).toBeLessThan(-0.005);
    expect(trough).toBeGreaterThan(-0.2);
  });

  it("clamps targets and tolerates long frames", () => {
    let spring = createPeekSpring(0);
    for (let step = 0; step < 60; step += 1) {
      spring = stepPeekSpring(spring, 5, 0.2);
    }
    expect(spring.value).toBeCloseTo(1, 3);
    expect(Number.isFinite(spring.value)).toBe(true);
    expect(stepPeekSpring(createPeekSpring(0), -3, 1 / 60).value).toBeGreaterThanOrEqual(0);
  });
});
