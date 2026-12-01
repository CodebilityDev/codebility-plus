import type { SlimeState } from "./palette";

export interface SlimePose {
  lift: number;
  squash: number;
}

export interface SlimeMotion {
  period: number;
  height: number;
  air: number;
  restLift: number;
}

export interface Gaze {
  x: number;
  y: number;
}

export const SLIME_MOTION: Record<SlimeState, SlimeMotion> = {
  idle: { period: 2.6, height: 2.2, air: 0.62, restLift: 0 },
  hover: { period: 1.05, height: 4.4, air: 0.8, restLift: 0 },
  open: { period: 1.9, height: 2.6, air: 0.52, restLift: 0.8 },
  welcome: { period: 0.82, height: 5.2, air: 0.82, restLift: 0 },
};

export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

export function poseAt(time: number, state: SlimeState): SlimePose {
  const motion = SLIME_MOTION[state];
  const cycle = motion.period > 0 ? ((time % motion.period) + motion.period) % motion.period / motion.period : 0;
  if (cycle < motion.air) {
    const progress = cycle / motion.air;
    const lift = motion.restLift + motion.height * Math.sin(Math.PI * progress);
    const stretch = 0.6 + motion.height * 0.08;
    return { lift, squash: -0.16 * Math.cos(Math.PI * progress) * stretch };
  }
  const rest = (cycle - motion.air) / (1 - motion.air);
  return {
    lift: motion.restLift,
    squash: 0.2 * (1 - rest) + 0.035 * Math.sin(time * 7.3),
  };
}

export function blinkAt(time: number, seed = 0): number {
  const interval = 3.2 + (seed % 5) * 0.31;
  const offset = 1.4 + (seed % 7) * 0.27;
  const local = ((time + offset) % interval + interval) % interval;
  const duration = 0.17;
  if (local >= duration) return 0;
  return Math.sin((local / duration) * Math.PI);
}

function hash32(value: number): number {
  let x = Math.imul(value ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

export function rand01(seed: number): number {
  return hash32(seed) / 4294967296;
}

export function glitchAt(time: number, seed = 0): number {
  const slotLength = 5.6;
  const slot = Math.floor(time / slotLength);
  const slotSeed = slot * 7919 + seed * 104729;
  if (rand01(slotSeed) > 0.45) return 0;
  const start = slot * slotLength + rand01(slotSeed + 1) * (slotLength - 0.6);
  const duration = 0.09 + rand01(slotSeed + 2) * 0.11;
  const local = time - start;
  if (local < 0 || local > duration) return 0;
  return Math.sin((local / duration) * Math.PI) * (0.65 + rand01(slotSeed + 3) * 0.35);
}

export function pointerGaze(pointer: Gaze | null, time: number): Gaze {
  if (pointer) {
    return { x: clamp(pointer.x, -1, 1), y: clamp(pointer.y, -1, 1) };
  }
  return {
    x: Math.sin(time * 0.53) * 0.55,
    y: Math.sin(time * 0.81 + 1.3) * 0.3,
  };
}

export function smoothGaze(current: Gaze, target: Gaze, delta: number): Gaze {
  const factor = clamp01(delta * 9);
  return {
    x: current.x + (target.x - current.x) * factor,
    y: current.y + (target.y - current.y) * factor,
  };
}

export function glitchBurst(elapsed: number, start: number, duration = 0.24): number {
  if (start < 0) return 0;
  const local = elapsed - start;
  if (local < 0 || local > duration) return 0;
  return Math.sin((local / duration) * Math.PI);
}
