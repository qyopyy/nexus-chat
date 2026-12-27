import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultFx } from "./daw.ts";
import { fxFromPreset } from "./dawSounds.ts";
import {
  type PresetBook,
  type UserPreset,
  MAX_PRESETS,
  applyPreset,
  bookPut,
  bookRemove,
  cleanBook,
  cleanPreset,
  emptyBook,
  freeName,
  isPresetId,
  makePreset,
  newPresetId,
  newShareToken,
  planPresetSync,
  rackModules,
  readStudioLink,
  studioLink,
  userPresetRef,
} from "./dawPresets.ts";

const rack = () => ({ ...fxFromPreset("vox-trap"), tuneOn: true, tuneStyle: "hard" as const, tuneAmt: 1, tuneSpeed: 0, eqMid: 0.25 });

test("a preset holds the whole rack — AutoPitch, EQ and every other effect — and applies it back unchanged", () => {
  const p = makePreset("  Hard   tune  hook ", "Voice", rack(), 1000);
  assert.equal(p.name, "Hard tune hook");
  assert.ok(isPresetId(p.id));
  assert.equal(p.fx.preset, "", "it does not carry the built-in preset's name around");
  const applied = applyPreset(p);
  assert.equal(applied.preset, userPresetRef(p.id));
  assert.deepEqual({ ...applied, preset: "" }, { ...rack(), preset: "" });
  assert.deepEqual(rackModules(applied), ["AutoPitch", "EQ", "Compressor", "Chorus", "Delay", "Reverb"]);
  assert.deepEqual(rackModules(defaultFx()), []);
  assert.deepEqual(rackModules({ ...defaultFx(), cutoff: 0.5, driveOn: true }), ["Drive", "Filter"]);
});

test("a preset survives storage and the cloud, and junk is refused", () => {
  const p = makePreset("Vox", "Voice", rack(), 1234);
  assert.deepEqual(cleanPreset(JSON.parse(JSON.stringify(p))), p);
  // unknown or broken values fall back to safe ones instead of reaching the audio engine
  const odd = cleanPreset({ ...p, category: "Polka", fx: { ...p.fx, tuneStyle: "banana", eqLow: 99, delayDiv: "7/9", extra: 1 }, updatedAt: "x" });
  assert.ok(odd);
  assert.equal(odd.category, "Voice");
  assert.equal(odd.fx.tuneStyle, defaultFx().tuneStyle);
  assert.ok(odd.fx.eqLow <= 1);
  assert.equal(odd.fx.delayDiv, defaultFx().delayDiv);
  assert.equal((odd.fx as unknown as Record<string, unknown>).extra, undefined);
  assert.equal(odd.updatedAt, 0);
  assert.equal(cleanPreset({ ...p, id: "not-a-uuid" }), null);
  assert.equal(cleanPreset({ ...p, name: "   " }), null);
  assert.equal(cleanPreset({ ...p, fx: null }), null);
  assert.equal(cleanPreset("preset"), null);
  assert.equal(cleanPreset({ ...p, name: "x".repeat(200) })?.name.length, 60);
});

test("ids and link tokens are well formed and do not repeat", () => {
  const ids = new Set(Array.from({ length: 200 }, () => newPresetId()));
  assert.equal(ids.size, 200);
  for (const id of ids) assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  const tokens = new Set(Array.from({ length: 200 }, () => newShareToken()));
  assert.equal(tokens.size, 200);
  for (const t of tokens) assert.match(t, /^[0-9a-f]{32}$/);
});

test("freeName: a taken name gets the next number", () => {
  assert.equal(freeName("Vox", []), "Vox");
  assert.equal(freeName("Vox", ["vox"]), "Vox 2");
  assert.equal(freeName("Vox 2", ["Vox", "Vox 2"]), "Vox 3");
  assert.equal(freeName("", ["My preset"]), "My preset 2");
  const long = "x".repeat(60);
  assert.equal(freeName(long, [long]).length, 60);
  assert.ok(freeName(long, [long]).endsWith(" 2"));
});

test("the preset book: save, replace, delete, and a limit", () => {
  let book = emptyBook();
  const a = makePreset("A", "Voice", rack(), 1);
  book = bookPut(book, a);
  book = bookPut(book, { ...a, name: "A renamed", updatedAt: 2 });
  assert.deepEqual(book.items.map((p) => p.name), ["A renamed"]);
  // deleting something the cloud never saw leaves nothing to clean up there
  assert.deepEqual(bookRemove(book, a.id), emptyBook());
  // deleting something that was synced remembers to delete it in the cloud
  const synced: PresetBook = { ...book, synced: { [a.id]: 2 } };
  const removed = bookRemove(synced, a.id);
  assert.deepEqual(removed, { items: [], deleted: [a.id], synced: {} });
  // saving it again cancels the pending delete
  assert.deepEqual(bookPut(removed, a).deleted, []);
  let full = emptyBook();
  for (let i = 0; i < MAX_PRESETS + 5; i++) full = bookPut(full, makePreset(`P${i}`, "Drums", defaultFx(), i));
  assert.equal(full.items.length, MAX_PRESETS);
  assert.equal(cleanBook(JSON.parse(JSON.stringify(full))).items.length, MAX_PRESETS);
  assert.deepEqual(cleanBook({ items: [a, a, { id: 1 }], deleted: [a.id, "x", newPresetId()], synced: { [a.id]: 5, bad: 1 } }).items.length, 1);
  assert.deepEqual(cleanBook(null), emptyBook());
});

test("planPresetSync: what a device last saw decides; when both changed the later edit wins", () => {
  const mk = (n: string, at: number): UserPreset => makePreset(n, "Voice", defaultFx(), at);
  const fresh = mk("new here", 10);
  const same = mk("same", 20);
  const mine = mk("edited here", 35);
  const theirs = mk("edited there", 40);
  const clashMine = mk("clash, mine later", 60);
  const clashTheirs = mk("clash, theirs later", 50);
  const goneThere = mk("deleted elsewhere", 70);
  const goneButEdited = mk("deleted elsewhere, edited here", 85);
  const onlyThere = newPresetId();
  const deletedHere = newPresetId();
  const book: PresetBook = {
    items: [fresh, same, mine, theirs, clashMine, clashTheirs, goneThere, goneButEdited],
    deleted: [deletedHere],
    synced: { [same.id]: 20, [mine.id]: 30, [theirs.id]: 40, [clashMine.id]: 1, [clashTheirs.id]: 1, [goneThere.id]: 70, [goneButEdited.id]: 80 },
  };
  const plan = planPresetSync(book, [
    { id: same.id, updatedMs: 20 },
    { id: mine.id, updatedMs: 30 },
    { id: theirs.id, updatedMs: 45 },
    { id: clashMine.id, updatedMs: 55 },
    { id: clashTheirs.id, updatedMs: 55 },
    { id: onlyThere, updatedMs: 5 },
    { id: deletedHere, updatedMs: 5 },
  ]);
  assert.deepEqual(plan.push.sort(), [fresh.id, mine.id, clashMine.id, goneButEdited.id].sort());
  assert.deepEqual(plan.pull.sort(), [theirs.id, clashTheirs.id, onlyThere].sort());
  assert.deepEqual(plan.deleteRemote, [deletedHere]);
  assert.deepEqual(plan.dropLocal, [goneThere.id]);
  // a brand-new device simply takes what the account has
  assert.deepEqual(planPresetSync(emptyBook(), [{ id: onlyThere, updatedMs: 5 }]), { push: [], pull: [onlyThere], deleteRemote: [], dropLocal: [] });
  // and one that is level does nothing
  assert.deepEqual(planPresetSync({ items: [same], deleted: [], synced: { [same.id]: 20 } }, [{ id: same.id, updatedMs: 20 }]), { push: [], pull: [], deleteRemote: [], dropLocal: [] });
});

test("share links: built for the studio, read back strictly", () => {
  const token = newShareToken();
  const link = studioLink("https://nexusproject.cc/", "preset", token);
  assert.equal(link, `https://nexusproject.cc/daw/app?preset=${token}`);
  assert.deepEqual(readStudioLink(new URL(link).search), { preset: token, join: null });
  assert.deepEqual(readStudioLink(new URL(studioLink("https://nexusproject.cc", "join", token)).search), { preset: null, join: token });
  assert.deepEqual(readStudioLink("?preset=short&join=<script>alert(1)</script>"), { preset: null, join: null });
  assert.deepEqual(readStudioLink(""), { preset: null, join: null });
});

// ---------------------------------------------------------------------------
// 1.103.0: the library's own shelf, and the two artist-style presets in the built-in list

import { STUDIO_LIBRARY, STUDIO_LIBRARY_BLURBS, STUDIO_OWNER, isStudioPresetRef, studioLibrary } from "./dawPresets.ts";
import { FX_PRESETS, getFxPreset } from "./dawSounds.ts";
import { cleanFx } from "./daw.ts";

test("the library has Nettspend style and OsamaSon style on its shelf from the start", () => {
  assert.deepEqual(
    STUDIO_LIBRARY.map((p) => p.name),
    ["Nettspend style", "OsamaSon style"],
  );
  for (const p of STUDIO_LIBRARY) {
    assert.ok(isPresetId(p.id), p.id);
    assert.equal(p.ownerId, STUDIO_OWNER.id);
    assert.equal(p.ownerName, "999 Studio");
    assert.equal(p.category, "Voice");
    // a full, valid rack that survives cleaning unchanged, with AutoPitch in it
    assert.deepEqual(cleanFx(p.fx), p.fx);
    assert.equal(p.fx.preset, "");
    assert.equal(p.fx.tuneOn, true);
    assert.ok(rackModules(p.fx).length >= 6, rackModules(p.fx).join());
    assert.ok(STUDIO_LIBRARY_BLURBS[p.id]?.length > 20);
    // applying one marks the track with it, and that mark is recognised
    assert.equal(applyPreset(p).preset, userPresetRef(p.id));
    assert.ok(isStudioPresetRef(applyPreset(p).preset));
    // …and it can be kept as one of my own
    assert.ok(cleanPreset({ ...p }));
  }
  assert.equal(new Set(STUDIO_LIBRARY.map((p) => p.id)).size, STUDIO_LIBRARY.length);
  assert.ok(!isStudioPresetRef("user:00000000-0000-4000-8000-000000000000") && !isStudioPresetRef("vox-clean") && !isStudioPresetRef(""));
  // The two are not the same sound.
  const [n, o] = STUDIO_LIBRARY;
  assert.ok(n.fx.reverbAmt > o.fx.reverbAmt + 0.2 && o.fx.driveAmt > n.fx.driveAmt + 0.2);
});

test("studioLibrary: the shelf follows the library's search box", () => {
  assert.equal(studioLibrary("").length, 2);
  assert.equal(studioLibrary("   ").length, 2);
  assert.deepEqual(studioLibrary("netts").map((p) => p.name), ["Nettspend style"]);
  assert.deepEqual(studioLibrary("OSAMA").map((p) => p.name), ["OsamaSon style"]);
  assert.equal(studioLibrary("style").length, 2);
  assert.equal(studioLibrary("999 studio").length, 2);
  assert.equal(studioLibrary("piano").length, 0);
});

test("Yeat style and Juice WRLD style are in the built-in voice presets", () => {
  const yeat = getFxPreset("vox-style-yeat");
  const juice = getFxPreset("vox-style-juice");
  assert.deepEqual([yeat?.name, yeat?.category, juice?.name, juice?.category], ["Yeat style", "Voice", "Juice WRLD style", "Voice"]);
  const y = fxFromPreset("vox-style-yeat");
  const j = fxFromPreset("vox-style-juice");
  assert.deepEqual(cleanFx(y), y);
  assert.deepEqual(cleanFx(j), j);
  assert.deepEqual([y.tuneOn, y.tuneStyle, y.driveOn, y.delayDiv], [true, "hard", true, "1/8"]);
  assert.deepEqual([j.tuneOn, j.tuneStyle, j.driveOn, j.delayDiv], [true, "classic", false, "1/4"]);
  assert.equal(FX_PRESETS.filter((p) => p.category === "Voice").length, 19);
  assert.equal(FX_PRESETS.length, 46);
  // No preset anywhere shares a name with another, so a list never shows two that look the same.
  const names = [...FX_PRESETS.map((p) => p.name), ...STUDIO_LIBRARY.map((p) => p.name)];
  assert.equal(new Set(names).size, names.length);
});

test("rackModules names the noise remover and the de-esser, and leaves out an EQ or filter that is switched off", () => {
  const fx = { ...defaultFx(), gateOn: true, deessOn: true, eqHigh: 0.3, cutoff: 0.5 };
  assert.deepEqual(rackModules(fx), ["Noise remover", "EQ", "De-esser", "Filter"]);
  assert.deepEqual(rackModules({ ...fx, eqOn: false, filterOn: false }), ["Noise remover", "De-esser"]);
});
