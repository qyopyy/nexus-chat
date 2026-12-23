/**
 * Call holiday themes (slate 2026-12-23) — seasonal looks for video calls:
 * a stage backdrop, tile ring and frame overlay per theme, picked per device
 * and applied only inside the call stage (never restyles the app). Includes
 * the group-photo frame choices used when capturing the stage to a PNG.
 */

export type CallTheme = {
  id: string;
  name: string;
  emoji: string;
  /** stage background (CSS) */
  stage: string;
  /** tile ring colour */
  ring: string;
  /** corner/edge frame decoration drawn over the stage */
  frame: string;
  /** accent for name chips */
  chip: string;
};

export const CALL_THEMES: CallTheme[] = [
  { id: "none", name: "No theme", emoji: "⬛", stage: "", ring: "", frame: "", chip: "" },
  {
    id: "christmas-eve",
    name: "Christmas Eve",
    emoji: "🎄",
    stage: "radial-gradient(120% 90% at 50% 0%, #14532d 0%, #052e16 55%, #02120a 100%)",
    ring: "#e63946",
    frame: "🎄✨🎄",
    chip: "#e63946",
  },
  {
    id: "winter-wonderland",
    name: "Winter Wonderland",
    emoji: "❄️",
    stage: "radial-gradient(120% 90% at 50% 0%, #155e75 0%, #0c4a6e 55%, #082f49 100%)",
    ring: "#7dd3fc",
    frame: "❄️⛄❄️",
    chip: "#0284c7",
  },
  {
    id: "golden-finale",
    name: "Golden Finale",
    emoji: "🌟",
    stage: "radial-gradient(120% 90% at 50% 0%, #713f12 0%, #451a03 55%, #1c0a00 100%)",
    ring: "#f59e0b",
    frame: "🌟🥂🌟",
    chip: "#d97706",
  },
  {
    id: "candy-cane",
    name: "Candy Cane",
    emoji: "🍬",
    stage: "repeating-linear-gradient(45deg, #881337 0 90px, #7f1d1d 90px 180px)",
    ring: "#fda4af",
    frame: "🍬🎁🍬",
    chip: "#e11d48",
  },
  {
    id: "aurora-night",
    name: "Aurora Night",
    emoji: "🌌",
    stage: "linear-gradient(160deg, #1e1b4b 0%, #14532d 60%, #0f172a 100%)",
    ring: "#a78bfa",
    frame: "🌌✨🌌",
    chip: "#7c3aed",
  },
];

const KEY = "nexus.callTheme.v1";

export function callThemeById(id: string | null | undefined): CallTheme {
  return CALL_THEMES.find((t) => t.id === id) ?? CALL_THEMES[0];
}

export function loadCallThemeId(): string {
  try {
    return localStorage.getItem(KEY) ?? "none";
  } catch {
    return "none";
  }
}

export function saveCallThemeId(id: string): void {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* device-local pref only */
  }
}
