// Nexus Drive Trio (1.84.0): the third wave of Drive systems — file tags, a
// smart query language for search, real client-side ZIP downloads (stored
// entries, no compression library), player playback speed, a storage-growth
// forecast, folder size breakdown, batch-share link sheets, a markdown
// toolbar, CSV sort + totals, a vault passphrase strength meter, vault
// lock-on-hide, a transfer history log, jump-back-in recents, per-folder
// new-file badges, pinned searches, an offline eviction plan and a shareable
// Wrapped card. Pure logic first; thin localStorage wrappers at the bottom.
import type { VaultFile } from "./protect.ts";

// ---- 1 · file tags -----------------------------------------------------------------

export type FileTags = Record<string, string[]>;
export const MAX_TAGS_PER_FILE = 8;
export const MAX_TAGS = 60;

export function cleanFileTags(raw: unknown): FileTags {
  if (!raw || typeof raw !== "object") return {};
  const out: FileTags = {};
  let total = 0;
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(v)) continue;
    const tags: string[] = [];
    for (const t of v) {
      if (typeof t !== "string") continue;
      const clean = t.trim().toLowerCase().replace(/\s+/g, "-").slice(0, 24);
      if (clean && !tags.includes(clean)) tags.push(clean);
      if (tags.length >= MAX_TAGS_PER_FILE) break;
    }
    if (tags.length) { out[id] = tags; total += tags.length; }
    if (total > MAX_TAGS * MAX_TAGS_PER_FILE) break;
  }
  return out;
}

export function toggleFileTag(map: FileTags, fileId: string, tag: string): FileTags {
  const clean = tag.trim().toLowerCase().replace(/\s+/g, "-").slice(0, 24);
  if (!clean || !fileId) return map;
  const cur = map[fileId] ?? [];
  const next = cur.includes(clean) ? cur.filter((t) => t !== clean) : [...cur, clean].slice(0, MAX_TAGS_PER_FILE);
  const out = { ...map };
  if (next.length) out[fileId] = next;
  else delete out[fileId];
  return out;
}

export function tagCounts(map: FileTags): { tag: string; count: number }[] {
  const m = new Map<string, number>();
  for (const tags of Object.values(map)) for (const t of tags) m.set(t, (m.get(t) ?? 0) + 1);
  return [...m.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)).slice(0, MAX_TAGS);
}

export const filesWithTag = <T extends { id: string }>(files: readonly T[], map: FileTags, tag: string): T[] => files.filter((f) => (map[f.id] ?? []).includes(tag));

// ---- 2 · smart query language ---------------------------------------------------------

export type SmartKind = "audio" | "video" | "image" | "pdf" | "zip" | "text";
export type SmartQuery = { text: string; kind: SmartKind | null; minBytes: number | null; maxBytes: number | null; after: number | null; before: number | null };

export const EMPTY_SMART: SmartQuery = { text: "", kind: null, minBytes: null, maxBytes: null, after: null, before: null };

const SIZE_RE = /^([<>])(\d+(?:\.\d+)?)(kb|mb|gb)$/i;
const sizeBytes = (n: number, unit: string) => Math.round(n * (unit.toLowerCase() === "gb" ? 1073741824 : unit.toLowerCase() === "mb" ? 1048576 : 1024));

/** Parse "audio >100mb last week stems" into structured filters + free text. */
export function parseSmartQuery(q: string, now = Date.now()): SmartQuery {
  const out: SmartQuery = { ...EMPTY_SMART };
  const words: string[] = [];
  const tokens = (q ?? "").split(/\s+/).filter(Boolean);
  const lower = tokens.map((t) => t.toLowerCase());
  const joined = lower.join(" ");
  // multi-word date phrases first
  let after: number | null = null;
  if (/\blast week\b/.test(joined)) after = now - 7 * 86_400_000;
  else if (/\blast month\b/.test(joined)) after = now - 30 * 86_400_000;
  else if (/\btoday\b/.test(joined)) { const d = new Date(now); after = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }
  else if (/\byesterday\b/.test(joined)) { const d = new Date(now); after = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1).getTime(); out.before = after + 86_400_000; }
  if (after !== null) out.after = after;
  const skip = new Set<number>();
  if (after !== null) lower.forEach((t, i) => { if (["last", "week", "month", "today", "yesterday"].includes(t)) skip.add(i); });
  tokens.forEach((tok, i) => {
    if (skip.has(i)) return;
    const t = lower[i];
    const sz = SIZE_RE.exec(t);
    if (sz) {
      const bytes = sizeBytes(Number(sz[2]), sz[3]);
      if (sz[1] === ">") out.minBytes = bytes;
      else out.maxBytes = bytes;
      return;
    }
    if (t.startsWith("type:")) {
      const k = t.slice(5);
      if (k === "audio" || k === "video" || k === "image" || k === "pdf" || k === "zip" || k === "text") { out.kind = k; return; }
    }
    if (t.startsWith("after:") || t.startsWith("before:")) {
      const when = Date.parse(t.slice(t.indexOf(":") + 1));
      if (Number.isFinite(when)) {
        if (t.startsWith("after:")) out.after = when;
        else out.before = when;
        return;
      }
    }
    if ((["audio", "video", "image", "images", "pdf", "zip", "text"] as const).includes(t as never) && out.kind === null && words.length === 0) {
      out.kind = (t === "images" ? "image" : t) as SmartKind;
      return;
    }
    words.push(tok);
  });
  out.text = words.join(" ");
  return out;
}

const KIND_TEST: Record<SmartKind, (f: Pick<VaultFile, "name" | "mime">) => boolean> = {
  audio: (f) => /^audio\//i.test(f.mime ?? "") || /\.(mp3|wav|flac|aiff?|m4a|ogg|aac)$/i.test(f.name),
  video: (f) => /^video\//i.test(f.mime ?? "") || /\.(mp4|mov|mkv|webm|m4v)$/i.test(f.name),
  image: (f) => /^image\//i.test(f.mime ?? "") || /\.(png|jpe?g|webp|gif|heic|avif)$/i.test(f.name),
  pdf: (f) => /pdf/i.test(f.mime ?? "") || /\.pdf$/i.test(f.name),
  zip: (f) => /zip/i.test(f.mime ?? "") || /\.(zip|rar|7z|tar|gz)$/i.test(f.name),
  text: (f) => /^text\//i.test(f.mime ?? "") || /\.(txt|md|csv|json|log)$/i.test(f.name),
};

export function applySmartQuery<T extends Pick<VaultFile, "name" | "mime" | "bytes" | "created_at">>(files: readonly T[], q: SmartQuery): T[] {
  return files.filter((f) => {
    if (q.kind && !KIND_TEST[q.kind](f)) return false;
    if (q.minBytes !== null && f.bytes < q.minBytes) return false;
    if (q.maxBytes !== null && f.bytes > q.maxBytes) return false;
    const at = Date.parse(f.created_at);
    if (q.after !== null && at < q.after) return false;
    if (q.before !== null && at >= q.before) return false;
    if (q.text && !f.name.toLowerCase().includes(q.text.toLowerCase())) return false;
    return true;
  });
}

export const smartQueryActive = (q: SmartQuery) => q.kind !== null || q.minBytes !== null || q.maxBytes !== null || q.after !== null || q.before !== null;

// ---- 3 · stored ZIP builder (real zip, no compression) -------------------------------------

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export type ZipEntryInput = { name: string; data: Uint8Array; date?: Date };

const dosTime = (d: Date) => {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const date = (Math.max(0, d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time, date };
};

/** Build a valid ZIP archive with stored (uncompressed) entries. */
export function buildStoredZip(entries: readonly ZipEntryInput[]): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const u16 = (v: number) => new Uint8Array([v & 0xff, (v >>> 8) & 0xff]);
  const u32 = (v: number) => new Uint8Array([v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff]);
  const push = (arr: Uint8Array[], b: Uint8Array) => { arr.push(b); return b.length; };
  for (const e of entries) {
    const name = enc.encode(e.name.replace(/\\/g, "/"));
    const crc = crc32(e.data);
    const { time, date } = dosTime(e.date ?? new Date());
    const local = new Uint8Array(30);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 names
    lv.setUint16(8, 0, true); // stored
    lv.setUint16(10, time, true);
    lv.setUint16(12, date, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, e.data.length, true);
    lv.setUint32(22, e.data.length, true);
    lv.setUint16(26, name.length, true);
    offset += push(chunks, local) + push(chunks, name) + push(chunks, e.data);
    const cen = new Uint8Array(46);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, time, true);
    cv.setUint16(14, date, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, e.data.length, true);
    cv.setUint32(24, e.data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset - (30 + name.length + e.data.length), true);
    central.push(cen, name);
  }
  let centralSize = 0;
  for (const c of central) centralSize += c.length;
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  const total = offset + centralSize + 22;
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of [...chunks, ...central, end]) { out.set(c, at); at += c.length; }
  void u16; void u32;
  return out;
}

export const zipNameFor = (label: string, count: number) => `${label.replace(/[^\p{L}\p{N} _-]+/gu, "").trim().replace(/\s+/g, "-").toLowerCase() || "drive"}-${count}-files.zip`;

// ---- 4 · playback speed -----------------------------------------------------------------------

export const RATE_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
export const cleanRate = (v: unknown): number => ((RATE_STEPS as readonly number[]).includes(v as number) ? (v as number) : 1);
export const nextRate = (cur: number): number => RATE_STEPS[((RATE_STEPS as readonly number[]).indexOf(cur) + 1) % RATE_STEPS.length] ?? 1;

// ---- 5 · storage forecast --------------------------------------------------------------------------

export type UsagePoint = { day: string; used: number };
export type UsageForecast = { dailyGrowth: number; projected30: number; trend: "up" | "flat" | "down"; days: number };

/** Least-squares growth over the recorded usage snaps. */
export function usageForecast(snaps: readonly UsagePoint[], currentUsed: number): UsageForecast {
  const pts = snaps.slice(-30);
  if (pts.length < 2) return { dailyGrowth: 0, projected30: currentUsed, trend: "flat", days: pts.length };
  const xs = pts.map((_, i) => i);
  const ys = pts.map((p) => p.used);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0, den = 0;
  xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); den += (x - mx) ** 2; });
  const slope = den ? num / den : 0;
  const dailyGrowth = Math.round(slope);
  return {
    dailyGrowth,
    projected30: Math.max(0, Math.round(currentUsed + slope * 30)),
    trend: slope > 1024 ? "up" : slope < -1024 ? "down" : "flat",
    days: pts.length,
  };
}

// ---- 6 · folder breakdown ---------------------------------------------------------------------------------

export type FolderSlice = { folder: string; bytes: number; count: number; pct: number };

export function folderBreakdown(files: readonly Pick<VaultFile, "folder" | "bytes">[], limit = 6): FolderSlice[] {
  const m = new Map<string, { bytes: number; count: number }>();
  let total = 0;
  for (const f of files) {
    const top = (f.folder || "").split("/").filter(Boolean)[0] ?? "(root)";
    const e = m.get(top) ?? { bytes: 0, count: 0 };
    e.bytes += f.bytes; e.count++;
    m.set(top, e);
    total += f.bytes;
  }
  const slices = [...m.entries()].map(([folder, e]) => ({ folder, bytes: e.bytes, count: e.count, pct: total ? Math.round((e.bytes / total) * 1000) / 10 : 0 })).sort((a, b) => b.bytes - a.bytes);
  if (slices.length <= limit) return slices;
  const head = slices.slice(0, limit - 1);
  const rest = slices.slice(limit - 1);
  head.push({ folder: "Other", bytes: rest.reduce((s, x) => s + x.bytes, 0), count: rest.reduce((s, x) => s + x.count, 0), pct: total ? Math.round((rest.reduce((s, x) => s + x.bytes, 0) / total) * 1000) / 10 : 0 });
  return head;
}

// ---- 7 · batch share link sheet ------------------------------------------------------------------------------

export type ShareFormat = "plain" | "markdown" | "html";

export function shareLinksText(items: readonly { name: string; url: string }[], format: ShareFormat): string {
  if (format === "markdown") return items.map((i) => `- [${i.name}](${i.url})`).join("\n");
  if (format === "html") return items.map((i) => `<a href="${i.url}">${i.name.replace(/</g, "&lt;")}</a>`).join("<br>\n");
  return items.map((i) => `${i.name}: ${i.url}`).join("\n");
}

// ---- 8 · markdown toolbar -------------------------------------------------------------------------------------------

export type MdKind = "bold" | "italic" | "code" | "h1" | "h2" | "quote" | "link" | "list" | "codeblock";

/** Wrap/prefix the selection in a textarea; returns the new text + selection. */
export function mdTransform(text: string, start: number, end: number, kind: MdKind): { text: string; selStart: number; selEnd: number } {
  const sel = text.slice(start, end);
  const wrap = (before: string, after = before, placeholder = "text") => {
    const inner = sel || placeholder;
    const next = text.slice(0, start) + before + inner + after + text.slice(end);
    return { text: next, selStart: start + before.length, selEnd: start + before.length + inner.length };
  };
  const linePrefix = (prefix: string) => {
    const lineStart = text.lastIndexOf("\n", start - 1) + 1;
    const next = text.slice(0, lineStart) + prefix + text.slice(lineStart);
    return { text: next, selStart: start + prefix.length, selEnd: end + prefix.length };
  };
  switch (kind) {
    case "bold": return wrap("**");
    case "italic": return wrap("*");
    case "code": return wrap("`");
    case "codeblock": return wrap("```\n", "\n```", "code");
    case "link": return wrap("[", "](https://)", "label");
    case "h1": return linePrefix("# ");
    case "h2": return linePrefix("## ");
    case "quote": return linePrefix("> ");
    case "list": return linePrefix("- ");
  }
}

// ---- 9 · CSV sort + totals -------------------------------------------------------------------------------------------------

const numOf = (v: string): number | null => {
  const n = Number(v.replace(/[$€£,\s]/g, ""));
  return v.trim() !== "" && Number.isFinite(n) ? n : null;
};

export function sortCsvRows(rows: readonly string[][], col: number, dir: 1 | -1 = 1): string[][] {
  return [...rows].sort((a, b) => {
    const an = numOf(a[col] ?? ""), bn = numOf(b[col] ?? "");
    if (an !== null && bn !== null) return (an - bn) * dir;
    return (a[col] ?? "").localeCompare(b[col] ?? "") * dir;
  });
}

/** Per-column sum where at least half the cells are numeric, else null. */
export function csvColumnTotals(rows: readonly string[][]): (number | null)[] {
  const cols = Math.max(0, ...rows.map((r) => r.length));
  const out: (number | null)[] = [];
  for (let c = 0; c < cols; c++) {
    let sum = 0, nums = 0, cells = 0;
    for (const r of rows) {
      const v = r[c];
      if (v === undefined || v.trim() === "") continue;
      cells++;
      const n = numOf(v);
      if (n !== null) { sum += n; nums++; }
    }
    out.push(cells > 0 && nums >= cells / 2 ? Math.round(sum * 100) / 100 : null);
  }
  return out;
}

// ---- 10 · passphrase strength ----------------------------------------------------------------------------------------------------

export type PassStrength = { score: 0 | 1 | 2 | 3 | 4; label: string; tips: string[] };

export function passphraseStrength(pw: string): PassStrength {
  const tips: string[] = [];
  let score = 0;
  const len = pw.length;
  if (len >= 8) score++;
  if (len >= 12) score++;
  if (len >= 16) score++;
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^\p{L}\p{N}]/u].filter((re) => re.test(pw)).length;
  if (classes >= 3) score++;
  if (/(.)\1{3,}/.test(pw)) { score = Math.max(0, score - 1); tips.push("Avoid long repeated characters"); }
  if (/^(password|123456|qwerty|letmein)/i.test(pw)) { score = 0; tips.push("This is a commonly guessed password"); }
  if (len < 12) tips.push("Use 12+ characters — a few random words work best");
  if (classes < 3) tips.push("Mix capitals, numbers and symbols");
  const finalScore = Math.max(0, Math.min(4, score)) as PassStrength["score"];
  return { score: finalScore, label: ["Very weak", "Weak", "Okay", "Strong", "Excellent"][finalScore], tips };
}

// ---- 11 · transfer history -------------------------------------------------------------------------------------------------------------

export type TransferLogEntry = { id: string; name: string; bytes: number; kind: "upload" | "download"; at: number; ok: boolean };
export const MAX_TRANSFER_LOG = 100;

export function cleanTransferLog(raw: unknown): TransferLogEntry[] {
  if (!Array.isArray(raw)) return [];
  return (raw as TransferLogEntry[])
    .filter((e) => !!e && typeof e.name === "string" && typeof e.at === "number" && (e.kind === "upload" || e.kind === "download"))
    .map((e) => ({ id: typeof e.id === "string" ? e.id : `${e.at}`, name: e.name.slice(0, 120), bytes: typeof e.bytes === "number" ? e.bytes : 0, kind: e.kind, at: e.at, ok: e.ok !== false }))
    .sort((a, b) => b.at - a.at)
    .slice(0, MAX_TRANSFER_LOG);
}

export const pushTransferLog = (list: readonly TransferLogEntry[], e: TransferLogEntry): TransferLogEntry[] => cleanTransferLog([e, ...list]);

// ---- 12 · jump-back-in recents ------------------------------------------------------------------------------------------------------------

export type RecentOpen = { id: string; at: number };
export const MAX_RECENT_OPENS = 12;

export function cleanRecentOpens(raw: unknown): RecentOpen[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: RecentOpen[] = [];
  for (const e of raw as RecentOpen[]) {
    if (!e || typeof e.id !== "string" || typeof e.at !== "number" || seen.has(e.id)) continue;
    seen.add(e.id);
    out.push({ id: e.id, at: e.at });
    if (out.length >= MAX_RECENT_OPENS) break;
  }
  return out.sort((a, b) => b.at - a.at);
}

export const pushRecentOpen = (list: readonly RecentOpen[], id: string, at = Date.now()): RecentOpen[] => cleanRecentOpens([{ id, at }, ...list]);

// ---- 13 · per-folder new-file badges ------------------------------------------------------------------------------------------------------------

export type SeenMap = Record<string, number>;

export function unseenCounts(files: readonly Pick<VaultFile, "folder" | "created_at">[], seen: SeenMap): { perFolder: Record<string, number>; total: number } {
  const perFolder: Record<string, number> = {};
  let total = 0;
  for (const f of files) {
    const since = seen[f.folder] ?? 0;
    if (Date.parse(f.created_at) > since) {
      perFolder[f.folder] = (perFolder[f.folder] ?? 0) + 1;
      total++;
    }
  }
  return { perFolder, total };
}

export const markFolderSeen = (seen: SeenMap, folder: string, at = Date.now()): SeenMap => ({ ...seen, [folder]: at });

// ---- 14 · pinned searches ----------------------------------------------------------------------------------------------------------------------------

export const MAX_PINNED_SEARCHES = 8;

export function cleanPinnedSearches(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const s of raw) {
    if (typeof s !== "string") continue;
    const v = s.trim().slice(0, 80);
    if (v && !out.includes(v)) out.push(v);
    if (out.length >= MAX_PINNED_SEARCHES) break;
  }
  return out;
}

export const togglePinnedSearch = (list: readonly string[], q: string): string[] => {
  const v = q.trim().slice(0, 80);
  if (!v) return [...list];
  return list.includes(v) ? list.filter((x) => x !== v) : [v, ...list].slice(0, MAX_PINNED_SEARCHES);
};

// ---- 15 · offline eviction plan ----------------------------------------------------------------------------------------------------------------------------

export type OfflineEntryLite = { id: string; bytes: number; at: number };

/** Oldest-first list of entries to evict so the total fits the cap. */
export function evictPlan(entries: readonly OfflineEntryLite[], capBytes: number): string[] {
  let total = entries.reduce((s, e) => s + e.bytes, 0);
  if (total <= capBytes) return [];
  const out: string[] = [];
  for (const e of [...entries].sort((a, b) => a.at - b.at)) {
    if (total <= capBytes) break;
    out.push(e.id);
    total -= e.bytes;
  }
  return out;
}

// ---- 16 · Wrapped card lines ----------------------------------------------------------------------------------------------------------------------------

export type WrappedLite = { year: number; addedThisYear: number; totalBytes: number; totalFiles: number; audioCount: number; topArtists: { name: string; count: number }[]; mostShared: { name: string; downloads: number } | null };

export function wrappedCardLines(w: WrappedLite, fmtBytesFn: (n: number) => string): { title: string; lines: string[] } {
  const lines = [
    `${w.totalFiles} files · ${fmtBytesFn(w.totalBytes)} stored`,
    `${w.addedThisYear} added in ${w.year}`,
    `${w.audioCount} audio files in the vault`,
  ];
  if (w.topArtists.length) lines.push(`Top artist: ${w.topArtists[0].name} (${w.topArtists[0].count} files)`);
  if (w.mostShared) lines.push(`Most shared: ${w.mostShared.name} (${w.mostShared.downloads} downloads)`);
  return { title: `Nexus Drive Wrapped ${w.year}`, lines };
}

// ---- storage wrappers ----------------------------------------------------------------------------------------------------------------------------

const load = <T,>(key: string, clean: (raw: unknown) => T, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? clean(JSON.parse(raw)) : fallback;
  } catch {
    return fallback;
  }
};
const save = (key: string, v: unknown): void => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* private mode */
  }
};

export type DriveTrioSettings = { lockOnHide: boolean; rate: number };
export const DEFAULT_DRIVE_TRIO_SETTINGS: DriveTrioSettings = { lockOnHide: false, rate: 1 };
export const cleanDriveTrioSettings = (raw: unknown): DriveTrioSettings => {
  const o = (raw ?? {}) as Partial<DriveTrioSettings>;
  return { lockOnHide: o.lockOnHide === true, rate: cleanRate(o.rate) };
};

export const loadFileTags = (): FileTags => load("nexus.drive.trio.tags.v1", cleanFileTags, {});
export const saveFileTags = (v: FileTags): void => save("nexus.drive.trio.tags.v1", v);
export const loadDriveTrioSettings = (): DriveTrioSettings => load("nexus.drive.trio.settings.v1", cleanDriveTrioSettings, DEFAULT_DRIVE_TRIO_SETTINGS);
export const saveDriveTrioSettings = (v: DriveTrioSettings): void => save("nexus.drive.trio.settings.v1", v);
export const loadTransferLog = (): TransferLogEntry[] => load("nexus.drive.trio.transfers.v1", cleanTransferLog, []);
export const saveTransferLog = (v: TransferLogEntry[]): void => save("nexus.drive.trio.transfers.v1", v);
export const loadRecentOpens = (): RecentOpen[] => load("nexus.drive.trio.recents.v1", cleanRecentOpens, []);
export const saveRecentOpens = (v: RecentOpen[]): void => save("nexus.drive.trio.recents.v1", v);
export const loadSeenMap = (): SeenMap => load("nexus.drive.trio.seen.v1", (r) => (r && typeof r === "object" ? (r as SeenMap) : {}), {});
export const saveSeenMap = (v: SeenMap): void => save("nexus.drive.trio.seen.v1", v);
export const loadPinnedSearches = (): string[] => load("nexus.drive.trio.pinnedSearches.v1", cleanPinnedSearches, []);
export const savePinnedSearches = (v: string[]): void => save("nexus.drive.trio.pinnedSearches.v1", v);
