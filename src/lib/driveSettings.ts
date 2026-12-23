// Nexus Drive settings (1.58.0) — pure model. Kept on this device, shared by
// every Drive surface (Studio Drive, the Drive app, the standalone Drive
// app). Themes are scoped to Drive only: they restyle the Drive subtree via
// CSS-variable overrides (see globals.css `[data-drive-theme=...]`), never
// the rest of Nexus.

export type DriveThemeId = "vibely" | "proton" | "vice" | "midnight" | "app";
export type DriveView = "list" | "grid";

export type DriveSettings = {
  /** Drive-only colour theme. "app" follows the Nexus app theme. */
  theme: DriveThemeId;
  /** Which view Drive opens in. */
  defaultView: DriveView;
  /** File loose root uploads by type (Music/Stems/Photos/Media/Docs). */
  autoSort: boolean;
  /** Folder uploads land in when you are not browsing one ("" = Drive root). */
  defaultFolder: string;
  /** Ask before deleting a file forever. */
  confirmDelete: boolean;
  /** File list ordering (1.69.0). One of the driveRound2 DriveSortKey ids. */
  sort: string;
};

export const DRIVE_SETTINGS_KEY = "nexus.drive.settings.v1";
// pre-1.58 keys, still honoured as the seed so nobody's choices reset
export const DRIVE_VIEW_KEY = "nexus.drive.view.v1";
export const DRIVE_AUTOSORT_KEY = "nexus.drive.autosort.v1";

export const DEFAULT_DRIVE_SETTINGS: DriveSettings = {
  theme: "vibely",
  defaultView: "list",
  autoSort: true,
  defaultFolder: "",
  confirmDelete: true,
  sort: "new",
};

const DRIVE_SORT_IDS = new Set(["new", "old", "name", "nameDesc", "size", "sizeAsc", "type"]);

export const DRIVE_THEMES: { id: DriveThemeId; label: string; blurb: string; swatches: [string, string, string] }[] = [
  { id: "vibely", label: "Vibely", blurb: "Pure black, violet accent, big cover cards — the music-app look. The new default.", swatches: ["#000000", "#1c1c1e", "#7c5cff"] },
  { id: "proton", label: "Proton Clean", blurb: "Calm and neutral — dark grey, sky-blue accent.", swatches: ["#313338", "#2b2d31", "#2aabee"] },
  { id: "vice", label: "Cyberpunk Vice", blurb: "Futuristic neon — hot pink and cyan glow over deep violet glass.", swatches: ["#160330", "#ff2bd6", "#00e5ff"] },
  { id: "midnight", label: "Midnight Neon", blurb: "Deep space blue with an electric indigo-cyan accent.", swatches: ["#040b1f", "#38bdf8", "#818cf8"] },
  { id: "app", label: "Follow app theme", blurb: "Use whatever theme Nexus itself is wearing.", swatches: ["#5865f2", "#949ba4", "#dbdee1"] },
];

const THEME_IDS = new Set<string>(DRIVE_THEMES.map((t) => t.id));

/** Parse stored settings (object or JSON string); anything unknown falls back to defaults. */
export function parseDriveSettings(raw: unknown, legacy?: { view?: string | null; autoSort?: string | null }): DriveSettings {
  let obj: Record<string, unknown> = {};
  if (typeof raw === "string") {
    try {
      const p = JSON.parse(raw) as unknown;
      if (p && typeof p === "object") obj = p as Record<string, unknown>;
    } catch {
      obj = {};
    }
  } else if (raw && typeof raw === "object") {
    obj = raw as Record<string, unknown>;
  }
  const out: DriveSettings = { ...DEFAULT_DRIVE_SETTINGS };
  if (typeof obj.theme === "string" && THEME_IDS.has(obj.theme)) out.theme = obj.theme as DriveThemeId;
  if (obj.defaultView === "list" || obj.defaultView === "grid") out.defaultView = obj.defaultView;
  else if (legacy?.view === "grid" || legacy?.view === "list") out.defaultView = legacy.view;
  if (typeof obj.autoSort === "boolean") out.autoSort = obj.autoSort;
  else if (legacy?.autoSort != null) out.autoSort = legacy.autoSort !== "0";
  if (typeof obj.defaultFolder === "string") out.defaultFolder = obj.defaultFolder.trim().slice(0, 100);
  if (typeof obj.confirmDelete === "boolean") out.confirmDelete = obj.confirmDelete;
  if (typeof obj.sort === "string" && DRIVE_SORT_IDS.has(obj.sort)) out.sort = obj.sort;
  return out;
}

export const serializeDriveSettings = (s: DriveSettings) => JSON.stringify(s);

/** The data-drive-theme attribute value for a settings theme ("app" = no attribute, inherit). */
export const driveThemeAttr = (theme: DriveThemeId): string | undefined => (theme === "app" ? undefined : theme);

/** Glow effects calm down when the user prefers reduced motion or Data Saver is on. */
export const driveCalm = (opts: { reduceMotion?: boolean; dataSaver?: boolean }): boolean => !!(opts.reduceMotion || opts.dataSaver);

/** localStorage flag for the one-time Vibely-default migration below. */
export const DRIVE_VIBELY_MIGRATION_KEY = "nexus.drive.vibely-default.v1";

/**
 * Vibely became the Drive default in 1.68.0. A stored record whose theme is
 * still "proton" (the pre-1.68 default) was in almost every case never an
 * explicit pick — any unrelated settings write persisted the whole record,
 * default included. Move exactly those records to "vibely", once, and leave
 * every deliberate pick (vice / midnight / app, and proton chosen after the
 * migration ran) untouched. Pure: the store owns the flag + persistence.
 */
export function migrateDriveDefaultTheme(s: DriveSettings, alreadyMigrated: boolean): { settings: DriveSettings; changed: boolean } {
  if (alreadyMigrated || s.theme !== "proton") return { settings: s, changed: false };
  return { settings: { ...s, theme: "vibely" }, changed: true };
}
