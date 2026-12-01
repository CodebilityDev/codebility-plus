export type Rgb = readonly [number, number, number];

export type SlimeState = "idle" | "hover" | "open" | "welcome";

export type SlimeExpression =
  | "neutral"
  | "curious"
  | "happy"
  | "talking"
  | "thinking"
  | "confused"
  | "sleepy"
  | "excited"
  | "welcome"
  | "melted";

export const SLIME_SIZE = 96;

export const DEFAULT_SLIME_SIZE = 96;

export const SLIME_STATES: readonly SlimeState[] = ["idle", "hover", "open", "welcome"];

export const SLIME_EXPRESSIONS: readonly SlimeExpression[] = [
  "neutral",
  "curious",
  "happy",
  "talking",
  "thinking",
  "confused",
  "sleepy",
  "excited",
  "welcome",
  "melted",
];

export const STATE_EXPRESSION: Record<SlimeState, SlimeExpression> = {
  idle: "neutral",
  hover: "happy",
  open: "curious",
  welcome: "welcome",
};

export function resolveExpression(
  state: SlimeState = "idle",
  expression?: SlimeExpression,
  disconnected = false,
): SlimeExpression {
  if (disconnected) return "melted";
  return expression ?? STATE_EXPRESSION[state];
}

export interface SlimePalette {
  outline: Rgb;
  ramp: readonly Rgb[];
  rim: readonly Rgb[];
  eye: Rgb;
  pupil: Rgb;
  mouth: Rgb;
  tongue: Rgb;
  spark: Rgb;
  accent: Rgb;
}

const CYAN_RAMP: readonly Rgb[] = [
  [8, 10, 32],
  [8, 54, 84],
  [14, 146, 186],
  [34, 226, 255],
  [150, 250, 255],
  [246, 252, 255],
];

const MAGENTA_RAMP: readonly Rgb[] = [
  [22, 8, 30],
  [90, 10, 84],
  [178, 20, 152],
  [255, 44, 212],
  [255, 144, 236],
  [255, 236, 252],
];

const VIOLET_RAMP: readonly Rgb[] = [
  [14, 8, 30],
  [42, 18, 92],
  [96, 44, 190],
  [150, 94, 255],
  [208, 170, 255],
  [246, 240, 255],
];

const CYAN_RIM: readonly Rgb[] = [
  [6, 26, 40],
  [10, 92, 126],
  [24, 198, 232],
  [136, 248, 255],
];

const MAGENTA_RIM: readonly Rgb[] = [
  [30, 6, 32],
  [110, 10, 96],
  [236, 30, 198],
  [255, 150, 240],
];

const BASE: SlimePalette = {
  outline: [24, 10, 54],
  ramp: CYAN_RAMP,
  rim: MAGENTA_RIM,
  eye: [244, 252, 255],
  pupil: [5, 9, 18],
  mouth: [8, 10, 22],
  tongue: [255, 92, 218],
  spark: [255, 255, 255],
  accent: [255, 44, 212],
};

export function mixRgb(a: Rgb, b: Rgb, amount: number): Rgb {
  const t = amount < 0 ? 0 : amount > 1 ? 1 : amount;
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

export function blendRamp(a: readonly Rgb[], b: readonly Rgb[], amount: number): readonly Rgb[] {
  return a.map((color, index) => mixRgb(color, b[index] ?? color, amount));
}

function channel(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function scaleRgb(color: Rgb, factor: number): Rgb {
  return [channel(color[0] * factor), channel(color[1] * factor), channel(color[2] * factor)];
}

function applyExpression(palette: SlimePalette, expression: SlimeExpression, time: number): SlimePalette {
  switch (expression) {
    case "curious":
      return { ...palette, ramp: blendRamp(palette.ramp, MAGENTA_RAMP, 0.1) };
    case "happy":
      return { ...palette, ramp: blendRamp(palette.ramp, MAGENTA_RAMP, 0.18), accent: [255, 96, 226] };
    case "thinking":
      return { ...palette, ramp: blendRamp(palette.ramp, VIOLET_RAMP, 0.3), outline: [40, 16, 86] };
    case "confused":
      return { ...palette, ramp: blendRamp(palette.ramp, MAGENTA_RAMP, 0.22), outline: [52, 14, 70] };
    case "sleepy":
      return {
        ...palette,
        ramp: blendRamp(palette.ramp, VIOLET_RAMP, 0.42).map((color) => scaleRgb(color, 0.84)),
        eye: [214, 226, 250],
      };
    case "excited":
      return { ...palette, ramp: blendRamp(palette.ramp, MAGENTA_RAMP, 0.26), accent: [255, 128, 236] };
    case "welcome": {
      const wave = 0.5 + 0.5 * Math.sin(time * 2.6);
      return {
        ...palette,
        ramp: blendRamp(palette.ramp, MAGENTA_RAMP, 0.28 + wave * 0.36),
        rim: CYAN_RIM,
        tongue: [255, 236, 252],
        accent: [120, 244, 255],
      };
    }
    case "melted": {
      const flicker = 0.5 + 0.5 * Math.sin(time * 1.3);
      return {
        ...palette,
        ramp: blendRamp(VIOLET_RAMP, CYAN_RAMP, 0.32 + flicker * 0.12),
        rim: MAGENTA_RIM,
        outline: [46, 12, 66],
        eye: [210, 160, 255],
        accent: [255, 44, 212],
        tongue: [140, 48, 160],
      };
    }
    default:
      return palette;
  }
}

export function getPalette(
  state: SlimeState = "idle",
  time = 0,
  expression: SlimeExpression = STATE_EXPRESSION[state],
): SlimePalette {
  let palette = BASE;
  if (state === "hover") {
    palette = {
      ...palette,
      ramp: blendRamp(palette.ramp, MAGENTA_RAMP, 0.08),
      outline: [40, 14, 82],
      accent: [255, 80, 224],
    };
  } else if (state === "open") {
    palette = {
      ...palette,
      ramp: blendRamp(palette.ramp, VIOLET_RAMP, 0.42),
      outline: [44, 18, 92],
    };
  }
  return applyExpression(palette, expression, time);
}