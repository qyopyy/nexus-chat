/**
 * Drive cover art (1.57.0) — covers for audio files in Nexus Drive.
 *
 * Storage choice: `vault_files` has no metadata/JSON column, and this batch
 * ships without a migration, so a cover is stored as a SIDECAR FILE in a
 * hidden Drive folder named ".covers", its file name keyed by the audio
 * file's id:  .covers/<audio-file-id>.cover.jpg
 * Both Drive surfaces (Studio Vault + the Drive app) hide the ".covers"
 * folder from lists, folder trees and counts, and resolve covers through
 * `buildCoverMap`. Deleting the audio file deletes its sidecar too (the
 * surfaces wire that in); renaming/moving the audio file never breaks the
 * link because it is keyed by id, not by name.
 */
import { cleanFolder } from "./driveFolders.ts";
import type { VaultFile } from "./protect.ts";

export const COVERS_FOLDER = ".covers";

/** `<file-id>.cover.jpg` — the sidecar's file name inside ".covers". */
export function coverNameFor(fileId: string): string {
  return `${fileId}.cover.jpg`;
}

const COVER_NAME = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.cover\.(?:jpe?g|png|webp)$/i;

/** The audio file id a sidecar belongs to, or null when the name isn't a cover name. */
export function coverTargetId(name: string): string | null {
  const m = COVER_NAME.exec(name.trim());
  return m ? m[1]!.toLowerCase() : null;
}

type Fileish = Pick<VaultFile, "folder" | "name">;

/** True for the cover sidecar files themselves. */
export function isCoverFile(f: Fileish): boolean {
  return cleanFolder(f.folder || "") === COVERS_FOLDER && coverTargetId(f.name) !== null;
}

/** Files that must never appear in Drive lists (the cover sidecars, the
 *  Private Vault's opaque encrypted blobs — folder ".vault", 1.69.0 — and
 *  archived file versions under ".versions/<fileId>", 1.72.0). */
export function isHiddenDriveFile(f: Fileish): boolean {
  const folder = cleanFolder(f.folder || "");
  return folder === COVERS_FOLDER || folder === ".vault" || folder === ".versions" || folder.startsWith(".versions/");
}

/** audio file id → its cover sidecar row. */
export function buildCoverMap(files: VaultFile[]): Map<string, VaultFile> {
  const map = new Map<string, VaultFile>();
  for (const f of files) {
    if (!isCoverFile(f)) continue;
    const id = coverTargetId(f.name);
    if (id && !map.has(id)) map.set(id, f);
  }
  return map;
}

/** Downscale + square-crop an image to a 640×640 JPEG cover. */
export async function prepareCoverImage(image: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(image).catch(() => null);
  if (!bmp) return image;
  const size = 640;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return image;
  const scale = Math.max(size / bmp.width, size / bmp.height);
  const w = bmp.width * scale;
  const h = bmp.height * scale;
  ctx.drawImage(bmp, (size - w) / 2, (size - h) / 2, w, h);
  bmp.close();
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? image), "image/jpeg", 0.85));
}

/** The upload-ready cover file for a target (prepared image + sidecar name). */
export function coverUploadFile(target: VaultFile, prepared: Blob): File {
  return new File([prepared], coverNameFor(target.id), { type: "image/jpeg" });
}
