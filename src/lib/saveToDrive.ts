import { parseStorageUrl, signedUrl } from "./storage";
import { dedupeName } from "./uploadQueue";
import { beginUploadBusy } from "./updateGate";
import { cleanFolder, sameFolder } from "./driveFolders";
import { guessVaultKind, listVault, uploadVault, type VaultFile } from "./protect";

/**
 * "Save to Drive" for photos (chat attachments, Gram/profile media shown in
 * the shared viewer). Nothing is fetched until the user taps — the source is
 * resolved (signed if it's a private storage ref) and downloaded inside the
 * save call only, so Data Saver is respected.
 *
 * Folders in Drive are virtual (a string on each file), so the default
 * "Photos" folder is created simply by saving into it — no schema support
 * needed.
 */
export const PHOTOS_FOLDER = "Photos";

export type PhotoSource = {
  /** a stored attachment reference (storage URL / path) — resolved to a signed URL on save */
  ref?: string | null;
  /** an already-viewable URL (public or signed) */
  url?: string | null;
  /** preferred file name */
  name?: string | null;
};

const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/avif": ".avif",
  "image/svg+xml": ".svg",
  "image/heic": ".heic",
  "image/heif": ".heif",
};

/** Distinct existing Drive folders, sorted, root excluded. */
export function driveFolderNames(files: readonly VaultFile[]): string[] {
  return [...new Set(files.map((f) => cleanFolder(f.folder)).filter(Boolean))].sort();
}

/** A safe file name with an extension matching the actual bytes. */
export function photoFileName(preferred: string | null | undefined, mime: string, urlTail?: string | null): string {
  let name = (preferred ?? "").split(/[\\/]/).pop()?.trim() || "";
  if (!name && urlTail) name = urlTail.split(/[\\/]/).pop()?.split(/[?#]/)[0]?.trim() ?? "";
  if (!name) name = "photo";
  name = name.replace(/[^\w.\- ()]+/g, "_").slice(0, 160) || "photo";
  if (!/\.[a-z0-9]{2,5}$/i.test(name)) {
    const ext = EXT_BY_MIME[mime] ?? (mime.startsWith("image/") ? `.${mime.slice(6).replace(/[^a-z0-9]/gi, "") || "img"}` : ".jpg");
    name += ext;
  }
  return name;
}

/**
 * Fetch the photo and upload it into `folder` in the caller's Drive.
 * Duplicate names in that folder get the queue's " (1)" suffix. The whole
 * save holds the Gentle Updates upload-busy state.
 */
export async function savePhotoToDrive(source: PhotoSource, folder: string, onProgress?: (p: number) => void): Promise<VaultFile> {
  let url = source.url ?? null;
  if (!url && source.ref) {
    url = parseStorageUrl(source.ref) ? await signedUrl(source.ref) : source.ref;
  }
  if (!url) throw new Error("Couldn't resolve that photo — it may have expired.");

  const end = beginUploadBusy();
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Couldn't download the photo (HTTP ${res.status}).`);
    const blob = await res.blob();
    if (!blob.size) throw new Error("That photo came back empty.");
    const mime = blob.type || "image/jpeg";
    const name = photoFileName(source.name, mime, url);

    const existing = await listVault();
    const target = cleanFolder(folder);
    const taken = new Set(existing.filter((f) => sameFolder(f.folder, target)).map((f) => f.name));
    const finalName = dedupeName(name, taken);

    const file = new File([blob], finalName, { type: mime });
    return await uploadVault(file, target, onProgress, {
      kind: guessVaultKind(file),
      title: finalName.replace(/\.[^.]+$/, "").slice(0, 200),
    });
  } finally {
    end();
  }
}
