/**
 * Metadata / ISRC Sheet Generator (slate 2026-12-23) — distributor-ready
 * track metadata: validated ISRC (CC-XXX-YY-NNNNN) and UPC, a plain-text
 * sheet and a one-row-per-track CSV that DistroKid/TuneCore-style
 * spreadsheets accept. Device-local.
 */

export type TrackMetadata = {
  id: string;
  title: string;
  version: string; // e.g. "Radio Edit", "" for original
  primaryArtist: string;
  featuredArtists: string;
  isrc: string;
  upc: string;
  genre: string;
  subGenre: string;
  releaseDate: string; // yyyy-mm-dd
  label: string;
  copyrightP: string;
  copyrightC: string;
  writers: string; // comma separated
  producers: string;
  pro: string; // writer PRO affiliation, free text
  explicit: boolean;
  language: string;
  updatedAt: number;
};

let seq = 0;
export function metaId(): string {
  seq += 1;
  return `md${Date.now().toString(36)}${seq.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export function emptyTrack(): TrackMetadata {
  return {
    id: metaId(),
    title: "",
    version: "",
    primaryArtist: "",
    featuredArtists: "",
    isrc: "",
    upc: "",
    genre: "",
    subGenre: "",
    releaseDate: "",
    label: "",
    copyrightP: "",
    copyrightC: "",
    writers: "",
    producers: "",
    pro: "",
    explicit: false,
    language: "en",
    updatedAt: Date.now(),
  };
}

/* ── ISRC ───────────────────────────────────────────────────────────── */

/** Normalise an ISRC: strip separators, uppercase. "hu-a25-26-00001" → "HUA252600001". */
export function normalizeIsrc(raw: string): string {
  return raw.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

/**
 * Validate an ISRC in compact (12-char) form: 2-letter country, 3-char
 * alphanumeric registrant, 2-digit year, 5-digit designation.
 */
export function validateIsrc(raw: string): { ok: boolean; normalized: string; message: string } {
  const n = normalizeIsrc(raw);
  if (!n) return { ok: false, normalized: n, message: "No ISRC entered" };
  if (n.length !== 12) return { ok: false, normalized: n, message: `ISRC must be 12 characters (CC-XXX-YY-NNNNN) — got ${n.length}` };
  if (!/^[A-Z]{2}/.test(n)) return { ok: false, normalized: n, message: "Country code must be 2 letters (e.g. HU, US, GB)" };
  if (!/^[A-Z0-9]{3}$/.test(n.slice(2, 5))) return { ok: false, normalized: n, message: "Registrant code must be 3 letters/digits" };
  if (!/^\d{2}$/.test(n.slice(5, 7))) return { ok: false, normalized: n, message: "Year must be 2 digits" };
  if (!/^\d{5}$/.test(n.slice(7))) return { ok: false, normalized: n, message: "Designation code must be 5 digits" };
  return { ok: true, normalized: n, message: "Valid ISRC" };
}

/** Pretty-print an ISRC as CC-XXX-YY-NNNNN (compact input tolerated). */
export function formatIsrc(raw: string): string {
  const n = normalizeIsrc(raw);
  if (n.length !== 12) return raw;
  return `${n.slice(0, 2)}-${n.slice(2, 5)}-${n.slice(5, 7)}-${n.slice(7)}`;
}

/* ── UPC ────────────────────────────────────────────────────────────── */

export function validateUpc(raw: string): { ok: boolean; message: string } {
  const n = raw.replace(/\D/g, "");
  if (!n) return { ok: false, message: "No UPC entered" };
  if (n.length !== 12 && n.length !== 13) return { ok: false, message: `UPC/EAN must be 12 or 13 digits — got ${n.length}` };
  // Check digit: for both UPC-A (12) and EAN-13, weight 3,1,3,1… from the right of the body.
  const body = n.slice(0, -1);
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    const digit = Number(body[body.length - 1 - i]);
    sum += digit * (i % 2 === 0 ? 3 : 1);
  }
  const check = (10 - (sum % 10)) % 10;
  if (check !== Number(n[n.length - 1])) return { ok: false, message: "Check digit doesn't match — likely a typo" };
  return { ok: true, message: "Valid UPC/EAN" };
}

/* ── Validation + exports ───────────────────────────────────────────── */

export function validateTrack(t: TrackMetadata): string[] {
  const issues: string[] = [];
  if (!t.title.trim()) issues.push("Add the track title");
  if (!t.primaryArtist.trim()) issues.push("Add the primary artist");
  if (t.isrc && !validateIsrc(t.isrc).ok) issues.push(`ISRC: ${validateIsrc(t.isrc).message}`);
  if (!t.isrc) issues.push("No ISRC — most distributors will assign one if left blank");
  if (t.upc && !validateUpc(t.upc).ok) issues.push(`UPC: ${validateUpc(t.upc).message}`);
  if (t.releaseDate && !/^\d{4}-\d{2}-\d{2}$/.test(t.releaseDate)) issues.push("Release date must be yyyy-mm-dd");
  if (!t.genre.trim()) issues.push("Add a primary genre");
  if (!t.writers.trim()) issues.push("Add at least one writer/composer");
  return issues;
}

const esc = (s: string) => s.replace(/[\r\n]+/g, " ").trim();

export function trackToText(t: TrackMetadata): string {
  const lines = [
    `METADATA SHEET — ${esc(t.title) || "Untitled"}${t.version ? ` (${esc(t.version)})` : ""}`,
    `Primary artist: ${esc(t.primaryArtist) || "—"}`,
    ...(t.featuredArtists.trim() ? [`Featured: ${esc(t.featuredArtists)}`] : []),
    `ISRC: ${t.isrc ? formatIsrc(t.isrc) : "— (distributor to assign)"}`,
    `UPC/EAN: ${esc(t.upc) || "—"}`,
    `Genre: ${esc(t.genre) || "—"}${t.subGenre ? ` / ${esc(t.subGenre)}` : ""}`,
    `Release date: ${t.releaseDate || "—"}`,
    `Label: ${esc(t.label) || "—"}`,
    `℗ ${esc(t.copyrightP) || "—"}`,
    `© ${esc(t.copyrightC) || "—"}`,
    `Writers: ${esc(t.writers) || "—"}${t.pro ? ` (PRO: ${esc(t.pro)})` : ""}`,
    `Producers: ${esc(t.producers) || "—"}`,
    `Explicit: ${t.explicit ? "Yes" : "No"} · Language: ${esc(t.language) || "—"}`,
  ];
  return lines.join("\n");
}

const CSV_HEAD = ["Title", "Version", "Primary Artist", "Featured Artists", "ISRC", "UPC", "Genre", "Subgenre", "Release Date", "Label", "P Copyright", "C Copyright", "Writers", "Producers", "PRO", "Explicit", "Language"];

export function tracksToCsv(tracks: readonly TrackMetadata[]): string {
  const q = (s: string) => `"${String(s).replace(/"/g, '""')}"`;
  const rows = [
    CSV_HEAD.map(q).join(","),
    ...tracks.map((t) =>
      [t.title, t.version, t.primaryArtist, t.featuredArtists, t.isrc ? formatIsrc(t.isrc) : "", t.upc, t.genre, t.subGenre, t.releaseDate, t.label, t.copyrightP, t.copyrightC, t.writers, t.producers, t.pro, t.explicit ? "Yes" : "No", t.language]
        .map(q)
        .join(","),
    ),
  ];
  return rows.join("\n");
}

const KEY = "nexus.metadataSheets.v1";

export function loadTracks(): TrackMetadata[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as TrackMetadata[];
    return Array.isArray(arr) ? arr.filter((t) => t && typeof t.id === "string") : [];
  } catch {
    return [];
  }
}

export function saveTracks(tracks: TrackMetadata[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(tracks.slice(0, 100)));
  } catch {
    /* storage full/blocked */
  }
}
