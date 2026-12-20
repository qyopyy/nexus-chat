/** Planning helpers for fitting an upload under the live Storage object cap. */

import { LIVE_STORAGE_OBJECT_MAX, overLiveStorageCap } from "./storageLimit.ts";

export type FitKind = "audio" | "video" | "image" | "other";

export const AUDIO_FIT_BITRATES = [320_000, 192_000, 128_000, 96_000, 64_000] as const;

export const VIDEO_FIT_STEPS = [
  { maxEdge: 1920, maxFps: 60 },
  { maxEdge: 1280, maxFps: 30 },
  { maxEdge: 854, maxFps: 30 },
  { maxEdge: 640, maxFps: 24 },
] as const;

export const IMAGE_FIT_STEPS = [
  { maxEdge: 2560, quality: 0.86 },
  { maxEdge: 1920, quality: 0.8 },
  { maxEdge: 1280, quality: 0.72 },
  { maxEdge: 960, quality: 0.64 },
] as const;

export function needsStorageFit(size: number, cap = LIVE_STORAGE_OBJECT_MAX): boolean {
  return overLiveStorageCap(size, cap);
}

export function fitKind(name: string, type: string): FitKind {
  const n = name.toLowerCase();
  const t = (type || "").toLowerCase();
  if (t.startsWith("audio/") || /\.(wav|mp3|aac|m4a|ogg|opus|flac|aiff?|weba)$/i.test(n)) return "audio";
  if (t.startsWith("video/") || /\.(mp4|mov|m4v|qt|webm|mkv|hevc)$/i.test(n)) return "video";
  if ((t.startsWith("image/") && !t.includes("gif")) || /\.(jpe?g|png|webp|heic|heif|avif)$/i.test(n)) return "image";
  return "other";
}

export function fittedName(name: string, ext: string): string {
  const base = (name || "file").replace(/\.[^.]+$/, "") || "file";
  return `${base}.${ext.replace(/^\./, "")}`;
}
