/**
 * Live Supabase Storage object cap.
 *
 * The Nexus Chat project is on the Free plan, which cannot raise the global
 * file size limit above 50 MB. Bucket limits in this repo are higher, and
 * older objects above 50 MB still exist from before the cap took effect, but
 * new uploads over 50 MiB are rejected with HTTP 413 "Maximum size exceeded".
 *
 * Raising this number in code does not raise the dashboard limit. After the
 * owner upgrades the project and sets Storage → Settings → Global file size
 * limit, this constant can be raised to match.
 */

export const LIVE_STORAGE_OBJECT_MAX = 50 * 1024 * 1024;

/** Stay under the live object cap, with room for TUS framing. */
export const STORAGE_PART_MAX = 48 * 1024 * 1024;

export function formatStorageSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 * 1024 ? 1 : 0)} GB`;
}

export function overLiveStorageCap(size: number, cap = LIVE_STORAGE_OBJECT_MAX): boolean {
  return Number.isFinite(size) && size > cap;
}

export function storageCapMessage(size?: number, cap = LIVE_STORAGE_OBJECT_MAX): string {
  const allowed = formatStorageSize(cap);
  if (size != null && Number.isFinite(size) && size > 0) {
    return `This file is ${formatStorageSize(size)}. Uploads can be up to ${allowed} on the current storage plan.`;
  }
  return `This file is over the ${allowed} upload limit on the current storage plan.`;
}

export function isStorageSizeError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /maximum size exceeded|payload too large|entity too large|exceeded the maximum allowed size|\b413\b/i.test(msg);
}

/** Turn a raw tus / storage error into a short message that names the allowed size. */
export function friendlyUploadError(err: unknown, size?: number): string {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  if (isStorageSizeError(msg) || isStorageSizeError(err)) return storageCapMessage(size);
  if (/^tus:/i.test(msg) || /unexpected response while creating upload/i.test(msg)) {
    return "Upload failed. Check your connection and try again.";
  }
  return msg || "Upload failed";
}
