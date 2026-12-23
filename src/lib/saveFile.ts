"use client";

/**
 * Central "save this file to the device" helper.
 *
 * Why downloads silently did nothing on iPhone: most surfaces created a blob
 * URL and clicked an <a download> (one path even revoked the URL immediately).
 * iOS Safari / installed PWAs ignore the download attribute for blob and
 * cross-origin URLs, and a photo can only reach the Photos gallery through
 * the share sheet ("Save Image"). So on iOS we hand the file to
 * navigator.share({ files }) — the sheet offers Save Image (Photos) and
 * Save to Files. Desktop/Android keep the normal anchor download, with the
 * anchor attached to the DOM and the blob URL revoked late.
 *
 * iOS only opens the share sheet inside a user gesture. If fetching the file
 * first loses the gesture (NotAllowedError), the blob is cached and the
 * result is "ready": the UI tells the user to tap Save once more and the
 * second tap shares instantly from cache.
 */

export type SaveResult = "saved" | "ready" | "opened" | "cancelled";

const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp",
  "image/heic": "heic", "image/heif": "heif", "image/avif": "avif", "image/svg+xml": "svg",
  "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov",
  "audio/mpeg": "mp3", "audio/wav": "wav", "audio/x-wav": "wav", "audio/ogg": "ogg",
  "audio/mp4": "m4a", "audio/flac": "flac", "audio/aac": "aac",
  "application/pdf": "pdf", "application/zip": "zip", "text/plain": "txt", "text/csv": "csv",
  "application/json": "json", "text/html": "html",
};
const MIME_BY_EXT: Record<string, string> = Object.fromEntries(
  Object.entries(EXT_BY_MIME).map(([mime, ext]) => [ext, mime]),
);

/** Strip path separators / illegal chars, cap length, never return empty. */
export function cleanFileName(name: string, fallback = "nexus-file"): string {
  const cleaned = (name || "")
    .replace(/[/\\?%*:|"<>]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .slice(0, 120);
  return cleaned || fallback;
}

/** Ensure the filename carries an extension matching its MIME type. */
export function ensureExtension(name: string, mime: string): string {
  const clean = cleanFileName(name);
  const ext = EXT_BY_MIME[(mime || "").split(";")[0].trim().toLowerCase()];
  if (!ext) return clean;
  const current = clean.match(/\.([a-z0-9]{2,5})$/i)?.[1]?.toLowerCase();
  if (current === ext || (ext === "jpg" && current === "jpeg")) return clean;
  if (current && MIME_BY_EXT[current]) return clean.replace(/\.[^.]+$/, `.${ext}`);
  return `${clean}.${ext}`;
}

/** Best-guess MIME from a filename when the blob type is empty. */
export function mimeForName(name: string, fallback = "application/octet-stream"): string {
  const ext = name.match(/\.([a-z0-9]{2,5})$/i)?.[1]?.toLowerCase();
  return (ext && MIME_BY_EXT[ext]) || fallback;
}

export function isIosLike(ua: string, platform = "", maxTouchPoints = 0): boolean {
  return /iPhone|iPad|iPod/.test(ua) || (platform === "MacIntel" && maxTouchPoints > 1);
}

export type SaveStrategy = "share" | "download" | "open";

/** Pure decision: how should this save happen on this device? */
export function saveStrategy(opts: {
  ios: boolean;
  canShareFiles: boolean;
  bytes: number;
  hasUrl: boolean;
}): SaveStrategy {
  // Huge files: don't pull them into memory; let the browser stream the URL.
  if (opts.hasUrl && opts.bytes > 80 * 1024 * 1024) return "open";
  if (opts.ios && opts.canShareFiles) return "share";
  return "download";
}

const cache = new Map<string, { blob: Blob; name: string; at: number }>();
const CACHE_MS = 5 * 60_000;

function deviceIos(): boolean {
  return typeof navigator !== "undefined" && isIosLike(navigator.userAgent, navigator.platform, navigator.maxTouchPoints);
}

function canShareFile(file: File): boolean {
  return typeof navigator !== "undefined" && typeof navigator.share === "function" &&
    typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
}

function anchorDownload(url: string, name: string, revokeAfter = false) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    if (revokeAfter) URL.revokeObjectURL(url);
  }, 4000);
}

/** Save an in-memory blob. On iOS this opens the share sheet (Save Image / Save to Files). */
export async function saveBlob(blob: Blob, filename: string): Promise<SaveResult> {
  const mime = blob.type || mimeForName(filename);
  const name = ensureExtension(filename, mime);
  const record = (result: SaveResult) => {
    if (result === "saved" || result === "ready") {
      void import("./downloadHistory").then(({ recordDownload }) =>
        recordDownload({ name, bytes: blob.size, url: null, result }),
      ).catch(() => {});
    }
    return result;
  };
  const typed = blob.type ? blob : new Blob([blob], { type: mime });
  if (deviceIos()) {
    const file = new File([typed], name, { type: mime });
    if (canShareFile(file)) {
      try {
        await navigator.share({ files: [file], title: name });
        return record("saved");
      } catch (error) {
        const errName = (error as Error)?.name;
        if (errName === "AbortError") return "cancelled";
        if (errName === "NotAllowedError") {
          cache.set(name, { blob: typed, name, at: Date.now() });
          return record("ready");
        }
        // fall through to anchor attempt
      }
    }
  }
  anchorDownload(URL.createObjectURL(typed), name, true);
  return record("saved");
}

/**
 * Save a remote file (chat attachment, music file, cover…). Fetches the bytes
 * so iOS can share them; falls back to opening the URL when fetch is blocked.
 */
export async function saveUrl(url: string, filename: string): Promise<SaveResult> {
  const name = ensureExtension(filename, mimeForName(filename));
  const hit = cache.get(name);
  if (hit && Date.now() - hit.at < CACHE_MS) {
    cache.delete(name);
    return saveBlob(hit.blob, hit.name);
  }
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(String(res.status));
    const blob = await res.blob();
    const strategy = saveStrategy({
      ios: deviceIos(),
      canShareFiles: true,
      bytes: blob.size,
      hasUrl: true,
    });
    if (strategy === "open") {
      window.open(url, "_blank", "noopener");
      void import("./downloadHistory").then(({ recordDownload }) =>
        recordDownload({ name, bytes: blob.size, url, result: "opened" }),
      ).catch(() => {});
      return "opened";
    }
    const result = await saveBlob(blob, name);
    if (result === "ready") cache.set(name, { blob, name, at: Date.now() });
    return result;
  } catch {
    // CORS / network: open it so the user can long-press → Save (iOS) or download.
    const opened = window.open(url, "_blank", "noopener");
    if (!opened) anchorDownload(url, name);
    return "opened";
  }
}

/** User-facing toast text for a save result. */
export function saveResultMessage(result: SaveResult, isImage = false): string {
  switch (result) {
    case "saved": return isImage ? "Saved — pick Save Image for Photos" : "Saved";
    case "ready": return "File ready — tap Save once more";
    case "opened": return "Opened — long-press to save";
    case "cancelled": return "Save cancelled";
  }
}
