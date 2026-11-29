// Screen fitting (pure, no DOM): one number that scales the whole interface (rem-based sizes) so icons, text and
// buttons look the same on a small iPhone SE, a big Pro Max or a Fold. Functions are plain ES5-style on purpose:
// autoScale / uiMultiplier are also stringified into the pre-paint script (see FitBoot).

export type Screen = { w: number; h: number; touch: boolean };

/** Phones only (touch screen, short side under 600px): 1.0 at 390px wide, a little smaller / bigger around it. Else 1. */
export function autoScale(s: Screen): number {
  if (!s.touch) return 1;
  var m = Math.min(s.w, s.h);
  if (!(m > 0) || m >= 600) return 1;
  var v = m / 390;
  if (v < 0.9) v = 0.9;
  if (v > 1.12) v = 1.12;
  return Math.round(v * 100) / 100;
}

/** Final multiplier for the root font size: auto fit × the owner's live phone size (phones only). Always 0.7–1.5. */
export function uiMultiplier(s: Screen, autoFit: boolean, livePct: number): number {
  var phone = s.touch && Math.min(s.w, s.h) > 0 && Math.min(s.w, s.h) < 600;
  var auto = autoFit ? autoScale(s) : 1;
  var live = phone && livePct > 0 ? livePct / 100 : 1;
  var v = auto * live;
  if (v < 0.7) v = 0.7;
  if (v > 1.5) v = 1.5;
  return Math.round(v * 1000) / 1000;
}

/** How many of n equal buttons fit in `avail` px; when they do not all fit, one slot is kept for a "more" button. */
export function fitCount(avail: number, btn: number, gap: number, n: number): number {
  if (n <= 0) return 0;
  if (!(btn > 0)) return n;
  if (n * btn + (n - 1) * gap <= avail) return n;
  for (var k = n - 1; k > 0; k--) if ((k + 1) * btn + k * gap <= avail) return k;
  return 0;
}
