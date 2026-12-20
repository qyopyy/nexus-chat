"use client";

/** Shrink a chat attachment that is over the live Storage object cap. */

import { LIVE_STORAGE_OBJECT_MAX, overLiveStorageCap } from "./storageLimit";

export type FittedChatUpload = { file: File; name: string; contentType: string };

function asFile(blob: Blob, name: string, type: string) {
  return blob instanceof File && blob.name === name ? blob : new File([blob], name, { type: type || blob.type || "application/octet-stream" });
}

/** Re-encode audio, video, or a still image when the prepared chat file is over the live cap. */
export async function shrinkChatAttachment(file: File, opts: { hd: boolean; name: string; contentType: string }): Promise<FittedChatUpload | null> {
  if (!overLiveStorageCap(file.size)) return null;
  const name = opts.name || file.name || "file";
  const type = opts.contentType || file.type || "";

  try {
    if (/^audio\//.test(type) || /\.(wav|mp3|aac|m4a|ogg|opus|flac|aiff?)$/i.test(name)) {
      const { processChatAudio } = await import("./attachAudio");
      const out = await processChatAudio(file, { compress: true, bitrate: opts.hd ? 320_000 : 96_000 });
      if (out.size > 0 && out.size < file.size) {
        const nextName = out.name.replace(/[^\w.\-]+/g, "_");
        return { file: out, name: nextName, contentType: out.type || "audio/mp4" };
      }
    } else if (/^video\//.test(type) || /\.(mp4|mov|m4v|qt|webm|mkv|hevc)$/i.test(name)) {
      const { compressVideo, ensureMp4, FULL_HD_60 } = await import("./compressMedia");
      const prepared = await ensureMp4(file);
      const source = prepared !== file ? prepared : file;
      const out = await compressVideo(source, opts.hd ? { maxEdge: 1920, maxFps: 60 } : { ...FULL_HD_60, maxEdge: 1280 });
      const blob = !out.skipped && out.blob.size > 0 ? out.blob : source;
      if (blob.size > 0 && blob.size < file.size) {
        const nextName = name.replace(/\.[^.]+$/, "") + "." + (out.ext || "mp4");
        return { file: asFile(blob, nextName, out.mime || "video/mp4"), name: nextName, contentType: out.mime || "video/mp4" };
      }
    } else if (/^image\//.test(type) || /\.(jpe?g|png|webp|heic|heif|avif)$/i.test(name)) {
      if (/gif$/i.test(type) || /\.gif$/i.test(name)) return null;
      const { compressImage } = await import("./compressMedia");
      const { blob } = await compressImage(file, opts.hd ? 2560 : 1600, opts.hd ? 0.86 : 0.8);
      if (blob.size > 0 && blob.size < file.size) {
        const nextName = /\.jpe?g$/i.test(name) || !(blob.type || "").includes("jpeg") ? name : name.replace(/\.[^.]+$/, "") + ".jpg";
        return { file: asFile(blob, nextName, blob.type || "image/jpeg"), name: nextName, contentType: blob.type || "image/jpeg" };
      }
    }
  } catch {
    return null;
  }
  return null;
}

export { LIVE_STORAGE_OBJECT_MAX };
