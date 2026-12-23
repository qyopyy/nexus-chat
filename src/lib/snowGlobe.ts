/**
 * Snow-Globe profile effect (slate 2026-12-23) — a festive profile-card
 * effect: snow rests inside the card, and clicking/tapping the card gives
 * it a shake — the snow swirls and settles again. Modelled here as pure
 * particle maths so it is testable; the component renders the particles on
 * a small canvas and honours reduced-motion / Data Saver by staying still.
 */

export type Flake = { x: number; y: number; r: number; vy: number; vx: number; drift: number };

/** Deterministic flake field for a card of w×h (seeded so SSR/first paint agree). */
export function makeFlakes(count: number, w: number, h: number, seed = 7): Flake[] {
  let s = seed * 2654435761 % 2147483647;
  const rnd = () => {
    s = (s * 48271) % 2147483647;
    return s / 2147483647;
  };
  return Array.from({ length: count }, () => ({
    x: rnd() * w,
    y: rnd() * h,
    r: 1 + rnd() * 2.2,
    vy: 0.25 + rnd() * 0.7,
    vx: 0,
    drift: rnd() * Math.PI * 2,
  }));
}

/** One animation step. `energy` (0–1) is the shake: 1 = just shaken. */
export function stepFlakes(flakes: Flake[], w: number, h: number, energy: number, t: number): Flake[] {
  return flakes.map((f) => {
    const sway = Math.sin(t / 900 + f.drift) * 0.3;
    let x = f.x + f.vx + sway * (0.4 + energy * 2.4);
    let y = f.y + f.vy * (1 + energy * 5);
    let vx = f.vx * 0.92;
    if (energy > 0.05 && Math.random() < energy * 0.3) {
      vx += (Math.random() - 0.5) * 3.2;
      y -= Math.random() * 2.4;
    }
    if (y > h - f.r) {
      y = h - f.r;
      vx *= 0.7;
    }
    if (x < -4) x = w + 4;
    if (x > w + 4) x = -4;
    return { ...f, x, y, vx };
  });
}

/** Appearance key used by the effect: profiles.appearance.snowGlobeFx. */
export const SNOW_GLOBE_KEY = "snowGlobeFx";

export function snowGlobeOn(appearance: Record<string, unknown> | null | undefined): boolean {
  return !!appearance && appearance[SNOW_GLOBE_KEY] === true;
}
