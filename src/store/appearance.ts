"use client";

import { create } from "zustand";
import { APPEARANCE_KEY, BG_ANIMS, DEFAULT_APPEARANCE, FONTS, THEMES, paint, type Appearance } from "@/lib/theme";
import { WINTER_SEASON, resolveAppearance, themeChoicePatch } from "@/lib/winter";

function load(): Appearance {
  if (typeof window === "undefined") return resolveAppearance(null);
  try {
    const raw = localStorage.getItem(APPEARANCE_KEY);
    // Seasonal default: Winter Christmas shows until the user explicitly
    // picks a theme in Settings (see resolveAppearance). The stored
    // appearance is left untouched until then.
    return resolveAppearance(raw ? JSON.parse(raw) : null);
  } catch {
    return resolveAppearance(null);
  }
}

export const useAppearance = create<Appearance>(() => load());

export function setAppearance(patch: Partial<Appearance>) {
  // An explicit theme pick (Settings) stamps the season so the seasonal
  // default never overrides it again, and toggles the festive FX.
  const full =
    patch.theme !== undefined && patch.themeChoiceSeason === undefined
      ? { ...themeChoicePatch(patch.theme, useAppearance.getState()), ...patch, themeChoiceSeason: WINTER_SEASON }
      : patch;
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
  setAppearance({ ...DEFAULT_APPEARANCE, themeChoiceSeason: WINTER_SEASON });
}
