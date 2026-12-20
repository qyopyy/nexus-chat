"use client";

/** Shrink a chat attachment that is over the live Storage object cap. */

import { LIVE_STORAGE_OBJECT_MAX, overLiveStorageCap } from "./storageLimit";
import { fitFileForStorage } from "./storageFit";

export type FittedChatUpload = { file: File; name: string; contentType: string };

/** Re-encode audio, video, or a still image when the prepared chat file is over the live cap. */
export async function shrinkChatAttachment(file: File, opts: { hd: boolean; name: string; contentType: string }): Promise<FittedChatUpload | null> {
  if (!overLiveStorageCap(file.size)) return null;
  const named = file.name === opts.name ? file : new File([file], opts.name || file.name || "file", { type: opts.contentType || file.type || "application/octet-stream" });
  const fitted = await fitFileForStorage(named, { hd: opts.hd });
  return { file: fitted.file, name: fitted.name, contentType: fitted.contentType };
}

export { LIVE_STORAGE_OBJECT_MAX };
