"use client";

/** Compress media until it fits the live Storage object cap. Files already under the cap stay as they are. */

import { LIVE_STORAGE_OBJECT_MAX, storageCapMessage } from "./storageLimit";
import {
  AUDIO_FIT_BITRATES,
  IMAGE_FIT_STEPS,
  VIDEO_FIT_STEPS,
  fitKind,
  fittedName,
  needsStorageFit,
} from "./storageFitPlan";

export type FittedUpload = {
  file: File;
  name: string;
  contentType: string;
  compressed: boolean;
  originalSize: number;
};

function asFile(blob: Blob, name: string, type: string) {
  return blob instanceof File && blob.name === name ? blob : new File([blob], name, { type: type || blob.type || "application/octet-stream" });
}

async function fitAudio(file: File, cap: number, hd: boolean): Promise<File | null> {
  const { processChatAudio } = await import("./attachAudio");
  const bitrates = hd ? AUDIO_FIT_BITRATES : AUDIO_FIT_BITRATES.filter((b) => b <= 192_000);
  let best: File | null = null;
  for (const bitrate of bitrates) {
    const out = await processChatAudio(file, { compress: true, bitrate });
    if (out.size > 0 && (!best || out.size < best.size)) best = out;
    if (out.size > 0 && out.size <= cap) return out;
  }
  return best && best.size < file.size ? best : null;
}

async function fitVideo(file: File, cap: number): Promise<File | null> {
  const { compressVideo } = await import("./compressMedia");
  let best: File | null = null;
  for (const step of VIDEO_FIT_STEPS) {
    const out = await compressVideo(file, { ...step, force: true, fitStorage: true });
    if (out.skipped || out.blob.size <= 0) continue;
    const next = asFile(out.blob, fittedName(file.name, out.ext || "mp4"), out.mime || "video/mp4");
    if (!best || next.size < best.size) best = next;
    if (next.size <= cap) return next;
  }
  return best && best.size < file.size ? best : null;
}

async function fitImage(file: File, cap: number): Promise<File | null> {
  const { compressImage } = await import("./compressMedia");
  let best: File | null = null;
  for (const step of IMAGE_FIT_STEPS) {
    const { blob } = await compressImage(file, step.maxEdge, step.quality);
    if (blob.size <= 0) continue;
    const jpeg = (blob.type || "").includes("jpeg");
    const next = asFile(blob, jpeg ? fittedName(file.name, "jpg") : file.name, blob.type || "image/jpeg");
    if (!best || next.size < best.size) best = next;
    if (next.size <= cap) return next;
  }
  return best && best.size < file.size ? best : null;
}

/**
 * Return a file that can be stored as one Storage object.
 * Media over the live cap is re-encoded, stepping quality down until it fits.
 * Shield originals are not passed through here — those stay intact and are stored as vault parts.
 */
export async function fitFileForStorage(file: File, opts: { hd?: boolean; cap?: number } = {}): Promise<FittedUpload> {
  const cap = opts.cap ?? LIVE_STORAGE_OBJECT_MAX;
  const name = file.name || "file";
  const contentType = file.type || "application/octet-stream";
  if (!needsStorageFit(file.size, cap)) {
    return { file, name, contentType, compressed: false, originalSize: file.size };
  }

  const kind = fitKind(name, contentType);
  let fitted: File | null = null;
  try {
    if (kind === "audio") fitted = await fitAudio(file, cap, !!opts.hd);
    else if (kind === "video") fitted = await fitVideo(file, cap);
    else if (kind === "image") fitted = await fitImage(file, cap);
  } catch {
    fitted = null;
  }

  if (!fitted || fitted.size > cap) {
    throw new Error(storageCapMessage(file.size, cap));
  }
  return {
    file: fitted,
    name: fitted.name || name,
    contentType: fitted.type || contentType,
    compressed: true,
    originalSize: file.size,
  };
}
