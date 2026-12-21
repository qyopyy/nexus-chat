/** AI chat-background styles + prompt building (shared by client UI and API route). */

export type WallpaperStyle = { id: string; label: string; emoji: string; prompt: string };

export const WALLPAPER_STYLES: WallpaperStyle[] = [
  { id: "christmas", label: "Christmas", emoji: "🎄", prompt: "cozy Christmas scene, falling snow, warm fairy lights, pine branches, deep green and red with gold glow" },
  { id: "neon", label: "Neon city", emoji: "🌃", prompt: "neon cyberpunk city at night, purple and cyan glow, rain reflections, cinematic" },
  { id: "nature", label: "Nature", emoji: "🌲", prompt: "serene misty forest at dawn, soft golden light through pine trees, calm and dreamy" },
  { id: "space", label: "Space", emoji: "🌌", prompt: "deep space nebula, violet and blue stars, soft cosmic clouds, ultra detailed" },
  { id: "ocean", label: "Ocean", emoji: "🌊", prompt: "underwater ocean scene, sun rays through turquoise water, gentle bubbles, peaceful" },
  { id: "abstract", label: "Abstract", emoji: "🎨", prompt: "flowing abstract gradient waves, iridescent silk, dark background, elegant" },
  { id: "lofi", label: "Lo-fi room", emoji: "🎧", prompt: "cozy lo-fi anime room at night, warm lamp, rain on window, city lights outside" },
  { id: "gold", label: "Luxury gold", emoji: "✨", prompt: "luxurious black and gold marble texture, elegant golden veins, premium dark wallpaper" },
];

export function wallpaperStyle(id: string | null | undefined): WallpaperStyle | null {
  return WALLPAPER_STYLES.find((s) => s.id === id) ?? null;
}

/**
 * Build the generation prompt. Backgrounds sit behind chat text, so we always
 * ask for a calm, dark, uncluttered image with no text or faces.
 */
export function buildWallpaperPrompt(userPrompt: string, styleId?: string | null): string {
  const style = wallpaperStyle(styleId);
  const custom = (userPrompt || "").trim().slice(0, 400);
  const subject = custom || style?.prompt || "beautiful calm scenery";
  const styled = custom && style ? `${subject}, in the style of: ${style.prompt}` : subject;
  return `${styled}. Vertical phone wallpaper composition, calm and uncluttered, slightly dark and soft so white chat text stays readable over it, no text, no words, no logos, no close-up faces, high quality digital art.`;
}

export function validWallpaperRequest(prompt: unknown, styleId: unknown): boolean {
  const p = typeof prompt === "string" ? prompt.trim() : "";
  return p.length > 0 || wallpaperStyle(typeof styleId === "string" ? styleId : null) !== null;
}
