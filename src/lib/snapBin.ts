"use client";

// Deleting snaps (1.111.0): they go to Nexus Drive's trash and can come back for thirty days. Until now the gallery deleted for
// good, at a single tap. One place for the gallery, the camera and the bin, so they all do the same thing.

import { clearOverdueTrash, listVaultFolder, removeVaultMany, setVaultTrashedMany, trashSupported, type VaultFile } from "@/lib/protect";
import { recordLocalActivity } from "@/lib/driveActivity";
import { SNAP_FOLDER } from "@/lib/snap";
import { dropThumbs } from "@/lib/snapThumbs";

export const listSnaps = (): Promise<VaultFile[]> => listVaultFolder(SNAP_FOLDER);
export const latestSnap = async (): Promise<VaultFile | null> => (await listVaultFolder(SNAP_FOLDER, false, 1))[0] ?? null;
export const listSnapBin = async (): Promise<VaultFile[]> => clearOverdueTrash(await listVaultFolder(SNAP_FOLDER, true));

/** Into the bin where there is one, for good where there isn't. `done` is false, and nothing is gone, when it didn't work. */
export async function deleteSnaps(files: readonly VaultFile[]): Promise<{ done: boolean; canUndo: boolean }> {
  if (await trashSupported()) {
    const done = await setVaultTrashedMany(files, true);
    if (done) for (const f of files) recordLocalActivity("trash", f.name);
    return { done, canUndo: true };
  }
  return { done: await deleteSnapsForGood(files), canUndo: false };
}

export async function restoreSnaps(files: readonly VaultFile[]): Promise<boolean> {
  const done = await setVaultTrashedMany(files, false);
  if (done) for (const f of files) recordLocalActivity("restore", f.name);
  return done;
}

export async function deleteSnapsForGood(files: readonly VaultFile[]): Promise<boolean> {
  const done = await removeVaultMany([...files]);
  if (done) void dropThumbs(files.map((f) => f.id));
  return done;
}
