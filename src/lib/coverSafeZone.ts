/**
 * Cover-Art Safe-Zone Checker (slate 2026-12-23) — pure crop maths for
 * checking artwork against platform crops: Spotify shows the square but
 * crops a centre circle in some surfaces and text near edges dies on
 * small sizes; Instagram feed crops to 4:5; YouTube uses 16:9 with a
 * thumbnail safe area. Nothing is uploaded — the image is drawn locally.
 */

export type Rect = { x: number; y: number; w: number; h: number };

export type CropSpec = {
  id: string;
  platform: string;
  name: string;
  /** target aspect w/h */
  aspect: number;
  /** inset (fraction of the crop, each side) considered text-safe */
  safeInset: number;
  note: string;
};

export const CROP_SPECS: CropSpec[] = [
  { id: "spotify-square", platform: "Spotify", name: "Square (as uploaded)", aspect: 1, safeInset: 0.08, note: "Keep titles inside the inner margin — edges shrink to a few pixels on mobile." },
  { id: "spotify-circle", platform: "Spotify", name: "Circle crop (artist surfaces)", aspect: 1, safeInset: 0.146, note: "Corners are cut on circular surfaces — keep faces/text inside the inscribed area." },
  { id: "ig-portrait", platform: "Instagram", name: "Feed portrait 4:5", aspect: 4 / 5, safeInset: 0.06, note: "The tallest feed crop — top and bottom of a square get cut." },
  { id: "ig-square", platform: "Instagram", name: "Feed square 1:1", aspect: 1, safeInset: 0.06, note: "Square feed crop, centred." },
  { id: "yt-thumb", platform: "YouTube", name: "Thumbnail 16:9", aspect: 16 / 9, safeInset: 0.1, note: "Wide crop of a square cover; the duration badge covers the bottom-right corner." },
];

/** Largest centred rect of `aspect` that fits inside a WxH image. */
export function centerCropRect(imgW: number, imgH: number, aspect: number): Rect {
  if (!(imgW > 0) || !(imgH > 0) || !(aspect > 0)) return { x: 0, y: 0, w: 0, h: 0 };
  const imgAspect = imgW / imgH;
  if (imgAspect > aspect) {
    const w = imgH * aspect;
    return { x: Math.round((imgW - w) / 2), y: 0, w: Math.round(w), h: imgH };
  }
  const h = imgW / aspect;
  return { x: 0, y: Math.round((imgH - h) / 2), w: imgW, h: Math.round(h) };
}

/** Shrink a rect by `inset` (fraction) on every side. */
export function insetRect(r: Rect, inset: number): Rect {
  const dx = r.w * inset;
  const dy = r.h * inset;
  return { x: Math.round(r.x + dx), y: Math.round(r.y + dy), w: Math.max(0, Math.round(r.w - dx * 2)), h: Math.max(0, Math.round(r.h - dy * 2)) };
}

/** Fraction of the original image area that a crop keeps (0–1). */
export function cropCoverage(imgW: number, imgH: number, crop: Rect): number {
  if (!(imgW > 0) || !(imgH > 0)) return 0;
  return Math.round(((crop.w * crop.h) / (imgW * imgH)) * 1000) / 1000;
}

/** True when the crop actually cuts the image (coverage < ~99.9%). */
export function cropCuts(imgW: number, imgH: number, spec: CropSpec): boolean {
  return cropCoverage(imgW, imgH, centerCropRect(imgW, imgH, spec.aspect)) < 0.999;
}

export function safeZoneFor(imgW: number, imgH: number, spec: CropSpec): { crop: Rect; safe: Rect; coverage: number } {
  const crop = centerCropRect(imgW, imgH, spec.aspect);
  return { crop, safe: insetRect(crop, spec.safeInset), coverage: cropCoverage(imgW, imgH, crop) };
}

/** Scale a rect from image pixels into a preview box of pw x ph (contain). */
export function rectToPreview(r: Rect, imgW: number, imgH: number, pw: number, ph: number): Rect {
  if (!(imgW > 0) || !(imgH > 0)) return { x: 0, y: 0, w: 0, h: 0 };
  const scale = Math.min(pw / imgW, ph / imgH);
  const ox = (pw - imgW * scale) / 2;
  const oy = (ph - imgH * scale) / 2;
  return { x: ox + r.x * scale, y: oy + r.y * scale, w: r.w * scale, h: r.h * scale };
}
