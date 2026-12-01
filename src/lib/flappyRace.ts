export type RaceRules = { night: boolean; wide: boolean; floaty: boolean; target: number };

export function raceRules(input: Record<string, unknown>): RaceRules {
  const target = Number(input.target);
  return {
    night: !!input.night,
    wide: !!input.wide,
    floaty: !!input.floaty,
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

export function raceLabel(rules: RaceRules): string {
  return [rules.night && "Night", rules.wide && "Wide gaps", rules.floaty && "Float", rules.target ? `To ${rules.target}` : "Until you crash"]
    .filter((part): part is string => Boolean(part))
    .join(" · ");
}
