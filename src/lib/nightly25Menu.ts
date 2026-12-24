/**
 * Pure logic for the v1.87.0 menu / accessibility batch:
 * 18. Apps Dock — pin favourite apps to a persistent dock in the Apps
 *     hub (device-local; the hub's own search already exists).
 * 19. Readable Font pack — dyslexia-friendly font + letter/word spacing
 *     prefs (the older Accessibility toggles already cover targets,
 *     focus rings and link underlines, so this pack adds what's missing).
 * 20. Settings Backup — export/import the device prefs as JSON with a
 *     strict allowlist, so a backup can never smuggle in unknown keys.
 */

/* ── 18. Apps Dock ──────────────────────────────────────────────────── */

export const APPS_DOCK_KEY = "nexus.appsDock.v1";
export const APPS_DOCK_CAP = 6;

export function parseDock(raw: string | null, knownIds: readonly string[]): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: string[] = [];
    for (const id of parsed) {
      if (typeof id === "string" && knownIds.includes(id) && !out.includes(id)) out.push(id);
    }
    return out.slice(0, APPS_DOCK_CAP);
  } catch {
    return [];
  }
}

export function toggleDock(dock: string[], id: string): { dock: string[]; added: boolean; full: boolean } {
  if (dock.includes(id)) return { dock: dock.filter((d) => d !== id), added: false, full: false };
  if (dock.length >= APPS_DOCK_CAP) return { dock, added: false, full: true };
  return { dock: [...dock, id], added: true, full: false };
}

/* ── 19. Readable Font pack ─────────────────────────────────────────── */

export type ReadableFont = "default" | "readable";
export type SpacingLevel = "normal" | "wide" | "wider";

export function readableFontFamily(font: ReadableFont): string | null {
  // Atkinson Hyperlegible was designed for low-vision readers; the stack
  // falls back gracefully where it isn't installed/loaded.
  return font === "readable" ? '"Atkinson Hyperlegible", "OpenDyslexic", system-ui, sans-serif' : null;
}

export function spacingValues(level: SpacingLevel): { letter: string; word: string } {
  if (level === "wide") return { letter: "0.03em", word: "0.08em" };
  if (level === "wider") return { letter: "0.06em", word: "0.16em" };
  return { letter: "normal", word: "normal" };
}

/* ── 20. Settings Backup ────────────────────────────────────────────── */

export const SETTINGS_BACKUP_KIND = "nexus-settings-backup";

/** Keys a backup may carry — device prefs only, never account data. */
export const BACKUP_KEYS = [
  "reduceMotion", "highContrast", "underlineLinks", "saturation", "chatEffects",
  "othersProfileFx", "bigTargets", "colorBlind", "captions", "autoReconnect",
  "enterToSend", "chatDensity", "chatTextSize", "clock", "showSeconds",
  "dateFormat", "jumboEmoji", "spoilersAutoReveal", "linkPreviews",
  "confirmDelete", "readableFont", "textSpacing", "avatarShape",
] as const;

export type SettingsBackup = { kind: typeof SETTINGS_BACKUP_KIND; version: 1; prefs: Record<string, unknown> };

export function makeSettingsBackup(prefs: Record<string, unknown>): SettingsBackup {
  const out: Record<string, unknown> = {};
  for (const k of BACKUP_KEYS) if (k in prefs) out[k] = prefs[k];
  return { kind: SETTINGS_BACKUP_KIND, version: 1, prefs: out };
}

export function serializeSettingsBackup(prefs: Record<string, unknown>): string {
  return JSON.stringify(makeSettingsBackup(prefs), null, 2);
}

const BOOL_KEYS = new Set(["reduceMotion", "highContrast", "underlineLinks", "chatEffects", "othersProfileFx", "bigTargets", "captions", "autoReconnect", "enterToSend", "showSeconds", "jumboEmoji", "spoilersAutoReveal", "linkPreviews", "confirmDelete"]);
const ENUM_KEYS: Record<string, readonly string[]> = {
  colorBlind: ["off", "redgreen", "blueyellow"],
  chatDensity: ["cozy", "compact"],
  chatTextSize: ["small", "default", "large"],
  clock: ["auto", "12", "24"],
  dateFormat: ["auto", "dmy", "mdy", "ymd"],
  readableFont: ["default", "readable"],
  textSpacing: ["normal", "wide", "wider"],
  avatarShape: ["circle", "squircle", "hexagon"],
};

/** Validate an imported backup: only allowlisted keys with sane types survive. */
export function parseSettingsBackup(text: string): { ok: true; prefs: Record<string, unknown> } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file isn't valid JSON." };
  }
  if (!parsed || typeof parsed !== "object") return { ok: false, error: "That file isn't a Nexus settings backup." };
  const obj = parsed as Record<string, unknown>;
  if (obj.kind !== SETTINGS_BACKUP_KIND || !obj.prefs || typeof obj.prefs !== "object")
    return { ok: false, error: "That file isn't a Nexus settings backup." };
  const src = obj.prefs as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of BACKUP_KEYS) {
    if (!(k in src)) continue;
    const v = src[k];
    if (BOOL_KEYS.has(k)) {
      if (typeof v === "boolean") out[k] = v;
    } else if (k === "saturation") {
      if (typeof v === "number" && Number.isFinite(v)) out[k] = Math.min(100, Math.max(40, Math.round(v)));
    } else if (ENUM_KEYS[k]) {
      if (typeof v === "string" && ENUM_KEYS[k]!.includes(v)) out[k] = v;
    }
  }
  if (!Object.keys(out).length) return { ok: false, error: "No recognisable settings in that backup." };
  return { ok: true, prefs: out };
}
