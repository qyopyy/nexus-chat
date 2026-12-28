import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { createAudioRegion, createProject, createTrack, exportProjectsBundle, serializeProject } from "./daw.ts";
import { BUNDLE_EXT, type ExportFormat, FORMAT_INFO, bitsOf, buildBundle, crc32, exportRange, formatOf, kindOf, readBundle, safeFileName, unzip, zipStore } from "./dawExport.ts";

const text = (s: string) => new TextEncoder().encode(s);
const str = (d: Uint8Array) => new TextDecoder().decode(d);

/** A one-file zip using deflate, the way desktop zip tools write them. */
function deflatedZip(name: string, content: Uint8Array): Uint8Array {
  const n = text(name);
  const comp = new Uint8Array(deflateRawSync(content));
  const crc = crc32(content);
  const out = new Uint8Array(30 + n.length + comp.length + 46 + n.length + 22);
  const v = new DataView(out.buffer);
  v.setUint32(0, 0x04034b50, true);
  v.setUint16(4, 20, true);
  v.setUint16(8, 8, true);
  v.setUint32(14, crc, true);
  v.setUint32(18, comp.length, true);
  v.setUint32(22, content.length, true);
  v.setUint16(26, n.length, true);
  out.set(n, 30);
  out.set(comp, 30 + n.length);
  let off = 30 + n.length + comp.length;
  const dir = off;
  v.setUint32(off, 0x02014b50, true);
  v.setUint16(off + 4, 20, true);
  v.setUint16(off + 6, 20, true);
  v.setUint16(off + 10, 8, true);
  v.setUint32(off + 16, crc, true);
  v.setUint32(off + 20, comp.length, true);
  v.setUint32(off + 24, content.length, true);
  v.setUint16(off + 28, n.length, true);
  v.setUint32(off + 42, 0, true);
  out.set(n, off + 46);
  off += 46 + n.length;
  v.setUint32(off, 0x06054b50, true);
  v.setUint16(off + 8, 1, true);
  v.setUint16(off + 10, 1, true);
  v.setUint32(off + 12, off - dir, true);
  v.setUint32(off + 16, dir, true);
  return out;
}

test("crc32 matches the standard check value", () => {
  assert.equal(crc32(text("123456789")), 0xcbf43926);
  assert.equal(crc32(new Uint8Array(0)), 0);
});

test("safeFileName keeps letters of any language and drops what file systems choke on", () => {
  assert.equal(safeFileName("Night Drive"), "Night Drive");
  assert.equal(safeFileName("GTA / City Lights: v2?"), "GTA City Lights v2");
  assert.equal(safeFileName("Éjszaka 999"), "Éjszaka 999");
  assert.equal(safeFileName("E\u0301jszaka"), "Éjszaka", "decomposed accents are composed, not split off");
  assert.equal(safeFileName("Árvíztűrő tükörfúrógép"), "Árvíztűrő tükörfúrógép");
  assert.equal(safeFileName("夜のドライブ"), "夜のドライブ");
  assert.equal(safeFileName("..hidden"), "hidden");
  assert.equal(safeFileName("  "), "999 Studio");
  assert.equal(safeFileName("<>|", "Song"), "Song");
  assert.ok(safeFileName("x".repeat(300)).length <= 80);
  assert.doesNotMatch(safeFileName("a&b#c'd(e)"), /[&#'()]/);
});

test("zipStore output reads back byte for byte, with unicode names and empty files", async () => {
  const big = new Uint8Array(70_000);
  for (let i = 0; i < big.length; i++) big[i] = (i * 31) & 0xff;
  const files = [
    { name: "project.json", data: text('{"a":1}') },
    { name: "stems/Ének – lead.wav", data: big },
    { name: "empty.txt", data: new Uint8Array(0) },
  ];
  const zip = zipStore(files);
  const back = await unzip(zip);
  assert.deepEqual(
    back.map((f) => f.name),
    files.map((f) => f.name),
  );
  for (let i = 0; i < files.length; i++) assert.deepEqual([...back[i].data], [...files[i].data]);
  // the archive is well formed: end record points at the directory and counts the entries
  const v = new DataView(zip.buffer);
  const eocd = zip.length - 22;
  assert.equal(v.getUint32(eocd, true), 0x06054b50);
  assert.equal(v.getUint16(eocd + 10, true), 3);
  assert.equal(v.getUint32(v.getUint32(eocd + 16, true), true), 0x02014b50);
});

test("unzip reads deflated archives from other tools and rejects junk", async () => {
  const content = text("la ".repeat(500));
  const [entry] = await unzip(deflatedZip("notes.txt", content));
  assert.equal(entry.name, "notes.txt");
  assert.equal(str(entry.data), str(content));
  await assert.rejects(unzip(text("definitely not a zip file, just some words")), /isn't a zip/);
  const broken = zipStore([{ name: "a.txt", data: text("abc") }]);
  broken[broken.length - 22 + 16] = 0xff; // directory offset now points nowhere
  await assert.rejects(unzip(broken), /damaged/);
});

test("a project bundle round-trips the song and only the recordings it uses", async () => {
  const p = createProject("Bundle Song");
  const track = createTrack("audio", 0, "Vocal");
  track.regions.push(createAudioRegion(0, "clip_used", 2, "Take 1"));
  p.tracks.push(track);
  const zip = buildBundle(p, [
    { id: "clip_used", data: new Uint8Array([1, 2, 3, 4]) },
    { id: "clip_orphan", data: new Uint8Array([9]) },
  ]);
  const back = await readBundle(zip);
  assert.equal(back.projects.length, 1);
  assert.equal(back.skipped, 0);
  assert.equal(back.projects[0].name, "Bundle Song");
  assert.notEqual(back.projects[0].id, p.id, "an import never overwrites the project it came from");
  assert.equal(back.projects[0].tracks.length, p.tracks.length);
  assert.deepEqual(
    back.clips.map((c) => c.id),
    ["clip_used"],
  );
  assert.deepEqual([...back.clips[0].data], [1, 2, 3, 4]);
  assert.match(`song.${BUNDLE_EXT}`, /\.999studio\.zip$/);
});

test("readBundle also opens a bare project file, a bundle zipped inside a folder, and refuses anything else", async () => {
  const p = createProject("Plain");
  const bare = await readBundle(text(serializeProject(p)));
  assert.equal(bare.projects[0].name, "Plain");
  assert.deepEqual(bare.clips, []);
  const nested = await readBundle(zipStore([{ name: "My Song/project.json", data: text(serializeProject(p)) }]));
  assert.equal(nested.projects[0].name, "Plain");
  await assert.rejects(readBundle(zipStore([{ name: "readme.txt", data: text("hi") }])), /isn't a 999 Studio project/);
  await assert.rejects(readBundle(text("{}")), /isn't a 999 Studio project/);
  await assert.rejects(readBundle(text("not json")), /isn't a 999 Studio project/);
});

test("readBundle opens the JSON project files 1.98.0 exported: several songs, old loop model, junk skipped", async () => {
  // what "Export all (.json)" wrote in 1.98.0: the envelope around 1.x projects
  const v1 = (id: string, name: string) => ({
    id,
    name,
    bpm: 150,
    root: 9,
    scale: "minor",
    swing: 0,
    bars: 2,
    tracks: [{ id: "t1", kind: "drums", name: "Drums", volume: 0.8, pan: 0, mute: false, solo: false, steps: { kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0] }, notes: [] }],
    createdAt: 1,
    updatedAt: 2,
  });
  const file = JSON.stringify({ app: "999-studio", version: 1, exportedAt: 0, projects: [v1("a", "Old beat A"), { nope: true }, v1("b", "Old beat B")] }, null, 2);
  const back = await readBundle(text(file));
  assert.deepEqual(
    back.projects.map((p) => p.name),
    ["Old beat A", "Old beat B"],
  );
  assert.equal(back.skipped, 1);
  assert.deepEqual(back.clips, []);
  for (const p of back.projects) {
    assert.ok(!["a", "b"].includes(p.id), "fresh ids");
    assert.equal(p.tracks[0].regions.length, 1, "the old step grid became a pattern on the timeline");
    assert.equal((p.tracks[0].regions[0] as { notes: unknown[] }).notes.length, 4);
  }
  // and what 2.0 exports reads back the same way
  const now = createProject("New song");
  const again = await readBundle(text(exportProjectsBundle([now, createProject("Second")])));
  assert.deepEqual(
    again.projects.map((p) => p.name),
    ["New song", "Second"],
  );
  await assert.rejects(readBundle(text('{"app":"other","projects":[]}')), /isn't a 999 Studio project/);
  await assert.rejects(readBundle(text('{"app":"999-studio","version":1,"projects":[]}')), /isn't a 999 Studio project/);
});

test("exportRange covers the whole song, or the loop when asked", () => {
  const p = createProject("Range");
  const empty = exportRange(p, "song");
  assert.equal(empty.from, 0);
  assert.equal(empty.to, 16, "an empty song still exports one bar");
  p.loop = { on: true, start: 16, end: 48 };
  assert.deepEqual(exportRange(p, "loop"), { from: 16, to: 48 });
  p.loop = { on: false, start: 32, end: 32 };
  assert.equal(exportRange(p, "loop").from, 0, "an empty loop range falls back to the song");
});

test("every export format names a real extension and mime type", () => {
  assert.deepEqual(Object.keys(FORMAT_INFO).sort(), ["flac16", "flac24", "mp3", "wav16", "wav24"]);
  assert.equal(FORMAT_INFO.mp3.mime, "audio/mpeg");
  assert.equal(FORMAT_INFO.wav24.ext, "wav");
});

test("a format is a kind of file and a number of bits, both ways", () => {
  for (const f of Object.keys(FORMAT_INFO) as ExportFormat[]) assert.equal(formatOf(kindOf(f), bitsOf(f)), f);
  assert.equal(formatOf("mp3", 24), "mp3");
  assert.equal(FORMAT_INFO.flac24.ext, "flac");
});
