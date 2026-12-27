"use client";

import { create } from "zustand";
import { APPEARANCE_KEY, BG_ANIMS, DEFAULT_APPEARANCE, FONTS, THEMES, paint, type Appearance } from "@/lib/theme";
import { resolveAppearance, themeChoicePatch } from "@/lib/winter";
import { NEWYEAR_SEASON } from "@/lib/newYear";

function load(): Appearance {
  if (typeof window === "undefined") return resolveAppearance(null);
  try {
    const raw = localStorage.getItem(APPEARANCE_KEY);
    // Seasonal default: the New Year theme shows through the season to whoever
    // had the festive look (see resolveAppearance). The stored appearance is
    // left untouched by it.
    return resolveAppearance(raw ? JSON.parse(raw) : null);
  } catch {
    return resolveAppearance(null);
  }
}

export const useAppearance = create<Appearance>(() => load());

export function setAppearance(patch: Partial<Appearance>, opts?: { fromSync?: boolean }) {
  // Stamp explicit Snow FX / lights choices so the seasonal default
  // never overrides them (the "toggles don't stick" bug).
  const stamped: Partial<Appearance> = { ...patch };
  if (!opts?.fromSync) {
    if (patch.snowFx !== undefined && patch.snowFxChoice === undefined) stamped.snowFxChoice = patch.snowFx;
    if (patch.christmasLights !== undefined && patch.christmasLightsChoice === undefined) {
      stamped.christmasLightsChoice = patch.christmasLights;
    }
  }
  // An explicit theme pick (Settings) stamps the season so the seasonal
  // default never overrides it again, and toggles the festive FX.
  // Server sync (fromSync) must NOT stamp: applying another device's
  // resolved state is not this user picking a theme here.
  const full =
    !opts?.fromSync && stamped.theme !== undefined && stamped.themeChoiceSeason === undefined
      ? { ...themeChoicePatch(stamped.theme, useAppearance.getState()), ...stamped, themeChoiceSeason: NEWYEAR_SEASON }
      : stamped;
  useAppearance.setState(full);
  const next = useAppearance.getState();
  try {
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify(next));
  } catch {
    /* quota (e.g. huge background data URL) — still apply for this session */
  }
  paint(next, THEMES, FONTS, BG_ANIMS);
}

export function resetAppearance() {
  // Reset goes back to the plain default — and stays there (season stamped).
  setAppearance({
    ...DEFAULT_APPEARANCE,
    themeChoiceSeason: NEWYEAR_SEASON,
    snowFxChoice: "off",
    christmasLightsChoice: false,
  });
}
