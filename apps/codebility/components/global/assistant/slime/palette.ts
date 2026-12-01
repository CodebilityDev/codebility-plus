export type Rgb = readonly [number, number, number];

export type SlimeState = "idle" | "hover" | "open" | "welcome";

export const SLIME_SIZE = 64;

export interface SlimePalette {
  background: Rgb;
  screen: Rgb;
  grid: Rgb;
  hud: Rgb;
  hudAccent: Rgb;
  outline: Rgb;
  shadow: Rgb;
  ramp: readonly Rgb[];
  rim: readonly Rgb[];
  eye: Rgb;
  pupil: Rgb;
  mouth: Rgb;
  tongue: Rgb;
  spark: Rgb;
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
  background: [4, 5, 10],
  screen: [6, 12, 24],
  grid: [14, 34, 52],
  hud: [34, 210, 234],
  hudAccent: [240, 52, 208],
  outline: [24, 10, 54],
  shadow: [8, 5, 20],
  ramp: CYAN_RAMP,
  rim: MAGENTA_RIM,
  eye: [240, 252, 255],
  pupil: [5, 9, 18],
  mouth: [8, 10, 22],
  tongue: [255, 92, 218],
  spark: [255, 255, 255],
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

export function getPalette(state: SlimeState, time = 0): SlimePalette {
  if (state === "welcome") {
    const wave = 0.5 + 0.5 * Math.sin(time * 2.6);
    return {
      ...BASE,
      screen: [14, 5, 26],
      hud: [255, 86, 222],
      hudAccent: [120, 244, 255],
      outline: [58, 10, 52],
      ramp: blendRamp(CYAN_RAMP, MAGENTA_RAMP, 0.35 + wave * 0.5),
      rim: CYAN_RIM,
      tongue: [255, 236, 252],
    };
  }

  if (state === "open") {
    return {
      ...BASE,
      screen: [9, 12, 32],
      outline: [44, 18, 92],
      ramp: blendRamp(CYAN_RAMP, VIOLET_RAMP, 0.42),
    };
  }

  if (state === "hover") {
    return {
      ...BASE,
      screen: [8, 18, 34],
      hud: [64, 240, 252],
      outline: [40, 14, 82],
    };
  }

  return BASE;
}
