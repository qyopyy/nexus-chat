/**
 * Acetate per-file upload limits — pure logic.
 *
 * WAV masters get a 100 MB per-file limit (raised in 1.37.0). The live
 * Supabase project caps a single Storage object at 50 MB (Free plan), so
 * a WAV over that cap is stored as parts plus a manifest — the same
 * scheme Shield vault originals use (see shieldVault.ts) — and the
 * player reassembles it. Other formats keep the existing fit-to-storage
 * behaviour (re-encode only above the object cap).
 */

import { LIVE_STORAGE_OBJECT_MAX } from "./storageLimit.ts";
import { planVaultUpload, type VaultPlan } from "./shieldVault.ts";

export const ACETATE_WAV_MAX_BYTES = 100 * 1024 * 1024;

export const isWavFile = (name: string, type?: string | null): boolean =>
  /\.wav$/i.test(name) || /audio\/(wav|x-wav|wave)/i.test(type ?? "");

export function wavLimitMessage(size: number): string {
  const mb = (size / (1024 * 1024)).toFixed(size >= 10 * 1024 * 1024 ? 0 : 1);
  return `That WAV is ${mb} MB. WAV files can be up to 100 MB in Acetate — bounce a shorter cut or split it, or upload an MP3/FLAC instead.`;
}

/** Client-side gate run before any bytes move. Returns an error message, or null when the file may proceed. */
export function acetateUploadGate(file: { name: string; size: number; type?: string | null }): string | null {
  if (!Number.isFinite(file.size) || file.size <= 0) return "That file is empty.";
  if (isWavFile(file.name, file.type) && file.size > ACETATE_WAV_MAX_BYTES) return wavLimitMessage(file.size);
  return null;
}

/** True when a WAV must go up as parts + manifest instead of one object. */
export const wavNeedsParts = (file: { name: string; size: number; type?: string | null }): boolean =>
  isWavFile(file.name, file.type) && file.size > LIVE_STORAGE_OBJECT_MAX;

/** Parts plan for a big WAV stored under the reserved base path. */
export function wavPartsPlan(basePath: string, size: number): VaultPlan {
  return planVaultUpload(basePath, size);
}
