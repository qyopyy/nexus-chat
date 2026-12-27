import test from "node:test";
import assert from "node:assert/strict";
import { createAudioRegion, createProject, createTrack, parseProject, projectClipIds, sanitizeProject, serializeProject, unwrapStored, wrapStored } from "./daw.ts";
import { changeSecret, isSealed, keyFits, newLock, openClip, openKey, openSong, readLock, readTries, sealClip, sealSong, secretProblem, waitLeft, waitText } from "./dawLock.ts";
import { importProjectFile, writeProjectFile } from "./dawProjectFile.ts";

const song = () => {
  const p = createProject("Night Drive", 140, 9, "minor");
  const t = createTrack("audio", 0, "Vocals");
  t.regions = [createAudioRegion(0, "clp_a", 2, "Take one"), createAudioRegion(16, "clp_b", 1, "Take two"), createAudioRegion(32, "clp_a", 2, "Again")];
  p.tracks = [t];
  p.lyrics = "a line only I should read";
  return p;
};
const wav = (n: number, type = "audio/wav") => {
  const b = new Uint8Array(600);
  b.set(new TextEncoder().encode("RIFF"));
  b.set(new TextEncoder().encode("WAVE"), 8);
  for (let i = 12; i < b.length; i++) b[i] = (i * n) & 255;
  return new Blob([b], { type });
};
const bytes = async (b: Blob) => Buffer.from(await b.arrayBuffer());

// One lock for the whole file: making a key from a password is slow on purpose.
const made = await newLock("password", "correct horse battery");

test("a locked song shows its name and tempo and nothing else", async () => {
  const p = song();
  const locked = await sealSong(made.lock, made.key, p);
  const text = serializeProject(locked);
  for (const secret of ["Vocals", "Take one", "a line only", "clipId"]) assert.ok(!text.includes(secret), secret);
  assert.equal(locked.name, "Night Drive");
  assert.equal(locked.bpm, 140);
  assert.deepEqual(locked.tracks, []);
  assert.deepEqual(locked.lock?.clips, ["clp_a", "clp_b"]);
  assert.deepEqual(projectClipIds(locked), ["clp_a", "clp_b"]);
  assert.deepEqual(sanitizeProject(await openSong(locked.lock!, made.key)), sanitizeProject(p));
});

test("it survives being stored, and an older studio is not shown an empty song", async () => {
  const locked = await sealSong(made.lock, made.key, song());
  assert.deepEqual(parseProject(serializeProject(locked)), locked);
  const row = JSON.parse(JSON.stringify(wrapStored(locked)));
  assert.equal(row.id, undefined); // what every version before 1.110.0 answers with "not a song"
  assert.equal(row.tracks, undefined);
  assert.deepEqual(sanitizeProject(unwrapStored(row)), locked);
  const plain = song();
  assert.deepEqual(unwrapStored(wrapStored(plain)), plain);
});

test("only the right password opens it, and a new one leaves the song alone", async () => {
  const locked = await sealSong(made.lock, made.key, song());
  const lock = locked.lock!;
  assert.equal(await openKey(lock, "correct horse batterz"), null);
  assert.deepEqual(await openKey(lock, "correct horse battery"), made.key);
  const next = await changeSecret(lock, made.key, "pin", "481502");
  assert.equal(next.kind, "pin");
  assert.equal(next.doc, lock.doc);
  assert.deepEqual(await openKey(next, "481502"), made.key);
  assert.equal(await openKey(next, "correct horse battery"), null);
  assert.equal(await keyFits(next, made.key), true);
  assert.equal(await keyFits(next, new Uint8Array(32)), false);
});

test("a changed byte, or a part of another song, is refused", async () => {
  const locked = await sealSong(made.lock, made.key, song());
  const doc = locked.lock!.doc;
  const at = doc.length - 20;
  const bent = doc.slice(0, at) + (doc[at] === "A" ? "B" : "A") + doc.slice(at + 1);
  await assert.rejects(openSong({ ...locked.lock!, doc: bent }, made.key));
  await assert.rejects(openSong({ ...locked.lock!, tag: "another" }, made.key));
});

test("recordings are sealed one by one and keep their type", async () => {
  const blob = wav(3, "audio/mp4");
  const sealed = await sealClip(made.key, made.lock.tag, "clp_a", blob);
  assert.equal(await isSealed(sealed), true);
  assert.equal(await isSealed(blob), false);
  assert.ok(!(await bytes(sealed)).includes(Buffer.from("WAVE")));
  const back = await openClip(made.key, made.lock.tag, "clp_a", sealed);
  assert.equal(back.type, "audio/mp4");
  assert.deepEqual(await bytes(back), await bytes(blob));
  await assert.rejects(openClip(made.key, made.lock.tag, "clp_b", sealed)); // under another name
  await assert.rejects(openClip(new Uint8Array(32), made.lock.tag, "clp_a", sealed));
});

test("a locked song goes into a project file sealed, and comes back as it was", async () => {
  const p = song();
  const locked = await sealSong(made.lock, made.key, p);
  const shelf = new Map<string, Blob>([
    ["clp_a", await sealClip(made.key, made.lock.tag, "clp_a", wav(3))],
    ["clp_b", await sealClip(made.key, made.lock.tag, "clp_b", wav(5))],
  ]);
  const written = await writeProjectFile(locked, { getClip: async (id) => shelf.get(id) ?? null });
  const raw = await bytes(written.blob);
  for (const secret of ["Vocals", "Take one", "a line only", "WAVE"]) assert.ok(!raw.includes(Buffer.from(secret)), secret);
  assert.equal(written.manifest.minReaderVersion, 2);

  const other = new Map<string, Blob>();
  const got = await importProjectFile(written.blob, { getClip: async (id) => other.get(id) ?? null, putClip: async (id, b) => void other.set(id, b) });
  assert.equal(got.stored, 2);
  const key = await openKey(got.project.lock!, "correct horse battery");
  assert.ok(key);
  const inside = sanitizeProject(await openSong(got.project.lock!, key!));
  assert.equal(inside?.lyrics, p.lyrics);
  for (const id of projectClipIds(inside!)) assert.deepEqual(await bytes(await openClip(key!, got.project.lock!.tag, id, other.get(id)!)), await bytes(wav(id === "clp_a" ? 3 : 5)));

  // the same file once more: what is here is used again
  const again = await importProjectFile(written.blob, { getClip: async (id) => other.get(id) ?? null, putClip: async (id, b) => void other.set(id, b) });
  assert.equal(again.reused, 2);
  // a different sound under one of its ids: the song could not be opened with it, so nothing is mixed up
  other.set("clp_a", wav(9));
  await assert.rejects(importProjectFile(written.blob, { getClip: async (id) => other.get(id) ?? null, putClip: async (id, b) => void other.set(id, b) }), /locked song/);
});

test("a lock that was tampered with is not one", () => {
  assert.equal(readLock(null), null);
  assert.equal(readLock({ v: 2 }), null);
  assert.equal(readLock({ v: 1, tag: "x", wrapped: "v1.AAAA", doc: "v1.AAAA", kdf: { alg: "argon2id", m: 2 ** 30, t: 3, p: 1, salt: "AAAAAAAAAAA" } }), null);
  const ok = readLock({ v: 1, kind: "pin", tag: "x", wrapped: "v1.AAAA", doc: "v1.AAAA", kdf: { alg: "argon2id", m: 32768, t: 3, p: 1, salt: "AAAAAAAAAAA" }, clips: ["a", "a", 5, "../x"] });
  assert.deepEqual(ok?.clips, ["a"]);
});

test("what makes a poor PIN or password", () => {
  assert.equal(secretProblem("pin", "481502"), null);
  for (const bad of ["1234", "123456", "654321", "000000", "abcdef"]) assert.ok(secretProblem("pin", bad), bad);
  assert.equal(secretProblem("password", "my dog eats moss"), null);
  for (const bad of ["short", "password1", "12345678"]) assert.ok(secretProblem("password", bad), bad);
});

test("the more wrong tries, the longer the wait", () => {
  assert.equal(waitLeft(null, 0), 0);
  assert.equal(waitLeft({ n: 4, at: 1000 }, 1000), 0);
  assert.equal(waitLeft({ n: 5, at: 1000 }, 1000), 30_000);
  assert.equal(waitLeft({ n: 5, at: 1000 }, 32_000), 0);
  assert.equal(waitLeft({ n: 7, at: 0 }, 0), 120_000);
  assert.equal(waitLeft({ n: 60, at: 0 }, 0), 3600_000);
  assert.equal(waitLeft({ n: 5, at: 999_999_999 }, 0), 30_000); // a clock that was set back doesn't lock anyone out for good
  assert.equal(waitText(29_400), "30 seconds");
  assert.equal(waitText(240_000), "4 minutes");
  assert.deepEqual(readTries('{"n":3,"at":5}'), { n: 3, at: 5 });
  assert.equal(readTries("nope"), null);
});
