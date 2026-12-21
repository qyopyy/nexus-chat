import { DEFAULT_APPEARANCE, type Appearance } from "./theme.ts";
import { effectiveChristmasSound } from "./soundFx.ts";

/**
 * Winter Christmas seasonal update.
 *
 * Default-on rule: until a user explicitly picks a theme in
 * Settings → Appearance (which stamps `themeChoiceSeason`), the
 * Winter Christmas theme + light snow + lights are shown — for new
 * users and for existing users alike, whatever theme they had stored.
 * The stored theme is never overwritten by the seasonal default; the
 * first explicit Settings choice (Default, Christmas, or any existing
 * theme) wins forever after, across reloads.
 */
export const WINTER_SEASON = "winter-2026";
export const CHRISTMAS_THEME_ID = "christmas";
export const DEFAULT_THEME_ID = "discord";

export type SnowFx = "off" | "light" | "heavy";

/** Resolve stored appearance (or null) into what should be shown. */
export function resolveAppearance(stored: Partial<Appearance> | null | undefined): Appearance {
  const base: Appearance = { ...DEFAULT_APPEARANCE, ...(stored ?? {}) };
  // Christmas sound is ON by default; only an explicit Settings
  // choice (christmasSoundChoice) can turn it off. The legacy boolean
  // is kept in sync as the effective value.
  base.christmasSound = effectiveChristmasSound(base.christmasSoundChoice);
  // Explicit Snow FX / lights choices always win — including OFF before
  // the user ever picks a theme. (Bug fix: the seasonal default used to
  // force snow back to Light and lights back on, so those two toggles
  // appeared broken / not to stick.)
  if (base.snowFxChoice) base.snowFx = base.snowFxChoice;
  if (base.christmasLightsChoice !== null && base.christmasLightsChoice !== undefined) {
    base.christmasLights = base.christmasLightsChoice;
  }
  if (base.themeChoiceSeason === WINTER_SEASON) return base;
  // Seasonal default: Christmas on, snow + lights + sound ON by default
  // for users who never explicitly changed them.
  return {
    ...base,
    theme: CHRISTMAS_THEME_ID,
    snowFx: base.snowFxChoice ?? (base.snowFx && base.snowFx !== "off" ? base.snowFx : "light"),
    christmasLights: base.christmasLightsChoice ?? true,
    christmasSound: effectiveChristmasSound(base.christmasSoundChoice),
  };
}

/**
 * Patch applied when the user explicitly picks a theme in Settings.
 * Stamps the season so the seasonal default never overrides them again.
 * Leaving Christmas turns the festive FX off (they can re-enable snow
 * on any theme afterwards); picking Christmas turns snow + lights on.
 */
export function themeChoicePatch(theme: string, current: Appearance): Partial<Appearance> {
  if (theme === CHRISTMAS_THEME_ID) {
    return {
      theme,
      themeChoiceSeason: WINTER_SEASON,
      snowFx: current.snowFxChoice ?? (current.snowFx === "off" ? "light" : current.snowFx),
      snowFxChoice: current.snowFxChoice ?? (current.snowFx === "off" ? "light" : current.snowFx),
      christmasLights: current.christmasLightsChoice ?? true,
      christmasLightsChoice: current.christmasLightsChoice ?? true,
    };
  }
  return {
    theme,
    themeChoiceSeason: WINTER_SEASON,
    snowFx: "off",
    snowFxChoice: "off",
    christmasLights: false,
    christmasLightsChoice: false,
    // Sound choice is the user's own — leaving the theme doesn't
    // override an explicit sound toggle; ambient bells only play
    // while the Christmas theme is active anyway.
    christmasSound: effectiveChristmasSound(current.christmasSoundChoice),
  };
}

/** Flake count for the snow canvas, scaled to viewport width. */
export function snowFlakeCount(intensity: SnowFx, width: number): number {
  if (intensity === "off" || width <= 0) return 0;
  const per = intensity === "heavy" ? 0.16 : 0.07;
  const cap = intensity === "heavy" ? 220 : 110;
  return Math.max(24, Math.min(cap, Math.round(width * per)));
}

export type ChristmasCountdown = { days: number; label: string; isChristmas: boolean };

/** Days until Dec 25 (local time); wraps to next year after Dec 26. */
export function christmasCountdown(now: Date = new Date()): ChristmasCountdown {
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  let target = new Date(now.getFullYear(), 11, 25);
  if (startOfDay(now) > startOfDay(new Date(now.getFullYear(), 11, 26))) {
    target = new Date(now.getFullYear() + 1, 11, 25);
  }
  const days = Math.round((startOfDay(target) - startOfDay(now)) / 86400000);
  if (days === 0) return { days, label: "Merry Christmas! 🎄", isChristmas: true };
  if (days === 1) return { days, label: "Christmas Eve — 1 day to go 🎁", isChristmas: false };
  if (days < 0) return { days: 0, label: "Merry Christmas! 🎄", isChristmas: true };
  return { days, label: `${days} days until Christmas 🎄`, isChristmas: false };
}

/** Sleigh-bell / chime synth recipe (WebAudio, no audio files). */
export type BellNote = { freq: number; at: number; dur: number; gain: number };

export function bellNotes(): BellNote[] {
  // Two quick sleigh-bell shakes, then a soft E–G#–B–E chime arpeggio.
  const shakes: BellNote[] = [];
  for (let shake = 0; shake < 2; shake++) {
    for (let i = 0; i < 5; i++) {
      shakes.push({
        freq: 5200 + ((i * 733 + shake * 311) % 1600),
        at: shake * 0.32 + i * 0.045,
        dur: 0.09,
        gain: 0.05,
      });
    }
  }
  const chime = [659.25, 830.61, 987.77, 1318.51].map((freq, i) => ({
    freq,
    at: 0.72 + i * 0.16,
    dur: 0.9,
    gain: 0.08,
  }));
  return [...shakes, ...chime];
}

/** Gentle wind bed parameters for the filtered-noise swell. */
export const WIND_PARAMS = { dur: 2.4, filterFrom: 320, filterTo: 720, gain: 0.035 } as const;

/** Game ids added by the Dec 2026 batches (leaderboard migration). */
export const NEW_GAME_SCORE_IDS = [
  "sudoku",
  "wordforge",
  "gems",
  "echo",
  "lander",
  "defense",
  "bubbles",
  "checkers",
  "circuit",
] as const;
