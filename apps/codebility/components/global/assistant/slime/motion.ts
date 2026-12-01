import type { SlimeExpression } from "./palette";

export interface SlimePose {
  lift: number;
  squash: number;
  lean: number;
}

export interface Gaze {
  x: number;
  y: number;
}

export interface SlimeMotion {
  period: number;
  height: number;
  air: number;
  restLift: number;
  lean: number;
}

export const SLIME_MOTION: Record<SlimeExpression, SlimeMotion> = {
  neutral: { period: 2.6, height: 2.4, air: 0.62, restLift: 0, lean: 0 },
  curious: { period: 2.1, height: 3, air: 0.66, restLift: 0.3, lean: 0.15 },
  happy: { period: 1.35, height: 4.6, air: 0.72, restLift: 0.2, lean: 0.08 },
  talking: { period: 2.2, height: 2.2, air: 0.58, restLift: 0.2, lean: 0.05 },
  thinking: { period: 3.4, height: 1.4, air: 0.5, restLift: 0.1, lean: -0.55 },
  confused: { period: 3, height: 2, air: 0.58, restLift: 0.2, lean: 0.55 },
  sleepy: { period: 4.6, height: 1, air: 0.45, restLift: -0.7, lean: 0.3 },
  excited: { period: 0.95, height: 6, air: 0.8, restLift: 0.3, lean: 0.05 },
  welcome: { period: 0.9, height: 5.4, air: 0.82, restLift: 0.2, lean: 0.04 },
  melted: { period: 0, height: 0, air: 0, restLift: 0, lean: 0 },
};

export const STATIC_POSE: Record<SlimeExpression, { squash: number; lean: number }> = {
  neutral: { squash: 0.06, lean: 0 },
  curious: { squash: 0.02, lean: 0.15 },
  happy: { squash: -0.04, lean: 0.05 },
  talking: { squash: 0.02, lean: 0.04 },
  thinking: { squash: 0.08, lean: -0.5 },
  confused: { squash: 0.06, lean: 0.5 },
  sleepy: { squash: 0.2, lean: 0.28 },
  excited: { squash: -0.06, lean: 0.04 },
  welcome: { squash: -0.02, lean: 0.03 },
  melted: { squash: 0.12, lean: 0 },
};

const GAZE_BIAS: Record<SlimeExpression, Gaze> = {
  neutral: { x: 0, y: 0 },
  curious: { x: 0, y: 0 },
  happy: { x: 0, y: 0 },
  talking: { x: 0, y: 0 },
  thinking: { x: 0, y: -0.85 },
  confused: { x: 0.25, y: 0 },
  sleepy: { x: 0, y: 0.45 },
  excited: { x: 0, y: 0 },
  welcome: { x: 0, y: 0 },
  melted: { x: 0, y: 0 },
};

export function staticPose(expression: SlimeExpression): SlimePose {
  const pose = STATIC_POSE[expression];
  return { lift: 0, squash: pose.squash, lean: pose.lean };
}

export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

export function poseAt(time: number, expression: SlimeExpression = "neutral"): SlimePose {
  if (expression === "melted") {
    return { lift: 0, squash: 0.12 + 0.03 * Math.sin(time * 1.6), lean: 0 };
  }
  const motion = SLIME_MOTION[expression];
  const cycle =
    motion.period > 0
      ? ((((time % motion.period) + motion.period) % motion.period) / motion.period)
      : 0;
  const lean = motion.lean * (1 + 0.28 * Math.sin(time * 1.3 + 0.6));
  if (cycle < motion.air) {
    const progress = motion.air > 0 ? cycle / motion.air : 0;
    const lift = motion.restLift + motion.height * Math.sin(Math.PI * progress);
    const stretch = 0.6 + motion.height * 0.08;
    return { lift, squash: -0.16 * Math.cos(Math.PI * progress) * stretch, lean };
  }
  const rest = motion.air < 1 ? (cycle - motion.air) / (1 - motion.air) : 0;
  return {
    lift: motion.restLift,
    squash: 0.2 * (1 - rest) + 0.035 * Math.sin(time * 7.3),
    lean,
  };
}

export function blinkAt(time: number, seed = 0): number {
  const interval = 3.2 + (seed % 5) * 0.31;
  const offset = 1.4 + (seed % 7) * 0.27;
  const local = ((((time + offset) % interval) + interval) % interval);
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

export function applyGazeBias(expression: SlimeExpression, gaze: Gaze): Gaze {
  const bias = GAZE_BIAS[expression];
  return {
    x: clamp(gaze.x * 0.7 + bias.x, -1, 1),
    y: clamp(gaze.y * 0.7 + bias.y, -1, 1),
  };
}

export function glitchBurst(elapsed: number, start: number, duration = 0.24): number {
  if (start < 0) return 0;
  const local = elapsed - start;
  if (local < 0 || local > duration) return 0;
  return Math.sin((local / duration) * Math.PI);
}

export function meltPulse(time: number): number {
  return 0.5 + 0.5 * Math.sin(time * 1.6);
}

export function dripLength(time: number, index: number): number {
  const phase = ((((time * 1.15 + index * 0.37) % 1) + 1) % 1);
  return 2 + phase * 4;
}