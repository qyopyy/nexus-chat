import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyRenamePattern, renameFromTags, NO_RENAME,
  parseZipEntries, smartCollectionFiles, versionsOf, versionsToPrune, versionFolderFor,
  downsamplePeaks, encodeWav, countPdfPages, imageSizeFromBytes, parseCsv,
  parseFolderStyles, organizeFolderFor, parseOrganizeRules,
  shareTotals, driveWrapped, pushUsageSnap, parsePins, togglePin, MAX_PINS,
  usersOverThreshold, newDeviceIds, resumeShelf, replaceId3Text,
} from "./driveMega.ts";
import { parseId3v2 } from "./mp3Cover.ts";

// ---------------------------------------------------------------- rename patterns
test("rename pattern: prefix/suffix/find-replace/sequence keep the extension", () => {
  const p = { ...NO_RENAME, prefix: "Gig ", suffix: " (live)", find: "take", replace: "Take" };
  assert.equal(applyRenamePattern("take 2.mp3", p, 0), "Gig Take 2 (live).mp3");
  const seq = { ...NO_RENAME, seq: true, seqStart: 3, pad: 3 };
  assert.equal(applyRenamePattern("stem.wav", seq, 0), "stem 003.wav");
  assert.equal(applyRenamePattern("stem.wav", seq, 4), "stem 007.wav");
  assert.equal(applyRenamePattern("noext", NO_RENAME, 0), "noext");
  assert.equal(applyRenamePattern(".hidden", NO_RENAME, 0), ".hidden");
});

test("renameFromTags builds Artist - Title and sanitizes", () => {
  assert.equal(renameFromTags({ artist: "2txiggerrxvo", title: "Midnight Run" }, "x.mp3"), "2txiggerrxvo - Midnight Run.mp3");
  assert.equal(renameFromTags({ artist: "A/B", title: "C:D" }, "x.flac"), "A B - C D.flac");
  assert.equal(renameFromTags({}, "keep.mp3"), "keep.mp3");
  assert.equal(renameFromTags({ title: "Only Title" }, "x.mp3"), "Only Title.mp3");
});

// ---------------------------------------------------------------- smart collections
const F = (over: Partial<{ folder: string; bytes: number; created_at: string; name: string; mime: string | null }>) => ({
  folder: "", bytes: 0, created_at: new Date().toISOString(), name: "f.bin", mime: null, ...over,
});

test("smart collections: week / big / audio projects / unsorted", () => {
  const now = Date.now();
  const files = [
    F({ name: "new.mp3", mime: "audio/mpeg", folder: "Proj", created_at: new Date(now - 86400_000).toISOString() }),
    F({ name: "old.mp3", mime: "audio/mpeg", folder: "", created_at: new Date(now - 30 * 86400_000).toISOString() }),
    F({ name: "huge.zip", bytes: 600 * 1024 * 1024 }),
    F({ name: "loose.txt", folder: "" }),
  ];
  assert.deepEqual(smartCollectionFiles(files, "week", now).map((f) => f.name), ["new.mp3", "huge.zip", "loose.txt"]);
  assert.deepEqual(smartCollectionFiles(files, "big", now).map((f) => f.name), ["huge.zip"]);
  assert.deepEqual(smartCollectionFiles(files, "audio-projects", now).map((f) => f.name), ["new.mp3"]);
  assert.deepEqual(smartCollectionFiles(files, "unsorted", now).map((f) => f.name), ["old.mp3", "huge.zip", "loose.txt"]);
  assert.deepEqual(smartCollectionFiles([], "week", now), []);
});

// ---------------------------------------------------------------- versions retention
test("versions: folder convention, newest-first listing, prune keeps newest", () => {
  const vf = (folder: string, at: string) => ({ folder, created_at: at });
  const files = [
    vf(versionFolderFor("abc"), "2026-01-03T00:00:00Z"),
    vf(versionFolderFor("abc"), "2026-01-01T00:00:00Z"),
    vf(versionFolderFor("abc"), "2026-01-02T00:00:00Z"),
    vf("Music", "2026-01-04T00:00:00Z"),
    vf(versionFolderFor("zzz"), "2026-01-05T00:00:00Z"),
  ];
  const vs = versionsOf(files, "abc");
  assert.deepEqual(vs.map((v) => v.created_at), ["2026-01-03T00:00:00Z", "2026-01-02T00:00:00Z", "2026-01-01T00:00:00Z"]);
  // archiving a 4th version with keep=3 prunes the 2 oldest of the existing set beyond keep-1
  assert.deepEqual(versionsToPrune(vs, 3).map((v) => v.created_at), ["2026-01-01T00:00:00Z"]);
  assert.deepEqual(versionsToPrune(vs.slice(0, 2), 3), []);
  assert.deepEqual(versionsOf([], "abc"), []);
});

// ---------------------------------------------------------------- zip listing
function buildZip(entries: { name: string; size: number }[]): Uint8Array {
  const enc = new TextEncoder();
  const locals: number[] = [];
  const centrals: number[] = [];
  let off = 0;
  for (const e of entries) {
    const name = [...enc.encode(e.name)];
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint32(18, e.size, true);
    lv.setUint32(22, e.size, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    locals.push(...local);
    const cen = new Uint8Array(46 + name.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint32(20, e.size, true);
    cv.setUint32(24, e.size, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, off, true);
    cen.set(name, 46);
    centrals.push(...cen);
    off += local.length + e.size;
  }
  const cdStart = off;
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centrals.length, true);
  ev.setUint32(16, cdStart, true);
  const body = new Uint8Array(off + centrals.length + 22);
  body.set(locals, 0);
  // local data bytes are not part of locals array (headers only + payload gap) — rebuild simply:
  const out = new Uint8Array(cdStart + centrals.length + 22);
  out.set(body.subarray(0, cdStart), 0);
  out.set(centrals, cdStart);
  out.set(eocd, cdStart + centrals.length);
  return out;
}

test("zip central directory listing reads names + sizes without decompressing", () => {
  const zip = buildZip([
    { name: "track one.mp3", size: 1234 },
    { name: "docs/readme.txt", size: 42 },
  ]);
  const entries = parseZipEntries(zip);
  assert.equal(entries.length, 2);
  assert.equal(entries[0]!.name, "track one.mp3");
  assert.equal(entries[0]!.size, 1234);
  assert.equal(entries[1]!.name, "docs/readme.txt");
  assert.deepEqual(parseZipEntries(new Uint8Array([1, 2, 3])), []);
});

// ---------------------------------------------------------------- media helpers
test("waveform peaks downsample keeps the loudest sample per bucket", () => {
  const ch = new Float32Array([0.1, -0.9, 0.2, 0.3, -0.4, 0.05, 0.8, -0.2]);
  assert.deepEqual(downsamplePeaks(ch, 4), [0.9, 0.3, 0.4, 0.8]);
  assert.deepEqual(downsamplePeaks(new Float32Array(0), 3), [0, 0, 0]);
});

test("wav encoder writes a valid RIFF header and interleaved samples", () => {
  const wav = encodeWav([new Float32Array([0, 0.5, -0.5]), new Float32Array([0, -0.5, 0.5])], 44100);
  const s = new TextDecoder().decode(wav.subarray(0, 4));
  assert.equal(s, "RIFF");
  const dv = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  assert.equal(dv.getUint16(22, true), 2);
  assert.equal(dv.getUint32(24, true), 44100);
  assert.equal(wav.length, 44 + 3 * 2 * 2);
});

test("pdf page count + image sizes from headers", () => {
  const pdf = new TextEncoder().encode("%PDF-1.7\n/Type /Page\n/Type /Page\n/Type /Pages /Count 9\n");
  assert.equal(countPdfPages(pdf), 2);
  assert.equal(countPdfPages(new TextEncoder().encode("not a pdf")), null);
  const png = new Uint8Array(24);
  const pv = new DataView(png.buffer);
  pv.setUint32(0, 0x89504e47);
  pv.setUint32(16, 800);
  pv.setUint32(20, 600);
  assert.deepEqual(imageSizeFromBytes(png), { w: 800, h: 600 });
  const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x40, 0x01, 0xc8, 0x00]);
  assert.deepEqual(imageSizeFromBytes(gif), { w: 320, h: 200 });
  assert.equal(imageSizeFromBytes(new Uint8Array([9, 9, 9])), null);
});

test("csv parser handles quotes, commas and escaped quotes", () => {
  const rows = parseCsv('a,b,"c,d"\n"x""y",2,3\n');
  assert.deepEqual(rows, [["a", "b", "c,d"], ['x"y', "2", "3"]]);
  assert.deepEqual(parseCsv(""), []);
});

// ---------------------------------------------------------------- stores + rules
test("folder styles parse drops unknown colors/icons", () => {
  const parsed = parseFolderStyles({ Music: { color: "pink", icon: "music", coverFileId: "f1" }, Bad: { color: "neon" }, Nope: 42 });
  assert.deepEqual(parsed, { Music: { coverFileId: "f1", color: "pink", icon: "music" } });
  assert.deepEqual(parseFolderStyles(null), {});
});

test("organize rules: ext beats nothing, keyword matches, disabled skipped", () => {
  const rules = parseOrganizeRules([
    { id: "1", kind: "ext", value: ".WAV", folder: "Stems", enabled: true },
    { id: "2", kind: "keyword", value: "invoice", folder: "Docs/Invoices", enabled: true },
    { id: "3", kind: "ext", value: "wav", folder: "Other", enabled: false },
  ]);
  assert.equal(organizeFolderFor("kick.WAV", rules), "Stems");
  assert.equal(organizeFolderFor("Invoice March.pdf", rules), "Docs/Invoices");
  assert.equal(organizeFolderFor("photo.png", rules), null);
});

test("pins: capped at 6, toggle removes, parse dedupes", () => {
  assert.equal(MAX_PINS, 6);
  let pins: string[] = [];
  for (const id of ["a", "b", "c", "d", "e", "f", "g"]) pins = togglePin(pins, id);
  assert.deepEqual(pins, ["b", "c", "d", "e", "f", "g"]);
  assert.deepEqual(togglePin(pins, "g"), ["b", "c", "d", "e", "f"]);
  assert.deepEqual(parsePins(["x", "x", 1, "y"]), ["x", "y"]);
});

test("usage snaps: one per day, sorted, capped", () => {
  let snaps = pushUsageSnap([], 100, 3, Date.UTC(2026, 0, 1));
  snaps = pushUsageSnap(snaps, 250, 4, Date.UTC(2026, 0, 1, 12));
  assert.equal(snaps.length, 1);
  assert.equal(snaps[0]!.used, 250);
  snaps = pushUsageSnap(snaps, 300, 5, Date.UTC(2026, 0, 3));
  assert.deepEqual(snaps.map((s) => s.day), ["2026-01-01", "2026-01-03"]);
});

test("resume shelf: only meaningful resume points, with progress %", () => {
  const files = [
    { id: "a", duration_ms: 100_000 },
    { id: "b", duration_ms: 100_000 },
    { id: "c", duration_ms: null },
  ];
  const shelf = resumeShelf(files, { a: 30, b: 95, c: 40, gone: 10 });
  assert.deepEqual(shelf.map((s) => [s.f.id, s.pct]), [["a", 30]]);
});

// ---------------------------------------------------------------- analytics + admin
test("share totals count views/downloads/active honestly", () => {
  const shares = [
    { views: 10, downloads: 3, revoked: false, expires_at: null, max_downloads: null, last_at: "2026-01-02T00:00:00Z" },
    { views: 5, downloads: 1, revoked: true, expires_at: null, max_downloads: null, last_at: "2026-01-03T00:00:00Z" },
    { views: 2, downloads: 4, revoked: false, expires_at: null, max_downloads: 4, last_at: null },
  ] as never[];
  const t = shareTotals(shares, Date.UTC(2026, 0, 10));
  assert.equal(t.views, 17);
  assert.equal(t.downloads, 8);
  assert.equal(t.active, 1);
  assert.equal(t.lastAccess, "2026-01-03T00:00:00Z");
});

test("wrapped: counts this year, top artists, most shared — hidden folders excluded", () => {
  const files = [
    { id: "1", name: "a.mp3", folder: "Music", bytes: 10, created_at: "2026-03-01T00:00:00Z", mime: "audio/mpeg", artist: "Martin", title: null },
    { id: "2", name: "b.mp3", folder: "Music", bytes: 20, created_at: "2025-03-01T00:00:00Z", mime: "audio/mpeg", artist: "Martin", title: null },
    { id: "3", name: "c.mp3", folder: ".versions/1", bytes: 99, created_at: "2026-03-01T00:00:00Z", mime: "audio/mpeg", artist: "Ghost", title: null },
  ] as never[];
  const shares = [{ file_id: "1", downloads: 7 }, { file_id: "2", downloads: 2 }] as never[];
  const w = driveWrapped(files, shares, Date.UTC(2026, 5, 1));
  assert.equal(w.addedThisYear, 1);
  assert.equal(w.totalFiles, 2);
  assert.deepEqual(w.topArtists, [{ name: "Martin", count: 2 }]);
  assert.deepEqual(w.mostShared, { name: "a.mp3", downloads: 7 });
});

test("id3 text writer replaces title/artist, keeps other frames + audio bytes", () => {
  const enc = new TextEncoder();
  const frame = (id: string, body: Uint8Array) => {
    const out = new Uint8Array(10 + body.length);
    out.set(enc.encode(id), 0);
    out.set([(body.length >>> 24) & 0xff, (body.length >>> 16) & 0xff, (body.length >>> 8) & 0xff, body.length & 0xff], 4);
    out.set(body, 10);
    return out;
  };
  const textBody = (s: string) => new Uint8Array([0, ...enc.encode(s)]);
  const tagBody = [...frame("TIT2", textBody("Old Title")), ...frame("APIC", new Uint8Array([1, 2, 3, 4]))];
  const audio = [0xff, 0xfb, 0x90, 0x00, 7, 7, 7];
  const mp3 = new Uint8Array(10 + tagBody.length + audio.length);
  mp3.set(enc.encode("ID3"), 0);
  mp3[3] = 3;
  const n = tagBody.length;
  mp3.set([(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f], 6);
  mp3.set(tagBody, 10);
  mp3.set(audio, 10 + tagBody.length);

  const out = replaceId3Text(mp3, { title: "New Title", artist: "Martin", album: "", year: "2026" });
  const tag = parseId3v2(out)!;
  const ids = tag.frames.map((f) => f.id);
  assert.ok(ids.includes("APIC"), "cover frame preserved");
  assert.ok(ids.includes("TPE1") && ids.includes("TYER"));
  const tit2 = tag.frames.find((f) => f.id === "TIT2")!;
  assert.equal(new TextDecoder("utf-8").decode(tit2.body.subarray(1)), "New Title");
  assert.deepEqual([...out.subarray(tag.totalSize)], audio);
  // no tag at all → one is created
  const bare = new Uint8Array(audio);
  const tagged = replaceId3Text(bare, { title: "Fresh" });
  assert.equal(new TextDecoder().decode(tagged.subarray(0, 3)), "ID3");
});

test("admin helpers: threshold + new device detection", () => {
  const users = [{ used_bytes: 5 * 1073741824 }, { used_bytes: 50 * 1073741824 }];
  assert.equal(usersOverThreshold(users, 10).length, 1);
  assert.equal(usersOverThreshold(users, 0).length, 0);
  assert.deepEqual(newDeviceIds(["a", "b"], ["b", "c"]), ["c"]);
  assert.deepEqual(newDeviceIds([], []), []);
});
