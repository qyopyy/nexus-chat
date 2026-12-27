import { DEFAULT_APPEARANCE, type Appearance } from "./theme.ts";
import { NEWYEAR_SEASON, NEWYEAR_THEME_ID, newYearSeasonOn } from "./newYear.ts";

/**
 * Seasonal appearance.
 *
 * The Winter Christmas update of 2026 is packed away (1.107.0): its theme is
 * gone from the picker, and snow, lights and the sleigh-bell sound are off
 * whatever was stored. What is left here from it are the names the stored
 * settings still use, and the maths its retired sounds are tested by.
 *
 * In its place, the New Year. Default-on rule, for as long as the season
 * runs (26 December to 2 January, see newYear.ts):
 *  - whoever had the Christmas look, by the old seasonal default or by
 *    picking it, sees the New Year theme;
 *  - whoever picked another theme during the winter season keeps it: they
 *    chose not to have the festive look;
 *  - the first explicit pick in Settings in the new season wins from then on.
 * The stored theme is never overwritten by the seasonal default, so when the
 * season ends everyone who never chose is back on the theme they had.
 */
export const WINTER_SEASON = "winter-2026";
export const CHRISTMAS_THEME_ID = "christmas";
export const DEFAULT_THEME_ID = "discord";

export type SnowFx = "off" | "light" | "heavy";

/** Resolve stored appearance (or null) into what should be shown at `now`. */
export function resolveAppearance(stored: Partial<Appearance> | null | undefined, now: Date = new Date()): Appearance {
  const base: Appearance = { ...DEFAULT_APPEARANCE, ...(stored ?? {}) };
  // Christmas is packed away, whatever the stored toggles say.
  base.snowFx = "off";
  base.christmasLights = false;
  base.christmasSound = false;
  const wasChristmas = base.theme === CHRISTMAS_THEME_ID;
  if (base.themeChoiceSeason === NEWYEAR_SEASON) return wasChristmas ? { ...base, theme: NEWYEAR_THEME_ID } : base;
  const optedOut = base.themeChoiceSeason === WINTER_SEASON && !wasChristmas;
  if (newYearSeasonOn(now) && !optedOut) return { ...base, theme: NEWYEAR_THEME_ID };
  // out of season (or opted out): the stored theme, except that the Christmas one no longer exists
  return wasChristmas ? { ...base, theme: DEFAULT_THEME_ID } : base;
}

/**
 * Patch applied when the user explicitly picks a theme in Settings.
 * Stamps the season so the seasonal default never overrides them again.
 */
export function themeChoicePatch(theme: string, _current?: Appearance): Partial<Appearance> {
  return {
    theme: theme === CHRISTMAS_THEME_ID ? NEWYEAR_THEME_ID : theme,
    themeChoiceSeason: NEWYEAR_SEASON,
    snowFx: "off",
    snowFxChoice: "off",
    christmasLights: false,
    christmasLightsChoice: false,
    christmasSound: false,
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
