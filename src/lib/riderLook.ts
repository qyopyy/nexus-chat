/** Ride themes and the PNG/JPG background check. The picture itself stays on this device. */

export type RiderTheme = {
  id: string;
  name: string;
  sky: [string, string, string];
  sun: string;
  line: string;
};

export const RIDER_THEMES: RiderTheme[] = [
  { id: "synth", name: "Synthwave", sky: ["#050018", "#12082e", "#ff2bd6"], sun: "#ffb4a2", line: "#ff4df0" },
  { id: "ice", name: "Ice night", sky: ["#041833", "#08345c", "#7fd3ff"], sun: "#e8f7ff", line: "#9ad7ff" },
  { id: "midnight", name: "Midnight", sky: ["#000000", "#101018", "#2a2a38"], sun: "#ffffff", line: "#ffffff" },
  { id: "sunset", name: "Sunset bay", sky: ["#2b1055", "#ff4f9a", "#ffb347"], sun: "#ffe08a", line: "#ffb020" },
  { id: "outrun", name: "Outrun", sky: ["#1a0530", "#3a0a4a", "#ff2bd6"], sun: "#fff", line: "#7cff6b" },
];

export const themeById = (id: string) => RIDER_THEMES.find((t) => t.id === id) ?? RIDER_THEMES[0];

const BG_MAX = 8 * 1024 * 1024;

/** PNG and JPG only, up to 8 MB before it is scaled down for this device. */
export function backgroundFileOk(file: { type: string; name: string; size: number }): string | null {
  const type = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  const png = type === "image/png" || name.endsWith(".png");
  const jpg = type === "image/jpeg" || type === "image/jpg" || name.endsWith(".jpg") || name.endsWith(".jpeg");
  if (!png && !jpg) return "Use a PNG or JPG";
  if (!Number.isFinite(file.size) || file.size <= 0) return "That picture is empty";
  if (file.size > BG_MAX) return "Pictures can be up to 8 MB";
  return null;
}

const bgKey = (userId: string) => `nx.rider.bg.${userId || "local"}`;

export function loadBackground(userId: string): string | null {
  try {
    const raw = localStorage.getItem(bgKey(userId));
    return raw && raw.startsWith("data:image/") ? raw : null;
  } catch {
    return null;
  }
}

export function saveBackground(userId: string, dataUrl: string | null) {
  try {
    if (dataUrl) localStorage.setItem(bgKey(userId), dataUrl);
    else localStorage.removeItem(bgKey(userId));
  } catch {
    /* private mode or the picture is still too large */
  }
}
