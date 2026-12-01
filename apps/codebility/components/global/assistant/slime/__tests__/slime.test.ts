import { describe, expect, it } from "vitest";

import {
  applyGazeBias,
  blinkAt,
  clamp,
  clamp01,
  dripLength,
  glitchAt,
  glitchBurst,
  meltPulse,
  pointerGaze,
  poseAt,
  SLIME_MOTION,
  smoothGaze,
} from "../motion";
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
import { bayer, renderSlimeFrame } from "../render";

const STATES: readonly SlimeState[] = SLIME_STATES;
const EXPRESSIONS: readonly SlimeExpression[] = SLIME_EXPRESSIONS;

function pixelIndex(x: number, y: number): number {
  return (y * SLIME_SIZE + x) * 4;
}

function alphaAt(frame: Uint8ClampedArray, x: number, y: number): number {
  return frame[pixelIndex(x, y) + 3] ?? 0;
}

function pixelLuma(frame: Uint8ClampedArray, x: number, y: number): number {
  const index = pixelIndex(x, y);
  return (frame[index] ?? 0) * 0.2126 + (frame[index + 1] ?? 0) * 0.7152 + (frame[index + 2] ?? 0) * 0.0722;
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
});

describe("slime motion", () => {
  it("keeps every expression hop above ground and inside its height budget", () => {
    for (const expression of EXPRESSIONS) {
      const motion = SLIME_MOTION[expression];
      for (let step = 0; step <= 48; step += 1) {
        const time = motion.period > 0 ? (step / 48) * motion.period : step / 48;
        const pose = poseAt(time, expression);
        expect(pose.lift).toBeGreaterThanOrEqual(motion.restLift - 1e-9);
        expect(pose.lift).toBeLessThanOrEqual(motion.restLift + motion.height + 1e-9);
        expect(pose.squash).toBeGreaterThanOrEqual(-0.25);
        expect(pose.squash).toBeLessThanOrEqual(0.25);
        expect(Math.abs(pose.lean)).toBeLessThanOrEqual(0.71);
      }
    }
  });

  it("bounces taller for energetic expressions and stays grounded when melted", () => {
    const meanLift = (expression: SlimeExpression): number => {
      const motion = SLIME_MOTION[expression];
      let total = 0;
      for (let step = 0; step < 60; step += 1) {
        total += poseAt((step / 60) * (motion.period || 1), expression).lift;
      }
      return total / 60;
    };
    expect(meanLift("happy")).toBeGreaterThan(meanLift("neutral"));
    expect(meanLift("curious")).toBeGreaterThan(meanLift("neutral"));
    expect(meanLift("excited")).toBeGreaterThan(meanLift("happy"));
    expect(meanLift("welcome")).toBeGreaterThan(meanLift("neutral"));
    expect(meanLift("sleepy")).toBeLessThan(meanLift("neutral"));
    expect(poseAt(1.2, "melted").lift).toBe(0);
    expect(poseAt(1.2, "melted").squash).toBeGreaterThan(0);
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
    expect(alphaAt(frame, SLIME_SIZE / 2, Math.round(SLIME_SIZE * 0.6))).toBe(255);
  });

  it("is deterministic and animated", () => {
    const first = Buffer.from(renderSlimeFrame({ time: 0.5 }));
    const second = Buffer.from(renderSlimeFrame({ time: 0.5 }));
    expect(first.equals(second)).toBe(true);
    expect(first.equals(Buffer.from(renderSlimeFrame({ time: 1.4 })))).toBe(false);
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
    for (let y = 26; y < 84; y += 1) {
      for (let x = 18; x < 80; x += 1) {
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
    for (let y = 50; y < 70; y += 1) {
      for (let x = 28; x < 40; x += 1) {
        const luma = pixelLuma(frame, x, y);
        if (y % 2 === 0) {
          even += luma;
        } else {
          odd += luma;
        }
      }
    }
    expect(even / 120).toBeGreaterThan(odd / 120);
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
      const first = renderSlimeFrame({ expression, time: 0.42, state: "idle" });
      const second = renderSlimeFrame({ expression, time: 0.83, state: "idle" });
      keys.add(frameKey(first) + frameKey(second));
    }
    expect(keys.size).toBe(EXPRESSIONS.length);
  });

  it("changes the head for every non-neutral expression", () => {
    const neutral = renderSlimeFrame({ expression: "neutral", still: true });
    for (const expression of EXPRESSIONS) {
      if (expression === "neutral") continue;
      const varied = renderSlimeFrame({ expression, still: true });
      const changed = regionDifference(neutral, varied, 24, 30, 72, 76);
      expect(changed).toBeGreaterThan(12);
    }
  });

  it("moves the pupils when the pointer gaze changes", () => {
    const left = renderSlimeFrame({ expression: "neutral", time: 0.3, gazeX: -1, gazeY: 0 });
    const right = renderSlimeFrame({ expression: "neutral", time: 0.3, gazeX: 1, gazeY: 0 });
    const up = renderSlimeFrame({ expression: "neutral", time: 0.3, gazeX: 0, gazeY: -1 });
    expect(regionDifference(left, right, 28, 38, 68, 54)).toBeGreaterThan(4);
    expect(regionDifference(left, up, 28, 38, 68, 54)).toBeGreaterThan(4);
  });

  it("animates the talking mouth", () => {
    const first = renderSlimeFrame({ expression: "talking", time: 0.02 });
    const second = renderSlimeFrame({ expression: "talking", time: 0.16 });
    expect(regionDifference(first, second, 30, 56, 66, 72)).toBeGreaterThan(4);
  });

  it("droops into a melted puddle with X eyes", () => {
    const upright = renderSlimeFrame({ expression: "neutral", time: 0.3 });
    const melted = renderSlimeFrame({ expression: "melted", time: 0.3 });
    expect(rowsCoverage(melted, 86, 94)).toBeGreaterThan(rowsCoverage(upright, 86, 94) + 10);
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