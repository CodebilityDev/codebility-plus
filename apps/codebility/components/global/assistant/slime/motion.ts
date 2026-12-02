import type { SlimeExpression } from "./palette";

export type SlimePhase =
  | "rest"
  | "anticipate"
  | "launch"
  | "rise"
  | "apex"
  | "fall"
  | "impact"
  | "settle";

export interface PhaseSpan {
  phase: SlimePhase;
  start: number;
  end: number;
}

export interface SlimePose {
  phase: SlimePhase;
  progress: number;
  lift: number;
  stretch: number;
  widthScale: number;
  heightScale: number;
  lean: number;
  ground: number;
  splat: number;
  squash: number;
  breathe: number;
  sway: number;
}

export interface Gaze {
  x: number;
  y: number;
}

export interface SlimeMotion {
  period: number;
  height: number;
  rest: number;
  lean: number;
  breath: number;
}

export interface SlimeTiming {
  takeoff: number;
  landing: number;
  flight: number;
}

export const SLIME_MAX_FPS = 30;

export const SLIME_FRAME_INTERVAL_MS = 1000 / SLIME_MAX_FPS;

export const SLIME_MOTION: Record<SlimeExpression, SlimeMotion> = {
  neutral: { period: 3.4, height: 12, rest: 0.66, lean: 0, breath: 0.02 },
  curious: { period: 2.9, height: 12.6, rest: 0.62, lean: 0.15, breath: 0.024 },
  happy: { period: 2.3, height: 13.4, rest: 0.58, lean: 0.08, breath: 0.03 },
  talking: { period: 3, height: 10.6, rest: 0.7, lean: 0.05, breath: 0.02 },
  thinking: { period: 3.8, height: 9, rest: 0.75, lean: -0.5, breath: 0.018 },
  confused: { period: 3.2, height: 11.4, rest: 0.66, lean: 0.45, breath: 0.02 },
  sleepy: { period: 4.8, height: 7, rest: 0.8, lean: 0.28, breath: 0.03 },
  excited: { period: 1.7, height: 15, rest: 0.54, lean: 0.05, breath: 0.032 },
  welcome: { period: 1.8, height: 13, rest: 0.56, lean: 0.04, breath: 0.028 },
  melted: { period: 0, height: 0, rest: 1, lean: 0, breath: 0 },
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

export const GROUND_WIDTH_SCALE = 1.24;

export const GROUND_HEIGHT_SCALE = 0.47;

export const TAKEOFF_SECONDS = 0.15;

export const LANDING_SECONDS = 0.15;

const STRETCH_TAKEOFF = 0.27;

const REST_SPAN: readonly PhaseSpan[] = [{ phase: "rest", start: 0, end: 1 }];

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

interface CyclePlan {
  spans: readonly PhaseSpan[];
  takeoff: number;
  landing: number;
  flightStart: number;
  arcStart: number;
  arcEnd: number;
  touchdown: number;
  fallStart: number;
  fallAir: number;
}

function buildPlan(expression: SlimeExpression): CyclePlan {
  const motion = SLIME_MOTION[expression];
  if (motion.period <= 0) {
    return {
      spans: REST_SPAN,
      takeoff: 0,
      landing: 0,
      flightStart: 1,
      arcStart: 1,
      arcEnd: 1,
      touchdown: 1,
      fallStart: 1,
      fallAir: 0,
    };
  }
  const period = motion.period;
  const jump = (1 - motion.rest) * period;
  const anticipate = jump * 0.16;
  const impact = jump * 0.08;
  const settle = jump * 0.24;
  const flight = jump - anticipate - impact - settle;
  const takeoff = Math.min(TAKEOFF_SECONDS, flight * 0.32);
  const afterTakeoff = flight - takeoff;
  const fall = afterTakeoff * 0.55;
  const landing = Math.min(LANDING_SECONDS, fall * 0.85);
  const arc = afterTakeoff - landing;
  const rise = arc * 0.28;
  const apex = arc * 0.44;
  const fallAir = arc * 0.28;
  const fallTotal = fallAir + landing;
  const spans: PhaseSpan[] = [];
  let cursor = 0;
  const push = (phase: SlimePhase, duration: number): void => {
    const start = cursor / period;
    cursor += duration;
    spans.push({ phase, start, end: cursor / period });
  };
  push("rest", motion.rest * period);
  push("anticipate", anticipate);
  push("launch", takeoff);
  push("rise", rise);
  push("apex", apex);
  push("fall", fallTotal);
  push("impact", impact);
  push("settle", settle);
  const last = spans[spans.length - 1];
  if (last) spans[spans.length - 1] = { phase: last.phase, start: last.start, end: 1 };
  const flightStart = (motion.rest * period + anticipate) / period;
  const arcStart = (motion.rest * period + anticipate + takeoff) / period;
  const touchdown = (motion.rest * period + anticipate + flight) / period;
  const arcEnd = touchdown - landing / period;
  return {
    spans,
    takeoff: takeoff / period,
    landing: landing / period,
    flightStart,
    arcStart,
    arcEnd,
    touchdown,
    fallStart: (motion.rest * period + anticipate + flight - fallTotal) / period,
    fallAir: fallAir / period,
  };
}

const PLANS: Record<SlimeExpression, CyclePlan> = {
  neutral: buildPlan("neutral"),
  curious: buildPlan("curious"),
  happy: buildPlan("happy"),
  talking: buildPlan("talking"),
  thinking: buildPlan("thinking"),
  confused: buildPlan("confused"),
  sleepy: buildPlan("sleepy"),
  excited: buildPlan("excited"),
  welcome: buildPlan("welcome"),
  melted: buildPlan("melted"),
};

export function cyclePhases(expression: SlimeExpression = "neutral"): readonly PhaseSpan[] {
  return PLANS[expression].spans;
}

export function transitionDurations(expression: SlimeExpression = "neutral"): SlimeTiming {
  const plan = PLANS[expression];
  const period = SLIME_MOTION[expression].period;
  if (period <= 0) return { takeoff: 0, landing: 0, flight: 0 };
  return {
    takeoff: plan.takeoff * period,
    landing: plan.landing * period,
    flight: (plan.touchdown - plan.flightStart) * period,
  };
}

function easeOutCubic(value: number): number {
  const inverse = 1 - value;
  return 1 - inverse * inverse * inverse;
}

function easeInOutCubic(value: number): number {
  if (value < 0.5) return 4 * value * value * value;
  const inverse = -2 * value + 2;
  return 1 - (inverse * inverse * inverse) / 2;
}

export function smootherstep(value: number): number {
  const local = clamp01(value);
  return local * local * local * (local * (local * 6 - 15) + 10);
}

export function morphEase(value: number): number {
  const local = clamp01(value);
  const ramp = 0.24;
  const scale = 1 - ramp;
  if (local <= 0 || local >= 1) return local;
  if (local < ramp) {
    const s = local / ramp;
    return (ramp * (s * s * s - (s * s * s * s) / 2)) / scale;
  }
  if (local > 1 - ramp) {
    const s = (1 - local) / ramp;
    return 1 - (ramp * (s * s * s - (s * s * s * s) / 2)) / scale;
  }
  return (ramp / 2 + (local - ramp)) / scale;
}

function meltedPose(time: number): SlimePose {
  return {
    phase: "rest",
    progress: 0,
    lift: 0,
    stretch: 0,
    widthScale: 1,
    heightScale: 1,
    lean: 0,
    ground: 1,
    splat: 0,
    squash: 0,
    breathe: 0.5 + 0.5 * Math.sin(time * 1.6),
    sway: 0,
  };
}

export function staticPose(expression: SlimeExpression = "neutral"): SlimePose {
  if (expression === "melted") return meltedPose(0);
  const pose = STATIC_POSE[expression];
  return {
    phase: "rest",
    progress: 0,
    lift: 0,
    stretch: 0,
    widthScale: GROUND_WIDTH_SCALE * (1 + pose.squash * 0.1),
    heightScale: GROUND_HEIGHT_SCALE * (1 - pose.squash * 0.1),
    lean: pose.lean,
    ground: 1,
    splat: 0,
    squash: 0,
    breathe: 0,
    sway: 0,
  };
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
  if (expression === "melted") return meltedPose(time);
  const motion = SLIME_MOTION[expression];
  const period = motion.period > 0 ? motion.period : 1;
  const plan = PLANS[expression];
  const cycle = (((time % period) + period) % period) / period;
  let span: PhaseSpan = { phase: "rest", start: 0, end: 1 };
  for (const candidate of plan.spans) {
    if (cycle < candidate.end) {
      span = candidate;
      break;
    }
  }
  const progress =
    span.end > span.start ? clamp01((cycle - span.start) / (span.end - span.start)) : 0;
  const breathe = Math.sin(time * 2.15 + 0.4) * motion.breath;
  const lean = motion.lean * (1 + 0.28 * Math.sin(time * 1.3 + 0.6));
  let ground = 1;
  if (plan.takeoff > 0) {
    if (cycle < plan.flightStart || cycle >= plan.touchdown) {
      ground = 1;
    } else if (cycle >= plan.arcEnd) {
      ground = morphEase((cycle - plan.arcEnd) / plan.landing);
    } else if (cycle >= plan.arcStart) {
      ground = 0;
    } else {
      ground = 1 - morphEase((cycle - plan.flightStart) / plan.takeoff);
    }
  }
  const arcSpan = plan.arcEnd - plan.arcStart;
  const arc = arcSpan > 0 ? clamp01((cycle - plan.arcStart) / arcSpan) : 0;
  const lift = motion.height * 4 * arc * (1 - arc);
  let stretch = 0;
  let splat = 0;
  let squash = 0;
  switch (span.phase) {
    case "anticipate":
      squash = 0.11 * easeInOutCubic(progress);
      break;
    case "launch":
      squash = 0.11 * (1 - smootherstep(progress));
      stretch = STRETCH_TAKEOFF * smootherstep(progress);
      break;
    case "rise":
      stretch = STRETCH_TAKEOFF + (0.02 - STRETCH_TAKEOFF) * smootherstep(progress);
      break;
    case "apex":
      stretch = 0.02;
      break;
    case "fall":
      if (cycle < plan.arcEnd) {
        const air = plan.fallAir > 0 ? clamp01((cycle - plan.fallStart) / plan.fallAir) : 1;
        stretch = 0.02 + 0.26 * Math.sin(Math.PI * air);
      } else {
        stretch = 0.02 * (1 - smootherstep((cycle - plan.arcEnd) / plan.landing));
      }
      break;
    case "impact":
      splat =
        progress < 0.4
          ? easeOutCubic(progress / 0.4)
          : (1 - (progress - 0.4) / 0.6) ** 1.4;
      break;
    case "settle":
      splat = 0.38 * Math.sin(progress * Math.PI * 3) * (1 - progress) ** 1.6;
      squash = 0.035 * Math.sin(progress * Math.PI * 2.6) * (1 - progress) ** 2;
      break;
    default:
      break;
  }
  const groundedBreath = span.phase === "rest" || span.phase === "settle" ? 1 : 0.35;
  const sway =
    ground > 0
      ? (0.016 * Math.sin(time * 0.82 + 0.45) + 0.008 * Math.sin(time * 0.37 + 2.1)) * ground
      : 0;
  const widthBase = GROUND_WIDTH_SCALE + (1 - GROUND_WIDTH_SCALE) * (1 - ground);
  const heightBase = GROUND_HEIGHT_SCALE + (1 - GROUND_HEIGHT_SCALE) * (1 - ground);
  return {
    phase: span.phase,
    progress,
    lift,
    stretch,
    widthScale:
      widthBase *
      (1 - stretch * 0.42) *
      (1 + splat * 0.16) *
      (1 + squash * 0.45) *
      (1 + breathe * groundedBreath * 0.5) *
      (1 + sway),
    heightScale:
      heightBase *
      (1 + stretch) *
      (1 - splat * 0.1) *
      (1 - squash) *
      (1 - breathe * groundedBreath * 0.8),
    lean,
    ground,
    splat,
    squash,
    breathe: span.phase === "rest" || span.phase === "settle" ? breathe : breathe * groundedBreath,
    sway,
  };
}

export function blinkAt(time: number, seed = 0): number {
  const interval = 3.2 + (seed % 5) * 0.31;
  const offset = 1.4 + (seed % 7) * 0.27;
  const local = (((time + offset) % interval) + interval) % interval;
  const duration = 0.5;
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
  const phase = (((time * 1.15 + index * 0.37) % 1) + 1) % 1;
  return 2 + phase * 4;
}

export interface PeekSpring {
  value: number;
  velocity: number;
}

export const PEEK_SPRING_STIFFNESS = 170;

export const PEEK_SPRING_DAMPING = 17;

export function createPeekSpring(value = 0): PeekSpring {
  return { value: clamp01(value), velocity: 0 };
}

export function stepPeekSpring(state: PeekSpring, target: number, delta: number): PeekSpring {
  const goal = clamp01(target);
  const step = clamp(delta, 0, 0.05);
  const pull =
    (goal - state.value) * PEEK_SPRING_STIFFNESS - state.velocity * PEEK_SPRING_DAMPING;
  const velocity = clamp(state.velocity + pull * step, -9, 9);
  const value = state.value + velocity * step;
  if (Math.abs(goal - value) < 0.002 && Math.abs(velocity) < 0.02) {
    return { value: goal, velocity: 0 };
  }
  return { value, velocity };
}
