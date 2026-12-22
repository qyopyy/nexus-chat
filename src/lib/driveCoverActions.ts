"use client";

/** Client actions for Drive cover art (1.57.0) — see driveCovers.ts for the storage design. */
import { removeVault, uploadVault, vaultUrl, type VaultFile } from "./protect";
import { COVERS_FOLDER, coverUploadFile, prepareCoverImage } from "./driveCovers";

/** Signed URL for a cover sidecar (display use). */
export const coverUrl = (cover: VaultFile) => vaultUrl(cover);

/**
 * Attach (or replace) the cover of an audio file. `image` may be a picked
 * file or a blob fetched from another Drive image. Returns the new sidecar.
 */
export async function setFileCover(target: VaultFile, image: Blob, currentCover?: VaultFile | null): Promise<VaultFile> {
  const prepared = await prepareCoverImage(image);
  const row = await uploadVault(coverUploadFile(target, prepared), COVERS_FOLDER, undefined, {
    kind: "artwork",
    title: `Cover — ${target.title?.trim() || target.name}`,
  });
  if (currentCover && currentCover.id !== row.id) await removeVault(currentCover).catch(() => false);
  return row;
}

/** Remove a file's cover sidecar. */
export async function removeFileCover(cover: VaultFile): Promise<boolean> {
  return removeVault(cover);
}

/** Delete the cover sidecar that belongs to an audio file, if it has one. */
export async function deleteCoverFor(targetId: string, covers: Map<string, VaultFile>): Promise<void> {
  const cover = covers.get(targetId);
  if (cover) await removeVault(cover).catch(() => false);
}
