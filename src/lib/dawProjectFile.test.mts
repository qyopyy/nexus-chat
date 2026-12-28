import { test } from "node:test";
import assert from "node:assert/strict";
import { crc32 as zlibCrc32, deflateRawSync } from "node:zlib";
import { type DawProject, createAudioRegion, createMidiRegion, createNote, createProject, createTrack, projectClipIds, sanitizeProject, serializeProject } from "./daw.ts";
import { buildBundle, crc32 as slowCrc32, unzip } from "./dawExport.ts";
import {
  PROJECT_FILE_EXT,
  PROJECT_FILE_FORMAT,
  PROJECT_FILE_LIMITS,
  PROJECT_FILE_MIME,
  PROJECT_FILE_READS,
  PROJECT_FILE_VERSION,
  ProjectFileError,
  type ProjectFileErrorCode,
  audioMime,
  cleanManifest,
  crc32Finish,
  crc32Of,
  crc32OfBlob,
  crc32Update,
  formatBytes,
  hasProjectFileSignature,
  importProjectFile,
  isProjectFileName,
  isSafeClipId,
  kindOfPickedFile,
  openProjectFile,
  projectFileName,
  sniffAudioMime,
  writeProjectFile,
} from "./dawProjectFile.ts";

// ---------------------------------------------------------------------------
// Things to test with

const enc = (s: string) => new TextEncoder().encode(s);
const bytesOf = async (b: Blob) => new Uint8Array(await b.arrayBuffer());

/** Repeatable noise, so a failing test fails the same way twice. */
function noise(n: number, seed: number): Uint8Array {
  const out = new Uint8Array(n);
  let s = seed >>> 0 || 1;
  for (let i = 0; i < n; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    out[i] = s >>> 24;
  }
  return out;
}

/** Bytes that start the way a WAV file does. */
function wav(n: number, seed: number): Uint8Array {
  const out = noise(n, seed);
  out.set(enc("RIFF"), 0);
  out.set(enc("WAVE"), 8);
  return out;
}

/** A song with two takes, a pattern, lyrics and a section. */
function song(): { project: DawProject; clips: Map<string, Blob> } {
  const p = createProject("Night drive", 142, 9, "minor");
  const voice = createTrack("audio", 0, "Lead vocal");
  voice.regions = [createAudioRegion(0, "clip_a", 12.5, "Verse take 3"), createAudioRegion(64, "clip_b", 4.25, "Ad-lib")];
  const beat = createTrack("audio", 1, "Beat");
  beat.regions = [createAudioRegion(0, "clip_a", 12.5, "Verse take 3 (double)")];
  const keys = createTrack("keys", 2, "Pluck");
  keys.regions = [createMidiRegion(0, 32, "Riff", [createNote(57, 0, 2), createNote(60, 4, 2), createNote(64, 8, 4)])];
  p.tracks = [voice, beat, keys];
  p.lyrics = "first line\nsecond line";
  const project = sanitizeProject(JSON.parse(serializeProject(p))) as DawProject;
  const clips = new Map<string, Blob>([
    ["clip_a", new Blob([wav(70_000, 1) as BlobPart], { type: "audio/wav" })],
    ["clip_b", new Blob([noise(9_000, 2) as BlobPart], { type: "audio/mp4; codecs=mp4a.40.2" })],
  ]);
  return { project, clips };
}

const reader = (clips: Map<string, Blob>) => async (id: string) => clips.get(id) ?? null;

function deviceWith(clips: Map<string, Blob> = new Map()) {
  const puts: string[] = [];
  return {
    clips,
    puts,
    getClip: async (id: string) => clips.get(id) ?? null,
    putClip: async (id: string, blob: Blob) => {
      puts.push(id);
      clips.set(id, blob);
    },
  };
}

/** Ids the way the studio makes them, but countable. */
function counter() {
  let n = 0;
  return (prefix: string) => `${prefix}_new${++n}`;
}

async function codeOf(run: () => Promise<unknown>): Promise<ProjectFileErrorCode | "no error"> {
  try {
    await run();
  } catch (err) {
    assert.ok(err instanceof ProjectFileError, `a ProjectFileError, not ${(err as Error)?.name}: ${(err as Error)?.message}`);
    assert.ok(err.message.length > 10 && !/undefined|NaN|\[object/.test(err.message), `a sentence a person can read: "${err.message}"`);
    return err.code;
  }
  return "no error";
}

interface RawEntry {
  name: string;
  data: Uint8Array;
  /** 8 packs the data with deflate */
  method?: number;
  flags?: number;
  /** lie about the unpacked size */
  size?: number;
  crc?: number;
  /** a different name in the entry's own header than in the table of contents */
  localName?: string;
  /** list it in the table of contents again without writing it again */
  listedTimes?: number;
}

/** A zip built by hand, so that it can be built wrong. */
function rawZip(entries: RawEntry[], tweak: { count?: number; disk?: number; dirStart?: number } = {}): Uint8Array {
  const chunks: Uint8Array[] = [];
  const dir: Uint8Array[] = [];
  let off = 0;
  let listed = 0;
  for (const e of entries) {
    const name = enc(e.name);
    const localName = enc(e.localName ?? e.name);
    const method = e.method ?? 0;
    const packed = method === 8 ? new Uint8Array(deflateRawSync(e.data)) : e.data;
    const crc = e.crc ?? slowCrc32(e.data);
    const size = e.size ?? e.data.length;
    const local = new Uint8Array(30 + localName.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, e.flags ?? 0, true);
    lv.setUint16(8, method, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, packed.length, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, localName.length, true);
    local.set(localName, 30);
    chunks.push(local, packed);
    for (let k = 0; k < (e.listedTimes ?? 1); k++) {
      const cen = new Uint8Array(46 + name.length);
      const cv = new DataView(cen.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, e.flags ?? 0, true);
      cv.setUint16(10, method, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, packed.length, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, name.length, true);
      cv.setUint32(42, off, true);
      cen.set(name, 46);
      dir.push(cen);
      listed += 1;
    }
    off += local.length + packed.length;
  }
  const dirSize = dir.reduce((n, d) => n + d.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, tweak.disk ?? 0, true);
  ev.setUint16(8, tweak.count ?? listed, true);
  ev.setUint16(10, tweak.count ?? listed, true);
  ev.setUint32(12, dirSize, true);
  ev.setUint32(16, tweak.dirStart ?? off, true);
  const out = new Uint8Array(off + dirSize + 22);
  let at = 0;
  for (const c of [...chunks, ...dir, end]) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

const manifestOf = (over: Record<string, unknown> = {}) =>
  enc(JSON.stringify({ format: PROJECT_FILE_FORMAT, formatVersion: 1, minReaderVersion: 1, app: { name: "999 Studio", version: "1.109.0" }, savedAt: 1, song: {}, audio: [], missing: [], ...over }));

/** Where an entry's bytes start in a written project file. */
function dataOffset(file: Uint8Array, name: string): { from: number; size: number } {
  const v = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const eocd = file.length - 22;
  let off = v.getUint32(eocd + 16, true);
  for (let n = v.getUint16(eocd + 10, true); n > 0; n--) {
    const nameLen = v.getUint16(off + 28, true);
    const entry = new TextDecoder().decode(file.subarray(off + 46, off + 46 + nameLen));
    if (entry === name) {
      const local = v.getUint32(off + 42, true);
      return { from: local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true), size: v.getUint32(off + 24, true) };
    }
    off += 46 + nameLen + v.getUint16(off + 30, true) + v.getUint16(off + 32, true);
  }
  throw new Error(`no ${name} in the file`);
}

function flipped(file: Uint8Array, at: number): Blob {
  const copy = file.slice();
  copy[at] ^= 0x5a;
  return new Blob([copy as BlobPart]);
}

// ---------------------------------------------------------------------------
// The checksum

test("the fast CRC-32 agrees with zlib for every length, however the bytes are fed", async () => {
  assert.equal(crc32Of(enc("123456789")), 0xcbf43926, "the standard check value");
  for (const n of [0, 1, 2, 7, 8, 9, 15, 16, 17, 63, 64, 65, 255, 1000, 4097, 65_537]) {
    const data = noise(n, n + 3);
    assert.equal(crc32Of(data), zlibCrc32(data), `${n} bytes`);
    assert.equal(crc32Of(data), slowCrc32(data), `${n} bytes, against the one-byte-a-step CRC`);
    // cut anywhere: the running value carries over, including across a cut that is not on an eight-byte line
    for (const cut of [0, 1, 3, 8, 13, n >> 1, n]) {
      if (cut > n) continue;
      const running = crc32Update(crc32Update(0xffffffff, data.subarray(0, cut)), data.subarray(cut));
      assert.equal(crc32Finish(running), zlibCrc32(data), `${n} bytes cut at ${cut}`);
    }
  }
  // a view into the middle of a larger buffer (how slices of a file arrive)
  const big = noise(5000, 77);
  assert.equal(crc32Of(big.subarray(1234, 4321)), zlibCrc32(big.subarray(1234, 4321)));

  // a blob longer than one read
  const long = noise(9 * 1024 * 1024 + 5, 9);
  let seen = 0;
  assert.equal(await crc32OfBlob(new Blob([long as BlobPart]), (k) => (seen += k)), zlibCrc32(long));
  assert.equal(seen, long.length, "every byte was reported once");
  assert.equal(await crc32OfBlob(new Blob([])), 0);
});

// ---------------------------------------------------------------------------
// Writing and reading back

test("a project file carries the song and every recording, and reads back byte for byte", async () => {
  const { project, clips } = song();
  const progress: number[] = [];
  const saved = await writeProjectFile(project, { getClip: reader(clips), appVersion: "1.109.0", now: Date.UTC(2026, 11, 27, 19, 40, 8), onProgress: (d, t) => progress.push(d / t) });

  assert.equal(saved.name, "Night drive.999studio");
  assert.equal(saved.blob.type, PROJECT_FILE_MIME);
  assert.ok(isProjectFileName(saved.name) && isProjectFileName("LOUD.999STUDIO") && !isProjectFileName("old.999studio.zip") && !isProjectFileName("song.json"));
  assert.equal(PROJECT_FILE_EXT, "999studio");

  // the manifest says what is inside, for people and for the reader
  const m = saved.manifest;
  assert.equal(m.format, PROJECT_FILE_FORMAT);
  assert.equal(m.formatVersion, PROJECT_FILE_VERSION);
  assert.equal(m.minReaderVersion, 1);
  assert.deepEqual(m.app, { name: "999 Studio", version: "1.109.0" });
  assert.deepEqual(m.song, { id: project.id, name: "Night drive", bpm: 142, key: "A min", beatsPerBar: 4, bars: project.lengthBars, tracks: 3, seconds: m.song.seconds });
  assert.ok(m.song.seconds > 12, "as long as its last region");
  assert.deepEqual(
    m.audio.map((a) => [a.id, a.path, a.mime, a.bytes, a.name, a.seconds]),
    [
      ["clip_a", "audio/clip_a.wav", "audio/wav", 70_000, "Verse take 3", 12.5],
      ["clip_b", "audio/clip_b.m4a", "audio/mp4", 9_000, "Ad-lib", 4.25],
    ],
    "each recording once, however many regions play it",
  );
  assert.equal(m.audio[0].crc32, zlibCrc32(await bytesOf(clips.get("clip_a") as Blob)));
  assert.deepEqual(m.missing, []);
  assert.ok(progress.length > 0 && progress.every((p, i) => p > 0 && p <= 1 && (i === 0 || p >= progress[i - 1])) && progress.at(-1) === 1, "progress only goes forward and ends at the end");

  // its signature sits at a fixed place: the first entry is "mimetype", stored, and its content starts at byte 38
  const file = await bytesOf(saved.blob);
  assert.equal(new TextDecoder().decode(file.subarray(30, 38)), "mimetype");
  assert.equal(new TextDecoder().decode(file.subarray(38, 38 + PROJECT_FILE_MIME.length)), PROJECT_FILE_MIME);
  assert.equal(await hasProjectFileSignature(saved.blob), true);
  assert.equal(await kindOfPickedFile(saved.blob), "project");

  // it is an ordinary zip: the studio's older, separate zip reader takes it apart
  const plain = await unzip(file);
  assert.deepEqual(
    plain.map((e) => e.name),
    ["mimetype", "manifest.json", "project.json", "audio/clip_a.wav", "audio/clip_b.m4a"],
  );
  assert.deepEqual(JSON.parse(new TextDecoder().decode(plain[1].data)), m);
  assert.equal(new TextDecoder().decode(plain[2].data), serializeProject(project));
  assert.deepEqual(plain[3].data, await bytesOf(clips.get("clip_a") as Blob));

  // and opens as a project
  const opened = await openProjectFile(saved.blob);
  assert.deepEqual(opened.project, project);
  assert.deepEqual(opened.manifest, m);
  assert.deepEqual(opened.audio, m.audio);
  assert.deepEqual(opened.absent, []);
  assert.equal(opened.bytes, saved.blob.size);
  for (const id of ["clip_a", "clip_b"]) {
    const back = await opened.readAudio(id);
    assert.deepEqual(await bytesOf(back), await bytesOf(clips.get(id) as Blob), `${id} is the same sound`);
    assert.equal(back.type, id === "clip_a" ? "audio/wav" : "audio/mp4", "and keeps its type");
  }
  assert.equal(await codeOf(() => opened.readAudio("clip_zzz")), "damaged");

  // the overhead is small: the file is the recordings plus a few kilobytes
  assert.ok(saved.blob.size - 79_000 < 8_000, `only ${saved.blob.size - 79_000} bytes beyond the audio`);
});

test("the same song saved at the same moment is the same file, byte for byte", async () => {
  const { project, clips } = song();
  const a = await writeProjectFile(project, { getClip: reader(clips), appVersion: "1.109.0", now: 1_800_000_000_000 });
  const b = await writeProjectFile(project, { getClip: reader(clips), appVersion: "1.109.0", now: 1_800_000_000_000 });
  assert.deepEqual(await bytesOf(a.blob), await bytesOf(b.blob));
  const later = await writeProjectFile(project, { getClip: reader(clips), appVersion: "1.109.0", now: 1_800_000_060_000 });
  assert.notDeepEqual(await bytesOf(a.blob), await bytesOf(later.blob));
});

test("a recording the device does not have is named as missing, not silently dropped", async () => {
  const { project, clips } = song();
  clips.delete("clip_b");
  clips.set("clip_a", new Blob([wav(500, 4) as BlobPart], { type: "audio/wav" }));
  const flaky = async (id: string) => {
    if (id === "clip_b") throw new Error("storage is having a moment");
    return clips.get(id) ?? null;
  };
  const saved = await writeProjectFile(project, { getClip: flaky });
  assert.deepEqual(saved.manifest.missing, ["clip_b"]);
  assert.deepEqual(saved.manifest.audio.map((a) => a.id), ["clip_a"]);
  const opened = await openProjectFile(saved.blob);
  assert.deepEqual(opened.absent, ["clip_b"]);
  assert.deepEqual(projectClipIds(opened.project), ["clip_a", "clip_b"], "the song still says where the take goes");

  // an empty blob is no recording either
  clips.set("clip_b", new Blob([]));
  assert.deepEqual((await writeProjectFile(project, { getClip: reader(clips) })).manifest.missing, ["clip_b"]);

  // a song with no recordings at all is a perfectly good project file
  const empty = createProject("Sketch");
  const bare = await writeProjectFile(empty, { getClip: async () => null });
  assert.deepEqual(bare.manifest.audio, []);
  assert.equal((await openProjectFile(bare.blob)).project.name, "Sketch");
});

test("a recording's type comes from the blob, or from its first bytes when the blob does not say", async () => {
  assert.equal(audioMime("Audio/WAV; codecs=1"), "audio/wav");
  assert.equal(audioMime("audio/x-m4a"), "audio/mp4");
  assert.equal(audioMime("audio/webm;codecs=opus"), "audio/webm");
  assert.equal(audioMime("text/html"), "application/octet-stream");
  assert.equal(audioMime(""), "application/octet-stream");
  assert.equal(audioMime(undefined), "application/octet-stream");

  const head = (...b: number[]) => new Uint8Array([...b, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(sniffAudioMime(wav(64, 1)), "audio/wav");
  assert.equal(sniffAudioMime(enc("fLaC\0\0\0\x22")), "audio/flac");
  assert.equal(sniffAudioMime(enc("OggS\0\x02")), "audio/ogg");
  assert.equal(sniffAudioMime(enc("FORM\0\0\0\0AIFF")), "audio/aiff");
  assert.equal(sniffAudioMime(enc("\0\0\0\x20ftypM4A ")), "audio/mp4");
  assert.equal(sniffAudioMime(enc("ID3\x04\0\0")), "audio/mpeg");
  assert.equal(sniffAudioMime(head(0xff, 0xfb, 0x90)), "audio/mpeg");
  assert.equal(sniffAudioMime(head(0xff, 0xf1, 0x50)), "audio/aac");
  assert.equal(sniffAudioMime(head(0x1a, 0x45, 0xdf, 0xa3)), "audio/webm");
  assert.equal(sniffAudioMime(enc("<html>")), null);
  assert.equal(sniffAudioMime(new Uint8Array(0)), null);

  // recordings that came in through an old bundle have no type: the file still names them properly
  const p = createProject("Types");
  const t = createTrack("audio", 0);
  t.regions = [createAudioRegion(0, "typed", 1), createAudioRegion(16, "untyped_wav", 1), createAudioRegion(32, "mystery", 1), createAudioRegion(48, "liar", 1)];
  p.tracks = [t];
  const clips = new Map<string, Blob>([
    ["typed", new Blob([noise(40, 1) as BlobPart], { type: "audio/ogg" })],
    ["untyped_wav", new Blob([wav(40, 2) as BlobPart])],
    ["mystery", new Blob([noise(40, 3) as BlobPart])],
    ["liar", new Blob([wav(40, 4) as BlobPart], { type: "image/png" })],
  ]);
  const saved = await writeProjectFile(p, { getClip: reader(clips) });
  assert.deepEqual(
    saved.manifest.audio.map((a) => [a.path, a.mime]),
    [
      ["audio/typed.ogg", "audio/ogg"],
      ["audio/untyped_wav.wav", "audio/wav"],
      ["audio/mystery.bin", "application/octet-stream"],
      ["audio/liar.wav", "audio/wav"],
    ],
  );
});

test("names: the file takes the song's name, and paths inside never leave their folder", async () => {
  assert.equal(projectFileName("Été à Zürich — demo #2"), "Été à Zürich demo 2.999studio");
  assert.equal(projectFileName("夜のドライブ"), "夜のドライブ.999studio");
  assert.equal(projectFileName("../../etc/passwd"), "etc passwd.999studio");
  assert.equal(projectFileName("  ///  "), "999 Studio song.999studio");
  assert.equal(projectFileName("a".repeat(300)).length, 80 + 1 + PROJECT_FILE_EXT.length);

  assert.ok(isSafeClipId("clip_m5x2k1abc") && isSafeClipId("A-b_9"));
  for (const bad of ["", "../up", "a/b", "a b", "ä", "x".repeat(81), "a.b"]) assert.equal(isSafeClipId(bad), false, JSON.stringify(bad));

  // ids that are not file names still get one, and two ids that clean up alike do not collide
  const p = createProject("Paths");
  const t = createTrack("audio", 0);
  t.regions = [createAudioRegion(0, "../../evil", 1), createAudioRegion(16, "a/b", 1), createAudioRegion(32, "a_b", 1), createAudioRegion(48, "A_B", 1), createAudioRegion(64, "é", 1)];
  p.tracks = [t];
  const clips = new Map(projectClipIds(p).map((id, i) => [id, new Blob([wav(30, i) as BlobPart], { type: "audio/wav" })]));
  const saved = await writeProjectFile(p, { getClip: reader(clips) });
  const paths = saved.manifest.audio.map((a) => a.path);
  assert.deepEqual(paths, ["audio/______evil.wav", "audio/a_b.wav", "audio/a_b-2.wav", "audio/A_B-3.wav", "audio/_.wav"]);
  for (const path of paths) assert.match(path, /^audio\/[A-Za-z0-9_-]+\.[a-z0-9]+$/);
  // and each id still reads back its own sound
  const opened = await openProjectFile(saved.blob);
  for (const [id, blob] of clips) assert.deepEqual(await bytesOf(await opened.readAudio(id)), await bytesOf(blob), id);
});

// ---------------------------------------------------------------------------
// Opening what is not, or no longer, a project file

test("what a picked file is: a project, an old bundle, or neither", async () => {
  const { project, clips } = song();
  assert.equal(await kindOfPickedFile(new Blob([enc(JSON.stringify({ app: "999-studio", projects: [] }))])), "text");
  assert.equal(await kindOfPickedFile(new Blob([])), "text");
  assert.equal(await kindOfPickedFile(new Blob([noise(4000, 5) as BlobPart])), "text");

  // a bundle from before 1.109.0
  const old = buildBundle(project, [{ id: "clip_a", data: await bytesOf(clips.get("clip_a") as Blob) }]);
  assert.equal(await kindOfPickedFile(new Blob([old as BlobPart])), "bundle");
  assert.equal(await hasProjectFileSignature(new Blob([old as BlobPart])), false);
  assert.equal(await kindOfPickedFile(new Blob([rawZip([{ name: "My song/project.json", data: enc("{}") }]) as BlobPart])), "bundle", "a bundle somebody zipped inside a folder");

  // some other zip
  const other = new Blob([rawZip([{ name: "holiday.jpg", data: noise(300, 1) }]) as BlobPart]);
  assert.equal(await codeOf(() => kindOfPickedFile(other)), "not-a-project");
  assert.equal(await codeOf(() => openProjectFile(other)), "not-a-project");
  assert.equal(await codeOf(() => openProjectFile(new Blob([noise(4000, 5) as BlobPart]))), "not-a-project");
  assert.equal(await codeOf(() => openProjectFile(new Blob([enc("hello")]))), "not-a-project");
  assert.equal(await codeOf(() => openProjectFile(new Blob([]))), "not-a-project");

  // a manifest of some other app's
  const foreign = new Blob([rawZip([{ name: "manifest.json", data: enc('{"format":"someone-else"}') }, { name: "project.json", data: enc("{}") }]) as BlobPart]);
  assert.equal(await codeOf(() => openProjectFile(foreign)), "not-a-project");

  // a project file that was unpacked and zipped again by hand (its signature entry is no longer first) still opens
  const rezipped = rawZip([
    { name: "project.json", data: enc(serializeProject(project)), method: 8 },
    { name: "manifest.json", data: manifestOf(), method: 8 },
    { name: "mimetype", data: enc(PROJECT_FILE_MIME) },
  ]);
  assert.equal(await hasProjectFileSignature(new Blob([rezipped as BlobPart])), false);
  assert.equal(await kindOfPickedFile(new Blob([rezipped as BlobPart])), "project");
  assert.deepEqual((await openProjectFile(new Blob([rezipped as BlobPart]))).project, project);
});

test("a file cut short or changed after saving is called damaged, wherever the damage is", async () => {
  const { project, clips } = song();
  const saved = await writeProjectFile(project, { getClip: reader(clips), now: 1 });
  const file = await bytesOf(saved.blob);

  // cut anywhere: never opens as if nothing happened, never throws anything but a project file error
  for (let cut = 0; cut < file.length; cut += Math.max(1, Math.floor(file.length / 97))) {
    const code = await codeOf(() => openProjectFile(new Blob([file.subarray(0, cut) as BlobPart])));
    assert.ok(code === "damaged" || code === "not-a-project", `cut at ${cut}: ${code}`);
  }
  // one byte short at the end, the commonest way a download ends
  assert.notEqual(await codeOf(() => openProjectFile(new Blob([file.subarray(0, file.length - 1) as BlobPart]))), "no error");

  // a changed byte in the song or the manifest fails its checksum
  const songAt = dataOffset(file, "project.json");
  assert.equal(await codeOf(() => openProjectFile(flipped(file, songAt.from + 20))), "damaged");
  const manifestAt = dataOffset(file, "manifest.json");
  assert.equal(await codeOf(() => openProjectFile(flipped(file, manifestAt.from + 5))), "damaged");

  // a changed byte in a recording: the file opens, that recording fails its check, the other one is fine
  const audioAt = dataOffset(file, "audio/clip_a.wav");
  assert.equal(audioAt.size, 70_000);
  const bad = flipped(file, audioAt.from + 31_000);
  const opened = await openProjectFile(bad);
  assert.equal(await codeOf(() => opened.readAudio("clip_a")), "damaged");
  assert.equal((await opened.readAudio("clip_b")).size, 9_000);
  assert.equal((await opened.readAudio("clip_a", { verify: false })).size, 70_000, "it can still be taken as it is");

  // opening it onto a device keeps the take (most of a take beats none) and says so
  const device = deviceWith();
  const got = await importProjectFile(bad, device, { newId: counter() });
  assert.deepEqual(got.suspect, ["Verse take 3"]);
  assert.equal(got.stored, 2);
  assert.equal((device.clips.get("clip_a") as Blob).size, 70_000);

  // a changed byte in the table of contents (a checksum there no longer matches the bytes)
  const v = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const dirStart = v.getUint32(file.length - 22 + 16, true);
  assert.equal(await codeOf(() => openProjectFile(flipped(file, dirStart + 16 + 46 + 8))), "damaged", "the manifest's checksum in the directory");
  assert.equal(await codeOf(() => openProjectFile(flipped(file, dirStart))), "damaged", "the directory's own first marker");
});

test("a file from a newer studio asks for an update; one that still allows this reader opens", async () => {
  const { project } = song();
  const build = (over: Record<string, unknown>) => new Blob([rawZip([{ name: "mimetype", data: enc(PROJECT_FILE_MIME) }, { name: "manifest.json", data: manifestOf(over) }, { name: "project.json", data: enc(serializeProject(project)) }]) as BlobPart]);

  const tooNew = build({ formatVersion: 3, minReaderVersion: PROJECT_FILE_READS + 1 });
  assert.equal(await codeOf(() => openProjectFile(tooNew)), "newer");
  await assert.rejects(() => openProjectFile(tooNew), /newer 999 Studio.*Update/);
  assert.equal(await codeOf(() => importProjectFile(tooNew, deviceWith())), "newer");

  // a later format that an old reader may still open: unknown things are ignored, nothing else changes
  const compatible = build({ formatVersion: 7, minReaderVersion: 1, stems: [{ id: "x" }], song: { name: "N", mood: "blue" } });
  const opened = await openProjectFile(compatible);
  assert.equal(opened.manifest.formatVersion, 7);
  assert.deepEqual(opened.project, project);
  assert.equal("stems" in opened.manifest, false);

  // junk where the versions should be reads as version 1
  assert.equal((await openProjectFile(build({ formatVersion: "many", minReaderVersion: -4 }))).manifest.minReaderVersion, 1);
});

test("limits: a file cannot claim more than it holds, hide a bomb, or ask for what the studio never writes", async () => {
  const { project } = song();
  const good = [
    { name: "mimetype", data: enc(PROJECT_FILE_MIME) },
    { name: "manifest.json", data: manifestOf() },
    { name: "project.json", data: enc(serializeProject(project)) },
  ];
  const open = (z: Uint8Array) => openProjectFile(new Blob([z as BlobPart]));
  assert.deepEqual((await open(rawZip(good))).project, project, "the hand-built file is a good one to start from");

  // compressed entries, as another tool might write them, open
  assert.deepEqual((await open(rawZip(good.map((e) => ({ ...e, method: 8 }))))).project, project);

  // a compressed entry that unpacks to more, or less, than it claimed
  const big = enc(JSON.stringify({ format: PROJECT_FILE_FORMAT, pad: "x".repeat(200_000) }));
  assert.equal(await codeOf(() => open(rawZip([good[0], { name: "manifest.json", data: big, method: 8, size: 2_000 }, good[2]]))), "damaged", "a bomb: claims 2 KB, unpacks to 200 KB");
  assert.equal(await codeOf(() => open(rawZip([good[0], { name: "manifest.json", data: manifestOf(), method: 8, size: 90_000 }, good[2]]))), "damaged", "claims more than it unpacks to");
  assert.equal(await codeOf(() => open(rawZip([good[0], { name: "manifest.json", data: noise(300, 3), method: 0, crc: 1 }, good[2]]))), "damaged");
  // packed bytes that are not a deflate stream at all
  const notDeflate = rawZip([good[0], { name: "manifest.json", data: manifestOf(), method: 8 }, good[2]]);
  const at = dataOffset(notDeflate, "manifest.json");
  notDeflate.fill(0xff, at.from, at.from + 12);
  assert.equal(await codeOf(() => open(notDeflate)), "damaged");

  // sizes over the limits are refused before anything is read
  const bigManifest = enc(JSON.stringify({ format: PROJECT_FILE_FORMAT, pad: "x".repeat(PROJECT_FILE_LIMITS.manifestBytes) }));
  assert.equal(await codeOf(() => open(rawZip([good[0], { name: "manifest.json", data: bigManifest }, good[2]]))), "too-big");
  assert.equal(await codeOf(() => open(rawZip([good[0], { name: "manifest.json", data: manifestOf(), method: 8, size: PROJECT_FILE_LIMITS.manifestBytes + 1 }, good[2]]))), "too-big");

  // more entries than a project file can have
  const many = rawZip([...good, ...Array.from({ length: PROJECT_FILE_LIMITS.entries }, (_, i) => ({ name: `x${i}`, data: new Uint8Array(0) }))]);
  assert.equal(await codeOf(() => open(many)), "too-big");

  // the same bytes listed over and over, so the contents "add up" to more than the file
  assert.equal(await codeOf(() => open(rawZip([...good, { name: "audio/a.wav", data: noise(5_000, 1), listedTimes: 3 }]))), "damaged");

  // a table of contents that points outside the file, or counts wrong
  assert.equal(await codeOf(() => open(rawZip(good, { dirStart: 9_999_999 }))), "damaged");
  assert.equal(await codeOf(() => open(rawZip(good, { count: 9 }))), "damaged");
  assert.equal(await codeOf(() => open(rawZip(good, { count: 0xffff }))), "too-big", "the marker of the 64-bit zip format");

  // one part of a split archive
  assert.equal(await codeOf(() => open(rawZip(good, { disk: 1 }))), "unsupported");

  // locked with a password, or packed with something exotic
  assert.equal(await codeOf(() => open(rawZip([good[0], good[1], { ...good[2], flags: 1 }]))), "unsupported");
  assert.equal(await codeOf(() => open(rawZip([good[0], { ...good[1], method: 99 }, good[2]]))), "unsupported");

  // an entry whose own header disagrees with the table of contents about its name
  assert.equal(await codeOf(() => open(rawZip([good[0], good[1], { ...good[2], localName: "project.jsoX" }]))), "damaged");

  // a song that is not a song
  assert.equal(await codeOf(() => open(rawZip([good[0], good[1], { name: "project.json", data: enc("[1,2,3]") }]))), "damaged");
  assert.equal(await codeOf(() => open(rawZip([good[0], good[1], { name: "project.json", data: enc("{ not json") }]))), "damaged");
  assert.equal(await codeOf(() => open(rawZip([good[0], good[1], { name: "project.json", data: new Uint8Array([0xff, 0xfe, 0x7b]) }]))), "damaged");
  assert.equal(await codeOf(() => open(rawZip([good[0], good[1]]))), "damaged", "no song in it at all");

  // a repeated name: the first one counts, as every reader agrees
  const twice = await open(rawZip([good[0], good[1], good[2], { name: "project.json", data: enc(serializeProject({ ...project, name: "Impostor" })) }]));
  assert.equal(twice.project.name, "Night drive");
});

test("the manifest is cleaned: junk dropped, text cut to size, nothing pointing at the file's own parts", () => {
  const m = cleanManifest({
    format: PROJECT_FILE_FORMAT,
    formatVersion: 1.9,
    app: { name: "x".repeat(500), version: 42 },
    savedAt: "yesterday",
    song: { name: "N".repeat(500), bpm: "fast", tracks: 3 },
    audio: [
      { id: "a", path: "audio/a.wav", mime: "AUDIO/X-WAV", bytes: 10, crc32: -1, name: "T".repeat(300), seconds: 2 },
      { id: "a", path: "audio/again.wav", bytes: 10, crc32: 1 },
      { id: "b", path: "project.json", bytes: 10, crc32: 1 },
      { id: "c", path: "manifest.json", bytes: 10, crc32: 1 },
      { id: "d", path: "audio/d.bin", bytes: -5, crc32: 1 },
      { id: "e", path: "audio/e.bin", bytes: 1e12, crc32: 1 },
      { id: "", path: "audio/f.bin", bytes: 1, crc32: 1 },
      { id: "g", bytes: 1, crc32: 1 },
      { id: "h", path: "audio/h.html", mime: "text/html", bytes: 3, crc32: "zz" },
      null,
      "junk",
      7,
    ],
    missing: ["gone", 5, "", null, "x".repeat(200)],
  });
  assert.equal(m.formatVersion, 1);
  assert.equal(m.minReaderVersion, 1);
  assert.equal(m.app.name.length, 60);
  assert.equal(m.app.version, "");
  assert.equal(m.savedAt, 0);
  assert.equal(m.song.name.length, 60);
  assert.equal(m.song.bpm, 0);
  assert.equal(m.song.tracks, 3);
  assert.deepEqual(m.audio, [
    { id: "a", path: "audio/a.wav", mime: "audio/wav", bytes: 10, crc32: 0xffffffff, name: "T".repeat(80), seconds: 2 },
    { id: "h", path: "audio/h.html", mime: "application/octet-stream", bytes: 3, crc32: 0 },
  ]);
  assert.deepEqual(m.missing, ["gone", "x".repeat(80)]);

  for (const notOurs of [null, 7, "text", [], {}, { format: "999-studio" }, { format: PROJECT_FILE_FORMAT.toUpperCase() }]) {
    assert.throws(() => cleanManifest(notOurs), (err: unknown) => err instanceof ProjectFileError && err.code === "not-a-project");
  }
  assert.throws(() => cleanManifest({ format: PROJECT_FILE_FORMAT, minReaderVersion: PROJECT_FILE_READS + 1 }), (err: unknown) => err instanceof ProjectFileError && err.code === "newer");
});

test("a manifest that lists a recording wrongly cannot make the reader hand out something else", async () => {
  const { project } = song();
  const a = wav(4_000, 1);
  const files = (audio: unknown[]) =>
    new Blob([
      rawZip([
        { name: "mimetype", data: enc(PROJECT_FILE_MIME) },
        { name: "manifest.json", data: manifestOf({ audio }) },
        { name: "project.json", data: enc(serializeProject(project)) },
        { name: "audio/clip_a.wav", data: a },
        { name: "audio/packed.wav", data: a, method: 8 },
      ]) as BlobPart,
    ]);
  const crc = zlibCrc32(a);

  // listed right: there
  let opened = await openProjectFile(files([{ id: "clip_a", path: "audio/clip_a.wav", mime: "audio/wav", bytes: 4_000, crc32: crc }]));
  assert.deepEqual(opened.absent, ["clip_b"]);
  assert.deepEqual(await bytesOf(await opened.readAudio("clip_a")), a);

  // a compressed recording (another tool's doing) still reads, and is checked
  opened = await openProjectFile(files([{ id: "clip_a", path: "audio/packed.wav", mime: "audio/wav", bytes: 4_000, crc32: crc }]));
  assert.deepEqual(await bytesOf(await opened.readAudio("clip_a")), a);

  // wrong size, wrong path, pointing at the song itself: not there
  for (const wrong of [
    { id: "clip_a", path: "audio/clip_a.wav", bytes: 3_999, crc32: crc },
    { id: "clip_a", path: "audio/nope.wav", bytes: 4_000, crc32: crc },
    { id: "clip_a", path: "project.json", bytes: 4_000, crc32: crc },
    { id: "clip_a", path: "../outside.wav", bytes: 4_000, crc32: crc },
  ]) {
    opened = await openProjectFile(files([wrong]));
    assert.deepEqual(opened.absent, ["clip_a", "clip_b"], JSON.stringify(wrong));
    assert.equal(await codeOf(() => opened.readAudio("clip_a")), "damaged");
  }

  // right size, wrong checksum in the manifest: the bytes are refused
  opened = await openProjectFile(files([{ id: "clip_a", path: "audio/clip_a.wav", bytes: 4_000, crc32: crc ^ 1 }]));
  assert.equal(await codeOf(() => opened.readAudio("clip_a")), "damaged");
});

// ---------------------------------------------------------------------------
// Opening a project file onto a device

test("opening onto a device: a fresh song, its recordings stored once, nothing already there replaced", async () => {
  const { project, clips } = song();
  const before = JSON.stringify(project);
  const saved = await writeProjectFile(project, { getClip: reader(clips), now: 5 });

  // an empty device
  const phone = deviceWith();
  const progress: number[] = [];
  const first = await importProjectFile(saved.blob, phone, { newId: counter(), now: 99, onProgress: (d, t) => progress.push(d / t) });
  assert.equal(first.project.id, "prj_new1", "a fresh id: opening a file never overwrites a song");
  assert.equal(first.project.updatedAt, 99);
  assert.deepEqual({ ...first.project, id: project.id, updatedAt: project.updatedAt }, project, "everything else as it was saved");
  assert.deepEqual([first.stored, first.reused, first.bytes], [2, 0, 79_000]);
  assert.deepEqual([first.missing, first.suspect], [[], []]);
  assert.deepEqual(phone.puts, ["clip_a", "clip_b"]);
  assert.deepEqual(await bytesOf(phone.clips.get("clip_a") as Blob), await bytesOf(clips.get("clip_a") as Blob));
  assert.equal((phone.clips.get("clip_b") as Blob).type, "audio/mp4");
  assert.ok(progress.length > 0 && progress.at(-1) === 1 && progress.every((p, i) => i === 0 || p >= progress[i - 1]));
  assert.equal(JSON.stringify(project), before, "the saved song itself is untouched");

  // the same file again on the same device: another copy of the song, no second copy of the audio
  const again = await importProjectFile(saved.blob, phone, { newId: counter() });
  assert.deepEqual([again.stored, again.reused, again.bytes], [0, 2, 0]);
  assert.equal(phone.puts.length, 2);
  assert.deepEqual(projectClipIds(again.project), ["clip_a", "clip_b"]);

  // a device where "clip_a" is already a different sound: that sound stays, the file's take gets a new id
  const mine = new Blob([wav(123, 9) as BlobPart], { type: "audio/wav" });
  const laptop = deviceWith(new Map([["clip_a", mine]]));
  const third = await importProjectFile(saved.blob, laptop, { newId: counter() });
  assert.equal(laptop.clips.get("clip_a"), mine, "what was on the device is not replaced");
  assert.deepEqual([third.stored, third.reused], [2, 0]);
  assert.deepEqual(laptop.puts, ["clip_new1", "clip_b"]);
  assert.deepEqual(projectClipIds(third.project), ["clip_new1", "clip_b"]);
  const regions = third.project.tracks.flatMap((t) => t.regions).filter((r) => r.type === "audio");
  assert.deepEqual(regions.map((r) => (r.type === "audio" ? r.clipId : "")), ["clip_new1", "clip_b", "clip_new1"], "every region that played the take follows it");
  assert.deepEqual(await bytesOf(laptop.clips.get("clip_new1") as Blob), await bytesOf(clips.get("clip_a") as Blob));
  assert.equal(third.project.id, "prj_new2");

  // same size, different bytes under the same id: still not treated as the same sound
  const lookalike = deviceWith(new Map([["clip_b", new Blob([noise(9_000, 77) as BlobPart])]]));
  const fourth = await importProjectFile(saved.blob, lookalike, { newId: counter() });
  assert.deepEqual([fourth.stored, fourth.reused], [2, 0]);
  assert.equal(lookalike.puts.includes("clip_b"), false);
});

test("opening onto a device: ids that are not the studio's own are replaced, missing takes are named, extras are left", async () => {
  // a file whose clip ids look like paths
  const p = createProject("Odd ids");
  const t = createTrack("audio", 0, "Vox");
  t.regions = [createAudioRegion(0, "../../other/user", 1, "Hook"), createAudioRegion(16, "fine_id", 1, "Verse"), createAudioRegion(32, "gone", 1, "Bridge")];
  p.tracks = [t];
  const clips = new Map<string, Blob>([
    ["../../other/user", new Blob([wav(300, 1) as BlobPart], { type: "audio/wav" })],
    ["fine_id", new Blob([wav(200, 2) as BlobPart], { type: "audio/wav" })],
  ]);
  const saved = await writeProjectFile(p, { getClip: reader(clips) });
  const device = deviceWith();
  const got = await importProjectFile(saved.blob, device, { newId: counter() });
  assert.deepEqual(device.puts, ["clip_new1", "fine_id"]);
  assert.deepEqual(projectClipIds(got.project), ["clip_new1", "fine_id", "gone"]);
  assert.deepEqual(got.missing, ["Bridge"], "named the way the person named the region");
  assert.equal(got.stored, 2);
  for (const id of device.clips.keys()) assert.ok(isSafeClipId(id), id);

  // a file that carries a sound no region plays: it is not put on the device
  const { project } = song();
  const a = wav(1_000, 1);
  const extra = new Blob([
    rawZip([
      { name: "mimetype", data: enc(PROJECT_FILE_MIME) },
      {
        name: "manifest.json",
        data: manifestOf({
          audio: [
            { id: "clip_a", path: "audio/clip_a.wav", mime: "audio/wav", bytes: 1_000, crc32: zlibCrc32(a) },
            { id: "stowaway", path: "audio/stowaway.wav", mime: "audio/wav", bytes: 1_000, crc32: zlibCrc32(a) },
          ],
        }),
      },
      { name: "project.json", data: enc(serializeProject(project)) },
      { name: "audio/clip_a.wav", data: a },
      { name: "audio/stowaway.wav", data: a },
      { name: "notes/readme.txt", data: enc("anything else in the archive is ignored") },
    ]) as BlobPart,
  ]);
  const second = deviceWith();
  const res = await importProjectFile(extra, second, { newId: counter() });
  assert.deepEqual(second.puts, ["clip_a"]);
  assert.deepEqual(res.missing, ["Ad-lib"]);

  // a device that cannot store (full, private mode): the error is the device's own, not swallowed
  const full = { getClip: async () => null, putClip: async () => Promise.reject(new Error("QuotaExceededError")) };
  await assert.rejects(() => importProjectFile(saved.blob, full), /QuotaExceededError/);
});

test("sizes read the way people say them", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(900), "900 B");
  assert.equal(formatBytes(1536), "1.5 KB");
  assert.equal(formatBytes(12_400_000), "11.8 MB");
  assert.equal(formatBytes(250 * 1024 * 1024), "250 MB");
  assert.equal(formatBytes(3.2 * 1024 ** 3), "3.2 GB");
  assert.equal(formatBytes(Number.NaN), "0 B");
  assert.equal(formatBytes(-4), "0 B");
});

// ---------------------------------------------------------------------------
// Backups (1.109.0): every song in one file

import { BACKUP_FILE_MIME, backupFileName, importBackupFile, isBackupFileName, openBackupFile, writeBackupFile } from "./dawProjectFile.ts";

function backupFixture() {
  const clips = new Map<string, Blob>();
  const takeA = noise(4000, 11);
  const takeB = noise(2500, 12);
  clips.set("clip_a", new Blob([takeA as BlobPart], { type: "audio/wav" }));
  clips.set("clip_b", new Blob([takeB as BlobPart], { type: "audio/mpeg" }));
  const one = createProject("Night drive", 140, 9, "minor");
  const t1 = createTrack("audio", 0, "Vocal");
  t1.regions.push(createAudioRegion(0, "clip_a", 2, "Verse take"));
  one.tracks.push(t1);
  const two = createProject("Night drive", 92, 0, "major"); // the same name on purpose
  const t2 = createTrack("audio", 0, "Vocal");
  t2.regions.push(createAudioRegion(0, "clip_a", 2, "Verse take"), createAudioRegion(8, "clip_b", 1, "Hook"), createAudioRegion(16, "clip_gone", 1, "Lost take"));
  two.tracks.push(t2);
  const three = createProject("Empty idea", 100, 2, "minor");
  return { clips, takeA, takeB, songs: [one, two, three] };
}

test("a backup holds every song as a whole project file, and each opens on its own", async () => {
  const { clips, songs } = backupFixture();
  const now = Date.parse("2026-12-27T20:00:00Z");
  const seen: string[] = [];
  const backup = await writeBackupFile(songs, { getClip: async (id) => clips.get(id) ?? null, appVersion: "1.109.0", now, onSong: (i, n, name) => seen.push(`${i + 1}/${n} ${name}`) });
  assert.deepEqual(seen, ["1/3 Night drive", "2/3 Night drive", "3/3 Empty idea"]);
  assert.equal(backup.blob.type, BACKUP_FILE_MIME);
  assert.equal(backup.name, backupFileName(now));
  assert.match(backup.name, /^999 Studio backup \d{4}-\d{2}-\d{2}\.999backup$/);
  assert.equal(isBackupFileName("My Backup.999BACKUP"), true);
  assert.equal(isBackupFileName("song.999studio"), false);
  assert.deepEqual(backup.manifest.songs.map((s) => [s.path, s.recordings, s.missing]), [
    ["songs/001 Night drive.999studio", 1, 0],
    ["songs/002 Night drive.999studio", 2, 1],
    ["songs/003 Empty idea.999studio", 0, 0],
  ]);
  assert.equal(await kindOfPickedFile(backup.blob), "backup");

  // any zip tool reads it: nothing is compressed, mimetype is first
  const files = await unzip(new Uint8Array(await backup.blob.arrayBuffer()));
  assert.deepEqual(files.map((e) => e.name), ["mimetype", "backup.json", "songs/001 Night drive.999studio", "songs/002 Night drive.999studio", "songs/003 Empty idea.999studio"]);
  assert.equal(new TextDecoder().decode(files[0].data), BACKUP_FILE_MIME);
  // a song lifted out of the backup is a project file in its own right
  const lifted = new Blob([files[3].data as BlobPart]);
  assert.equal(await kindOfPickedFile(lifted), "project");
  const alone = await openProjectFile(lifted);
  assert.equal(alone.project.bpm, 92);
  assert.deepEqual(alone.absent, ["clip_gone"]);

  const opened = await openBackupFile(backup.blob);
  assert.deepEqual(opened.songs.map((s) => s.name), ["Night drive", "Night drive", "Empty idea"]);
  assert.deepEqual(opened.songs.map((s) => s.file.size), backup.manifest.songs.map((s) => s.bytes));
});

test("opening a backup on a fresh device brings every song and stores each recording once", async () => {
  const { clips, takeA, takeB, songs } = backupFixture();
  const backup = await writeBackupFile(songs, { getClip: async (id) => clips.get(id) ?? null, now: 1_800_000_000_000 });
  const device = new Map<string, Blob>();
  let n = 0;
  const steps: string[] = [];
  const got = await importBackupFile(
    backup.blob,
    { getClip: async (id) => device.get(id) ?? null, putClip: async (id, blob) => void device.set(id, blob) },
    { newId: (prefix) => `${prefix}_new${++n}`, onSong: (i, total, name) => steps.push(`${i + 1}/${total} ${name}`) },
  );
  assert.deepEqual(steps, ["1/3 Night drive", "2/3 Night drive", "3/3 Empty idea"]);
  assert.equal(got.failed.length, 0);
  assert.deepEqual(got.imported.map((g) => [g.project.name, g.project.bpm, g.stored, g.reused, g.missing.length]), [
    ["Night drive", 140, 1, 0, 0],
    ["Night drive", 92, 1, 1, 1], // clip_a was stored by the first song: not stored twice
    ["Empty idea", 100, 0, 0, 0],
  ]);
  assert.equal(new Set(got.imported.map((g) => g.project.id)).size, 3, "every song gets an id of its own");
  assert.ok(got.imported.every((g) => !songs.some((s) => s.id === g.project.id)), "and none keeps the id it was saved with");
  assert.equal(device.size, 2);
  assert.deepEqual(new Uint8Array(await device.get("clip_a")!.arrayBuffer()), takeA);
  assert.deepEqual(new Uint8Array(await device.get("clip_b")!.arrayBuffer()), takeB);
});

test("a backup with one bad song still opens the others, and says which one failed", async () => {
  const { clips, songs } = backupFixture();
  const backup = await writeBackupFile(songs, { getClip: async (id) => clips.get(id) ?? null, now: 1_800_000_000_000 });
  const bytes = new Uint8Array(await backup.blob.arrayBuffer());
  // spoil the first song's own manifest inside the backup (the bytes of its "format" value)
  const needle = new TextEncoder().encode('"format": "999-studio-project"');
  let at = -1;
  outer: for (let i = 0; i < bytes.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) if (bytes[i + j] !== needle[j]) continue outer;
    at = i;
    break;
  }
  assert.ok(at > 0, "the first song's manifest is in the backup as plain text");
  bytes[at + 12] ^= 0x20;
  const device = new Map<string, Blob>();
  const got = await importBackupFile(new Blob([bytes as BlobPart]), { getClip: async (id) => device.get(id) ?? null, putClip: async (id, blob) => void device.set(id, blob) });
  assert.equal(got.imported.length, 2);
  assert.deepEqual(got.failed.map((f) => f.name), ["Night drive"]);
  assert.match(got.failed[0].reason, /damaged/);
});

test("what is not a backup is refused in plain words", async () => {
  const codeOf = async (fn: () => Promise<unknown>) => fn().then(() => "opened", (e) => (e as { code?: string }).code ?? String(e));
  const { clips, songs } = backupFixture();
  await assert.rejects(() => writeBackupFile([], { getClip: async () => null }), /no songs to back up/);
  const project = await writeProjectFile(songs[0], { getClip: async (id) => clips.get(id) ?? null });
  assert.equal(await codeOf(() => openBackupFile(project.blob)), "not-a-project", "a single project file is not a backup");
  const enc = (s: string) => new TextEncoder().encode(s);
  const index = (over: Record<string, unknown>) => enc(JSON.stringify({ format: "999-studio-backup", formatVersion: 1, minReaderVersion: 1, songs: [], ...over }));
  assert.equal(await codeOf(() => openBackupFile(new Blob([rawZip([{ name: "backup.json", data: index({}) }]) as BlobPart]))), "not-a-project", "no songs inside");
  assert.equal(await codeOf(() => openBackupFile(new Blob([rawZip([{ name: "backup.json", data: index({ format: "something-else" }) }]) as BlobPart]))), "not-a-project");
  const inner = new Uint8Array(await project.blob.arrayBuffer());
  assert.equal(await codeOf(() => openBackupFile(new Blob([rawZip([{ name: "backup.json", data: index({ minReaderVersion: 2 }) }, { name: "songs/001 a.999studio", data: inner }]) as BlobPart]))), "newer");
  assert.equal(await codeOf(() => openBackupFile(new Blob([rawZip([{ name: "backup.json", data: index({}) }, { name: "songs/001 a.999studio", data: inner, method: 8 }]) as BlobPart]))), "unsupported", "repacked with compression");
  // a path that tries to leave songs/ is simply not a song of this backup
  const sly = await openBackupFile(new Blob([rawZip([{ name: "backup.json", data: index({}) }, { name: "songs/../evil.999studio", data: inner }, { name: "songs/001 ok.999studio", data: inner }]) as BlobPart]));
  assert.deepEqual(sly.songs.map((s) => s.path), ["songs/001 ok.999studio"]);
  assert.equal(sly.songs[0].name, "ok", "with no list to name it, a song is named after its file");
});
