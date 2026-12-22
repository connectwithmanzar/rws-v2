export const STORY_KEYFRAMES: ReadonlyArray<readonly [number, number]> = [
  [0, 7],
  [0.12, 7.5],
  [0.37, 8],
  [0.62, 12.5],
  [0.87, 15],
  [1, 19],
];

export function clamp01(value: number): number {
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

export function hourAt(progress: number): number {
  const p = clamp01(progress);
  for (let i = 1; i < STORY_KEYFRAMES.length; i += 1) {
    const current = STORY_KEYFRAMES[i];
    const previous = STORY_KEYFRAMES[i - 1];
    if (!current || !previous) continue;
    if (p <= current[0]) {
      const span = current[0] - previous[0];
      const local = span === 0 ? 0 : (p - previous[0]) / span;
      return previous[1] + (current[1] - previous[1]) * local;
    }
  }
  return 19;
}

export function formatStoryClock(hour: number): string {
  const hours = Math.floor(hour);
  const minutes = Math.floor((hour - hours) * 4) * 15;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function storyChapterIndex(progress: number): number {
  const p = clamp01(progress);
  if (p < 0.25) return 0;
  if (p < 0.5) return 1;
  if (p < 0.75) return 2;
  return 3;
}
