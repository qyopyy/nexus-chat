export type RaceRules = { night: boolean; wide: boolean; floaty: boolean; gust: boolean; sway: boolean; target: number };

export function raceRules(input: Record<string, unknown>): RaceRules {
  const target = Number(input.target);
  return {
    night: !!input.night,
    wide: !!input.wide,
    floaty: !!input.floaty,
    gust: !!input.gust,
    sway: !!input.sway,
    target: Number.isFinite(target) ? Math.min(30, Math.max(0, Math.floor(target))) : 0,
  };
}

export function racePhysics(rules: RaceRules) {
  return {
    gravity: rules.floaty ? 560 : 980,
    flap: rules.floaty ? -260 : -340,
    opening: rules.wide ? 156 : 120,
    speed: rules.wide ? 140 : 170,
  };
}

/** Gusts alternate heavier and lighter air every three pipes. The pattern comes from the score, so every racer feels the same air. */
export function gustGravity(rules: RaceRules, score: number): number {
  const base = racePhysics(rules).gravity;
  if (!rules.gust) return base;
  return base + (Math.floor(Math.max(0, score) / 3) % 2 === 0 ? 160 : -140);
}

/** Swaying pipes move from the pipe's x and the shared seed, so every racer sees the same gap. */
export function pipeShift(rules: RaceRules, pipeX: number, seed: number): number {
  if (!rules.sway) return 0;
  return Math.sin((pipeX + (seed % 1000)) / 90) * 26;
}

export function passScore(birdY: number, gapTop: number, opening: number): number {
  const mid = gapTop + opening / 2;
  return Math.abs(birdY - mid) < 22 ? 2 : 1;
}

export function raceLabel(rules: RaceRules): string {
  return [rules.night && "Night", rules.wide && "Wide gaps", rules.floaty && "Float", rules.gust && "Gusts", rules.sway && "Sway", rules.target ? `To ${rules.target}` : "Until you crash"]
    .filter((part): part is string => Boolean(part))
    .join(" · ");
}
