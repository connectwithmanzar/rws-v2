export interface Spring {
  x: number;
  v: number;
  t: number;
  k: number;
  c: number;
  m: number;
}

export interface SpringPreset {
  k: number;
  c: number;
  m: number;
}

export const SPRING_PRESETS = {
  look: { k: 420, c: 38, m: 1 },
  limb: { k: 170, c: 20, m: 1 },
  hop: { k: 260, c: 13, m: 1 },
  lean: { k: 140, c: 18, m: 1 },
} as const satisfies Record<string, SpringPreset>;

export type SpringPresetName = keyof typeof SPRING_PRESETS;

export function createSpring(x: number, preset: SpringPreset): Spring {
  return { x, v: 0, t: x, k: preset.k, c: preset.c, m: preset.m };
}

/** Semi-implicit Euler. Returns true when the spring has settled. */
export function stepSpring(spring: Spring, dt: number): boolean {
  const step = Math.min(dt, 1 / 30);
  const mass = spring.m === 0 ? 1 : spring.m;
  spring.v += ((-spring.k * (spring.x - spring.t) - spring.c * spring.v) / mass) * step;
  spring.x += spring.v * step;
  return Math.abs(spring.x - spring.t) < 0.05 && Math.abs(spring.v) < 0.05;
}

export function settleSpring(spring: Spring, seconds = 4, dt = 1 / 60): Spring {
  const frames = Math.ceil(seconds / dt);
  for (let i = 0; i < frames; i += 1) {
    if (stepSpring(spring, dt)) break;
  }
  return spring;
}
