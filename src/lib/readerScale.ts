/** Reading-mode text sizes. The nearest step is kept so a bad stored value cannot blow the type up. */

export const READER_SCALES = [0.9, 1, 1.15, 1.3, 1.5] as const;

export function clampReaderScale(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return READER_SCALES.reduce((best, step) => (Math.abs(step - value) < Math.abs(best - value) ? step : best));
}

export function stepReaderScale(current: number, dir: -1 | 1): number {
  const steps = READER_SCALES as readonly number[];
  const index = steps.indexOf(clampReaderScale(current));
  return steps[Math.max(0, Math.min(steps.length - 1, index + dir))] ?? 1;
}
