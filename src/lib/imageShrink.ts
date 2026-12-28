/**
 * Image upload shrink policy (nightly 2026-12-28).
 *
 * Phone photos are 3–8 MB HEIC/JPEG at 4000+ px. Chat shows them at a
 * fraction of that, so uploading the original burns Supabase egress and
 * storage for pixels nobody sees — with the org over its plan quota
 * (restriction risk from 2027-01-08), every saved megabyte counts.
 *
 * Policy: a still image bigger than MAX_EDGE on either side, or larger
 * than BIG_BYTES, is downscaled to fit MAX_EDGE and re-encoded (WebP
 * where the browser can, else JPEG) at quality 0.85 before a chat
 * upload. The shrink only ships when the result is actually smaller.
 * Never touched: GIFs (animation would die), SVGs, files already
 * small, and anything uploaded to Drive (originals are the point
 * there — this policy is applied by the chat path only).
 *
 * The decision half is pure and unit-tested; the canvas half is a thin
 * browser wrapper.
 */

export const SHRINK_MAX_EDGE = 2048;
export const SHRINK_MIN_BYTES = 900 * 1024;
export const SHRINK_QUALITY = 0.85;

const SHRINKABLE = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "image/avif", "image/bmp", "image/tiff"]);

export type ShrinkDecision = { shrink: boolean; reason: string };

/** Decide from metadata alone (type, byte size, pixel size when known). */
export function shrinkDecision(input: { type: string; size: number; width?: number; height?: number }): ShrinkDecision {
  const type = (input.type || "").toLowerCase();
  if (type === "image/gif") return { shrink: false, reason: "gif-animated" };
  if (type === "image/svg+xml") return { shrink: false, reason: "vector" };
  if (!SHRINKABLE.has(type)) return { shrink: false, reason: "not-a-still-image" };
  const bigEdge = typeof input.width === "number" && typeof input.height === "number" && Math.max(input.width, input.height) > SHRINK_MAX_EDGE;
  if (bigEdge) return { shrink: true, reason: "oversized-pixels" };
  if (typeof input.width !== "number" && input.size > SHRINK_MIN_BYTES) return { shrink: true, reason: "large-file" };
  if (input.size > SHRINK_MIN_BYTES * 3) return { shrink: true, reason: "very-large-file" };
  return { shrink: false, reason: "already-small" };
}

/** Target dimensions fitting inside SHRINK_MAX_EDGE, aspect preserved, never upscaled. */
export function shrinkTarget(width: number, height: number): { width: number; height: number } {
  const max = Math.max(width, height);
  if (!Number.isFinite(max) || max <= SHRINK_MAX_EDGE) return { width, height };
  const scale = SHRINK_MAX_EDGE / max;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * Browser half: decode, downscale, re-encode. Returns the smaller file,
 * or null when shrinking doesn't apply / doesn't help / anything fails
 * (callers then upload the original — a failed shrink must never lose
 * a photo).
 */
export async function shrinkImageFile(file: File): Promise<File | null> {
  try {
    if (typeof document === "undefined" || typeof createImageBitmap === "undefined") return null;
    // Type-level exclusions need no decode; everything else is decided
    // on the real pixel size once decoded.
    const typeOnly = shrinkDecision({ type: file.type, size: 0, width: 0, height: 0 });
    if (typeOnly.reason === "gif-animated" || typeOnly.reason === "vector" || typeOnly.reason === "not-a-still-image") return null;
    const bmp = await createImageBitmap(file).catch(() => null);
    if (!bmp) return null;
    const decision = shrinkDecision({ type: file.type, size: file.size, width: bmp.width, height: bmp.height });
    if (!decision.shrink) {
      bmp.close?.();
      return null;
    }
    const target = shrinkTarget(bmp.width, bmp.height);
    const canvas = document.createElement("canvas");
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bmp.close?.();
      return null;
    }
    ctx.drawImage(bmp, 0, 0, target.width, target.height);
    bmp.close?.();
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, "image/webp", SHRINK_QUALITY);
    }).then(async (webp) => {
      if (webp) return { blob: webp, ext: "webp", type: "image/webp" };
      const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", SHRINK_QUALITY));
      return jpeg ? { blob: jpeg, ext: "jpg", type: "image/jpeg" } : null;
    });
    if (!blob || blob.blob.size >= file.size) return null;
    const base = file.name.replace(/\.[^.]+$/, "") || "photo";
    return new File([blob.blob], `${base}.${blob.ext}`, { type: blob.type, lastModified: Date.now() });
  } catch {
    return null;
  }
}
