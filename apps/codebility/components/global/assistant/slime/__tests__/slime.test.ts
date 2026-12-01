import { describe, expect, it } from "vitest";

import {
  blinkAt,
  clamp,
  clamp01,
  glitchAt,
  glitchBurst,
  pointerGaze,
  poseAt,
  SLIME_MOTION,
  smoothGaze,
} from "../motion";
import { blendRamp, getPalette, mixRgb, SLIME_SIZE } from "../palette";
import type { SlimeState } from "../palette";
import { bayer, renderSlimeFrame } from "../render";

const STATES: readonly SlimeState[] = ["idle", "hover", "open", "welcome"];

function pixelLuma(frame: Uint8ClampedArray, x: number, y: number): number {
  const index = (y * SLIME_SIZE + x) * 4;
  return (frame[index] ?? 0) * 0.2126 + (frame[index + 1] ?? 0) * 0.7152 + (frame[index + 2] ?? 0) * 0.0722;
}

describe("slime palette", () => {
  it("keeps every ramp entry a valid color", () => {
    for (const state of STATES) {
      const palette = getPalette(state);
      expect(palette.ramp).toHaveLength(6);
      expect(palette.rim).toHaveLength(4);
      for (const color of [...palette.ramp, ...palette.rim]) {
        expect(color).toHaveLength(3);
        for (const channel of color) {
          expect(channel).toBeGreaterThanOrEqual(0);
          expect(channel).toBeLessThanOrEqual(255);
        }
      }
    }
  });

  it("cycles the welcome ramp while idle stays fixed", () => {
    expect(getPalette("welcome", 0.2).ramp).not.toEqual(getPalette("welcome", 1.1).ramp);
    expect(getPalette("idle", 0.2).ramp).toEqual(getPalette("idle", 3).ramp);
    expect(blendRamp(getPalette("idle").ramp, getPalette("welcome").ramp, 0.5)).toHaveLength(6);
  });

  it("mixes colors and clamps the amount", () => {
    expect(mixRgb([0, 0, 0], [100, 50, 20], 2)).toEqual([100, 50, 20]);
    expect(mixRgb([0, 0, 0], [100, 50, 20], 0.5)).toEqual([50, 25, 10]);
  });
});

describe("slime motion", () => {
  it("keeps the hop above ground and inside its height budget", () => {
    for (const state of STATES) {
      const motion = SLIME_MOTION[state];
      for (let step = 0; step <= 48; step += 1) {
        const pose = poseAt((step / 48) * motion.period, state);
        expect(pose.lift).toBeGreaterThanOrEqual(motion.restLift - 1e-9);
        expect(pose.lift).toBeLessThanOrEqual(motion.restLift + motion.height + 1e-9);
        expect(pose.squash).toBeGreaterThanOrEqual(-0.25);
        expect(pose.squash).toBeLessThanOrEqual(0.25);
      }
    }
  });

  it("bounces higher on hover and welcome than at idle", () => {
    const meanLift = (state: SlimeState): number => {
      const motion = SLIME_MOTION[state];
      let total = 0;
      for (let step = 0; step < 60; step += 1) total += poseAt((step / 60) * motion.period, state).lift;
      return total / 60;
    };
    expect(meanLift("hover")).toBeGreaterThan(meanLift("idle"));
    expect(meanLift("welcome")).toBeGreaterThan(meanLift("idle"));
    expect(meanLift("open")).toBeGreaterThanOrEqual(meanLift("idle") - 1e-9);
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
  it("renders an opaque 64x64 framebuffer", () => {
    const frame = renderSlimeFrame();
    expect(frame).toHaveLength(SLIME_SIZE * SLIME_SIZE * 4);
    for (let index = 3; index < frame.length; index += 4) {
      expect(frame[index]).toBe(255);
    }
  });

  it("is deterministic and animated", () => {
    const first = Buffer.from(renderSlimeFrame({ time: 0.5 }));
    const second = Buffer.from(renderSlimeFrame({ time: 0.5 }));
    expect(first.equals(second)).toBe(true);
    expect(first.equals(Buffer.from(renderSlimeFrame({ time: 1.4 })))).toBe(false);
  });

  it("freezes to one frame when reduced motion is requested", () => {
    const still = Buffer.from(renderSlimeFrame({ still: true }));
    const later = Buffer.from(renderSlimeFrame({ still: true, time: 9, gazeX: 1, gazeY: -1, glitch: 1 }));
    expect(still.equals(later)).toBe(true);
  });

  it("keeps the screen dark and draws a bright cyan slime", () => {
    const frame = renderSlimeFrame({ time: 0.6 });
    expect(pixelLuma(frame, 0, 0)).toBeLessThan(30);
    let bright = 0;
    let cyan = 0;
    for (let y = 20; y < 58; y += 1) {
      for (let x = 14; x < 50; x += 1) {
        if (pixelLuma(frame, x, y) > 200) bright += 1;
        const index = (y * SLIME_SIZE + x) * 4;
        const red = frame[index] ?? 0;
        const green = frame[index + 1] ?? 0;
        const blue = frame[index + 2] ?? 0;
        if (green > 180 && blue > 180 && red < 140) cyan += 1;
      }
    }
    expect(bright).toBeGreaterThan(10);
    expect(cyan).toBeGreaterThan(100);
  });

  it("applies scanlines to the background", () => {
    const frame = renderSlimeFrame({ still: true });
    let even = 0;
    let odd = 0;
    let evenCount = 0;
    let oddCount = 0;
    for (let y = 8; y < 52; y += 1) {
      for (let x = 8; x < 13; x += 1) {
        const luma = pixelLuma(frame, x, y);
        if (y % 2 === 0) {
          even += luma;
          evenCount += 1;
        } else {
          odd += luma;
          oddCount += 1;
        }
      }
    }
    expect(even / evenCount).toBeGreaterThan(odd / oddCount);
  });

  it("changes the silhouette and palette per state", () => {
    const idle = Buffer.from(renderSlimeFrame({ state: "idle", time: 0.6 }));
    for (const state of STATES) {
      if (state === "idle") continue;
      expect(idle.equals(Buffer.from(renderSlimeFrame({ state, time: 0.6 })))).toBe(false);
    }
  });

  it("tears rows during a glitch", () => {
    let time = 0.9;
    while (glitchAt(time) > 0) time += 0.01;
    const calm = renderSlimeFrame({ time });
    const glitched = renderSlimeFrame({ time, glitch: 1 });
    expect(Buffer.from(calm).equals(Buffer.from(glitched))).toBe(false);
    let shiftedRows = 0;
    for (let y = 0; y < SLIME_SIZE; y += 1) {
      for (let x = 0; x < SLIME_SIZE; x += 1) {
        const index = (y * SLIME_SIZE + x) * 4;
        if ((calm[index] ?? 0) !== (glitched[index] ?? 0)) {
          shiftedRows += 1;
          break;
        }
      }
    }
    expect(shiftedRows).toBeGreaterThan(0);
  });
});
