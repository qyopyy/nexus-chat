/**
 * Drive auto-sort (1.56.0) — classify an upload by MIME type + extension
 * (+ the vault kind hint) and route it into a canonical top-level folder:
 *
 *   audio            → "Music"
 *   stem exports     → "Stems"   (kind "stem", a "stems" folder in the
 *                                  dropped path, or an explicit stem marker
 *                                  in the file name on audio/archives)
 *   images           → "Photos"  (the canonical name — PHOTOS_FOLDER in
 *                                  saveToDrive.ts; Snap's save-to-Drive and
 *                                  the photo presets already use it)
 *   video            → "Media"
 *   documents/files  → "Docs"    (pdf, office docs, text, ebooks, archives)
 *   anything else    → null      (stays wherever it was headed)
 *
 * The folder names match the Studio Drive filter chips (Music / Stems /
 * Media / Docs) plus "Photos" for images. Pure logic only — the Drive
 * surfaces (Studio Vault, Drive app) and their upload queues wire it in.
 */
import { cleanFolder, playableKind } from "./driveFolders.ts";

export const AUTO_FOLDER = {
  music: "Music",
  stems: "Stems",
  photos: "Photos",
  media: "Media",
  docs: "Docs",
} as const;
export type AutoFolder = (typeof AUTO_FOLDER)[keyof typeof AUTO_FOLDER];

export type ClassifyInput = {
  name: string;
  mime?: string | null;
  /** vault kind hint ("stem", "contract", "video", …) when the uploader knows it */
  kind?: string | null;
  /** relative path of a dropped/uploaded folder ("Album/Stems/kick.wav") */
  relPath?: string | null;
};

const DOC_EXT = /\.(pdf|docx?|txt|md|markdown|rtf|odt|csv|tsv|xlsx?|ods|pptx?|odp|epub|zip|rar|7z|tar|tgz|gz|bz2|xz)$/i;
const DOC_MIME =
  /^(application\/pdf|application\/zip|application\/x-7z-compressed|application\/x-rar-compressed|application\/vnd\.rar|application\/x-tar|application\/gzip|application\/x-bzip2|application\/msword|application\/vnd\.openxmlformats-officedocument\.|application\/vnd\.oasis\.opendocument\.|application\/vnd\.ms-|text\/)/i;
/** Explicit stem markers in a file name: "Song (Stems)", "track_stems", "[stem] kick.wav", "vox - STEM". */
const STEM_NAME = /(^|[_\-.\s(\[])stems?([_\-.\s)\]]|$)/i;

const isArchive = (name: string, mime?: string | null) =>
  /\.(zip|rar|7z|tar|tgz|gz|bz2|xz)$/i.test(name) || /zip|7z|rar|tar|gzip|bzip/i.test(mime ?? "");

function hasStemsSegment(relPath?: string | null): boolean {
  if (!relPath) return false;
  return cleanFolder(relPath)
    .split("/")
    .some((seg) => /^stems?$/i.test(seg));
}

/**
 * The folder an upload belongs in, or null when Drive can't tell
 * (the file then stays in the folder it was aimed at).
 */
export function classifyUpload(input: ClassifyInput): AutoFolder | null {
  const name = input.name || "";
  const mime = input.mime ?? "";
  const kind = (input.kind ?? "").toLowerCase();
  const play = playableKind(name, mime || null);
  const audio = play === "audio";
  const archive = isArchive(name, mime);

  // 1. Stems win over Music: an explicit stem tag, a stems folder in the
  //    dropped path, or a clear stem marker on audio / a stem archive.
  if (kind === "stem") return AUTO_FOLDER.stems;
  if (hasStemsSegment(input.relPath)) return AUTO_FOLDER.stems;
  if ((audio || archive) && STEM_NAME.test(name)) return AUTO_FOLDER.stems;

  // 2. Contracts and paperwork are Docs even before the generic doc check.
  if (kind === "contract") return AUTO_FOLDER.docs;

  // 3. By media kind (MIME first via playableKind, extension as backup).
  if (audio) return AUTO_FOLDER.music;
  if (play === "image") return AUTO_FOLDER.photos;
  if (play === "video" || kind === "video") return AUTO_FOLDER.media;
  if (play === "pdf") return AUTO_FOLDER.docs;

  // 4. Documents and archives.
  if (DOC_EXT.test(name) || DOC_MIME.test(mime)) return AUTO_FOLDER.docs;

  return null;
}

/**
 * Where an upload should actually land.
 * - A non-root target folder is an explicit choice (the user is browsing
 *   inside a folder, or dropped a folder tree whose structure is kept):
 *   it always wins and is returned untouched.
 * - At the root, auto-sort routes by type when it's on; when it's off —
 *   or the type is unknown — the file stays at the root.
 */
export function routeUploadFolder(input: ClassifyInput, opts: { targetFolder: string; autoSort: boolean }): string {
  const target = cleanFolder(opts.targetFolder || "");
  if (target) return target;
  if (!opts.autoSort) return "";
  return classifyUpload(input) ?? "";
}

// ---------------------------------------------------------------- sort existing

export type SortableFile = { id: string; name: string; mime?: string | null; kind?: string | null; folder: string };
export type SortMove = { id: string; name: string; from: string; to: AutoFolder };

/**
 * Proposed moves for the "Sort existing files" action: only files sitting
 * at the Drive root are proposed (files already in a folder were put there
 * deliberately). Moves are metadata-only — the caller just rewrites the
 * folder string, no bytes move.
 */
export function planRootSort(files: SortableFile[]): SortMove[] {
  const out: SortMove[] = [];
  for (const f of files) {
    if (cleanFolder(f.folder || "") !== "") continue;
    const to = classifyUpload({ name: f.name, mime: f.mime, kind: f.kind });
    if (to) out.push({ id: f.id, name: f.name, from: "", to });
  }
  return out.sort((a, b) => a.to.localeCompare(b.to) || a.name.localeCompare(b.name));
}

/** Group a finished batch by destination folder for the summary toast. */
export function folderSummary(entries: { folder: string }[]): { folder: string; label: string; count: number }[] {
  const map = new Map<string, number>();
  for (const e of entries) {
    const f = cleanFolder(e.folder || "");
    map.set(f, (map.get(f) ?? 0) + 1);
  }
  return [...map.entries()]
    .map(([folder, count]) => ({ folder, label: folder || "Drive root", count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/** "3 → Music · 2 → Photos · 1 → Drive root" */
export function folderSummaryText(entries: { folder: string }[]): string {
  return folderSummary(entries)
    .map((g) => `${g.count} → ${g.label}`)
    .join(" · ");
}
