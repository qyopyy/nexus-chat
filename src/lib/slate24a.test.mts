import assert from "node:assert/strict";
import test from "node:test";

import { chromaToKey, estimateBpmFromOnsets, foldBpm, onsetEnvelope, tapTempoBpm, blendBpm } from "./bpmKey.ts";
import { analyseLoudness, truePeakApprox, verdictFor, LOUDNESS_TARGETS } from "./loudness.ts";
import { centerCropRect, cropCoverage, cropCuts, insetRect, safeZoneFor, CROP_SPECS } from "./coverSafeZone.ts";
import { emptyTrack, formatIsrc, normalizeIsrc, tracksToCsv, validateIsrc, validateTrack, validateUpc } from "./metadataSheet.ts";
import { briefToText, daysUntil, emptyBrief, parseTags, validateBrief } from "./collabBrief.ts";
import { columnsForWidth, layoutWall, type WallPhoto } from "./photoWall.ts";
import { codeMatches, countdownTo, createGroup, derangement, indexForCode, isRevealed, validateGroupInput } from "./secretSanta.ts";
import { countdownParts, emptyRoom, inviteText, nextNewYear } from "./nyParty.ts";
import { boardToText, emptyCard, moveCard, moveCardTo, type VisionCard } from "./visionBoard.ts";
import { emptyPack, packManifest, stickerFileName, stickerOutputSize } from "./stickerPack.ts";

/* ── bpmKey ─────────────────────────────────────────────────────────── */

test("estimateBpmFromOnsets finds 120 BPM from clicks every 0.5s", () => {
  const frameSec = 0.01;
  const env = new Array(800).fill(0);
  for (let i = 0; i < env.length; i += 50) env[i] = 1;
  const bpm = estimateBpmFromOnsets(env, frameSec);
  assert.ok(Math.abs(bpm - 120) <= 3, `expected ~120, got ${bpm}`);
});

test("estimateBpmFromOnsets returns 0 for silence/flat input", () => {
  assert.equal(estimateBpmFromOnsets(new Array(200).fill(0), 0.01), 0);
  assert.equal(estimateBpmFromOnsets([], 0.01), 0);
});

test("onsetEnvelope produces frames and tap tempo + fold work", () => {
  const sr = 44100;
  const samples = new Float32Array(sr); // 1s
  samples[1000] = 0.9;
  const env = onsetEnvelope(samples, sr, 0.01);
  assert.equal(env.length, 100);
  assert.equal(tapTempoBpm([0, 500, 1000, 1500]), 120);
  assert.equal(tapTempoBpm([0]), 0);
  assert.equal(foldBpm(240), 120);
  assert.equal(foldBpm(60), 120);
  assert.equal(blendBpm(0, 128), 128);
  assert.equal(blendBpm(120, 0), 120);
});

test("chromaToKey identifies a C major profile", () => {
  // Strong C, E, G; moderate scale tones; weak chromatic tones.
  const chroma = [10, 1, 5, 1, 8, 5, 1, 9, 1, 5, 1, 4]; // C C# D D# E F F# G G# A A# B
  const key = chromaToKey(chroma);
  assert.ok(key);
  assert.equal(key.name, "C major");
});

test("chromaToKey identifies A minor and rejects silence", () => {
  const chroma = [6, 1, 5, 2, 7, 5, 1, 6, 2, 10, 1, 5]; // A-centred minor profile
  const key = chromaToKey(chroma);
  assert.ok(key);
  assert.equal(key.name, "A minor");
  assert.equal(chromaToKey(new Array(12).fill(0)), null);
  assert.equal(chromaToKey([1, 2]), null);
});

/* ── loudness ───────────────────────────────────────────────────────── */

function sine(freq: number, amp: number, sec: number, sr = 44100): Float32Array {
  const out = new Float32Array(Math.floor(sr * sec));
  for (let i = 0; i < out.length; i++) out[i] = amp * Math.sin((2 * Math.PI * freq * i) / sr);
  return out;
}

test("analyseLoudness measures a -9 dBFS RMS sine near its expected loudness", () => {
  const r = analyseLoudness([sine(1000, 0.5, 2)], 44100);
  assert.ok(r);
  assert.ok(Math.abs(r.rmsDb - -9) < 0.2, `rms ${r.rmsDb}`);
  assert.ok(Math.abs(r.peakDb - -6) < 0.2, `peak ${r.peakDb}`);
  assert.ok(r.integratedLufs > -13 && r.integratedLufs < -7, `integrated ${r.integratedLufs}`);
  assert.equal(r.durationSec, 2);
  assert.equal(analyseLoudness([], 44100), null);
});

test("truePeakApprox catches inter-sample overshoot", () => {
  // Peaks between samples: values arranged so interpolation exceeds samples.
  const samples = [0, 0.9, 0.9, 0];
  assert.ok(truePeakApprox(samples) >= 0.9);
  const r = analyseLoudness([sine(1000, 0.99, 1)], 44100);
  assert.ok(r);
  assert.ok(r.truePeakDbtp >= r.peakDb - 0.01);
});

test("verdictFor passes on-target audio and flags hot true peaks", () => {
  const spotify = LOUDNESS_TARGETS[0];
  const ok = verdictFor({ integratedLufs: -14.2, rmsDb: -14, peakDb: -3, truePeakDbtp: -1.5, durationSec: 10 }, spotify);
  assert.equal(ok.status, "pass");
  assert.ok(Math.abs(ok.gainDeltaDb - 0.2) < 0.01);
  const hot = verdictFor({ integratedLufs: -8, rmsDb: -8, peakDb: -0.2, truePeakDbtp: -0.1, durationSec: 10 }, spotify);
  assert.equal(hot.status, "clipping-risk");
  const quiet = verdictFor({ integratedLufs: -20, rmsDb: -20, peakDb: -6, truePeakDbtp: -2, durationSec: 10 }, spotify);
  assert.equal(quiet.status, "quiet");
  assert.equal(quiet.gainDeltaDb, 6);
});

/* ── coverSafeZone ──────────────────────────────────────────────────── */

test("centerCropRect crops a square to 16:9 centred", () => {
  const r = centerCropRect(1000, 1000, 16 / 9);
  assert.equal(r.w, 1000);
  assert.ok(Math.abs(r.h - 562.5) <= 1);
  assert.equal(r.x, 0);
  assert.ok(r.y > 200 && r.y < 230);
  const p = centerCropRect(1000, 500, 1);
  assert.deepEqual(p, { x: 250, y: 0, w: 500, h: 500 });
});

test("safe zones inset and coverage reports the cut", () => {
  const spec = CROP_SPECS.find((s) => s.id === "yt-thumb")!;
  const { crop, safe, coverage } = safeZoneFor(1000, 1000, spec);
  assert.ok(coverage > 0.55 && coverage < 0.57);
  assert.ok(safe.w < crop.w && safe.h < crop.h);
  assert.equal(cropCoverage(1000, 1000, insetRect({ x: 0, y: 0, w: 1000, h: 1000 }, 0)), 1);
  assert.equal(cropCuts(1000, 1000, spec), true);
  assert.equal(cropCuts(1600, 900, spec), false);
});

/* ── metadataSheet ──────────────────────────────────────────────────── */

test("ISRC validation: format, normalisation, pretty print", () => {
  assert.equal(validateIsrc("HUA252600001").ok, true);
  assert.equal(validateIsrc("hu-a25-26-00001").ok, true);
  assert.equal(normalizeIsrc("hu-a25-26-00001"), "HUA252600001");
  assert.equal(formatIsrc("HUA252600001"), "HU-A25-26-00001");
  assert.equal(validateIsrc("HUA25260001").ok, false); // 11 chars
  assert.equal(validateIsrc("H1A252600001").ok, false); // country must be letters
  assert.equal(validateIsrc("HUA2526000AB").ok, false); // designation must be digits
});

test("UPC check digit validates a known-good code and rejects a typo", () => {
  assert.equal(validateUpc("036000291452").ok, true);
  assert.equal(validateUpc("036000291453").ok, false);
  assert.equal(validateUpc("123").ok, false);
});

test("track validation + CSV export shape", () => {
  const t = emptyTrack();
  assert.ok(validateTrack(t).length >= 3);
  t.title = "Midnight Drive";
  t.primaryArtist = "Martin";
  t.genre = "Phonk";
  t.writers = "Martin K.";
  t.isrc = "HUA252600001";
  assert.deepEqual(validateTrack(t), []);
  const csv = tracksToCsv([t]);
  const lines = csv.split("\n");
  assert.equal(lines.length, 2);
  assert.ok(lines[0].includes('"ISRC"'));
  assert.ok(lines[1].includes('"HU-A25-26-00001"'));
});

/* ── collabBrief ────────────────────────────────────────────────────── */

test("parseTags dedupes, strips hashes and lowercases", () => {
  assert.deepEqual(parseTags("dark, #Phonk, dark, memphis\nwave"), ["dark", "phonk", "memphis", "wave"]);
  assert.deepEqual(parseTags(""), []);
});

test("brief deadlines and share text", () => {
  const now = new Date(2026, 11, 20, 12, 0, 0).getTime();
  assert.equal(daysUntil("2026-12-25", now), 6); // target is end-of-day, ceil counts the partial day
  assert.equal(daysUntil("2026-12-18", now), -1);
  assert.equal(daysUntil("", now), null);
  const b = emptyBrief();
  b.title = "Dark phonk beat";
  b.bpm = 140;
  b.musicalKey = "F# minor";
  b.vibeTags = ["dark"];
  assert.deepEqual(validateBrief(b), []);
  const text = briefToText(b);
  assert.ok(text.includes("Dark phonk beat"));
  assert.ok(text.includes("140 BPM"));
  b.bpm = 500;
  assert.ok(validateBrief(b).some((i) => i.includes("BPM")));
});

/* ── photoWall ──────────────────────────────────────────────────────── */

const wp = (id: string, w: number, h: number): WallPhoto => ({ id, src: "data:,", caption: id, frame: "gold", w, h });

test("layoutWall places photos in columns without overlap", () => {
  const photos = [wp("a", 100, 100), wp("b", 100, 50), wp("c", 100, 100), wp("d", 100, 50)];
  const { placed, height } = layoutWall(photos, 640, 2, 16);
  assert.equal(placed.length, 4);
  assert.ok(height > 300);
  // first two go side by side at the top
  assert.equal(placed[0].y, 16);
  assert.equal(placed[1].y, 16);
  assert.ok(placed[1].x > placed[0].x);
  // third goes under the shorter second column photo? columns: a in col0 (h~296), b col1 (h~148) -> c under b
  assert.equal(placed[2].x, placed[1].x);
});

test("columnsForWidth clamps sensibly", () => {
  assert.equal(columnsForWidth(1200, 300), 4);
  assert.equal(columnsForWidth(100, 300), 1);
  assert.equal(columnsForWidth(5000, 100), 6);
});

/* ── secretSanta ────────────────────────────────────────────────────── */

test("derangement never assigns anyone to themselves", () => {
  for (let trial = 0; trial < 50; trial++) {
    const d = derangement(8);
    assert.equal(d.length, 8);
    assert.deepEqual([...d].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 7]);
    d.forEach((v, i) => assert.notEqual(v, i));
  }
  assert.deepEqual(derangement(1), []);
  assert.deepEqual(derangement(2).sort(), [0, 1]);
  assert.notEqual(derangement(2)[0], 0);
});

test("secret santa groups: creation rules, codes and reveal gating", () => {
  assert.equal(createGroup("X", ["A", "B"], Date.now() + 1000), null); // too few
  const g = createGroup("Family", ["Anna", "Ben", "Cleo"], Date.now() + 60_000);
  assert.ok(g);
  assert.equal(g.people.length, 3);
  assert.equal(indexForCode(g, g.codes[1].toLowerCase()), 1);
  assert.equal(indexForCode(g, "SNTA-XXXX"), -1);
  assert.ok(codeMatches("SNTA-4F8K", "snta 4f8k"));
  assert.equal(isRevealed(g, Date.now()), false);
  assert.equal(isRevealed(g, g.revealAt + 1), true);
  const cd = countdownTo(Date.now() + 90_000, Date.now());
  assert.equal(cd.passed, false);
  assert.equal(cd.minutes, 1);
  assert.equal(countdownTo(Date.now() - 1).passed, true);
  assert.ok(validateGroupInput("F", ["Anna", "anna", "Ben"]).length > 0);
});

/* ── nyParty ────────────────────────────────────────────────────────── */

test("countdownParts counts down to next Jan 1 and flips at midnight", () => {
  const before = countdownParts(new Date(2026, 11, 31, 23, 0, 0));
  assert.equal(before.phase, "countdown");
  assert.equal(before.targetYear, 2027);
  assert.equal(before.hours, 1);
  assert.equal(before.totalSeconds, 3600);
  const at = countdownParts(new Date(2027, 0, 1, 0, 30, 0));
  assert.equal(at.phase, "midnight");
  assert.equal(at.targetYear, 2027);
  const after = countdownParts(new Date(2027, 0, 1, 2, 0, 0));
  assert.equal(after.phase, "countdown");
  assert.equal(after.targetYear, 2028);
});

test("nextNewYear and invite text are honest about the local room", () => {
  assert.equal(nextNewYear(new Date(2026, 5, 15)).getFullYear(), 2027);
  assert.equal(nextNewYear(new Date(2026, 11, 31, 23, 59)).getFullYear(), 2027);
  const room = emptyRoom("Flat Party");
  room.songs.push({ id: "s1", title: "Auld Lang Syne", addedBy: "Martin" });
  const text = inviteText(room);
  assert.ok(text.includes("Flat Party"));
  assert.ok(text.includes(room.code));
  assert.ok(text.includes("aren't synced"));
});

/* ── visionBoard ────────────────────────────────────────────────────── */

const vc = (text: string): VisionCard => ({ ...emptyCard(), text });

test("vision board reorder: step and absolute moves clamp", () => {
  const cards = [vc("a"), vc("b"), vc("c")];
  const up = moveCard(cards, cards[2].id, -1);
  assert.deepEqual(up.map((c) => c.text), ["a", "c", "b"]);
  const clamped = moveCard(cards, cards[0].id, -1);
  assert.deepEqual(clamped.map((c) => c.text), ["a", "b", "c"]);
  const toEnd = moveCardTo(cards, cards[0].id, 99);
  assert.deepEqual(toEnd.map((c) => c.text), ["b", "c", "a"]);
  assert.equal(cards[0].text, "a"); // original untouched
});

test("boardToText groups by category with the no-streaks framing", () => {
  const a = vc("Release an album");
  a.category = "Music";
  const b = vc("Run a 10k");
  b.category = "Health";
  const text = boardToText([a, b]);
  assert.ok(text.includes("2027 VISION BOARD"));
  assert.ok(text.includes("Music:"));
  assert.ok(text.includes("Release an album"));
  assert.ok(text.includes("No streaks"));
  assert.ok(boardToText([]).includes("nothing pinned yet"));
});

/* ── stickerPack ────────────────────────────────────────────────────── */

test("stickerOutputSize keeps aspect and adds a die-cut pad", () => {
  const s = stickerOutputSize(1000, 500, 512);
  assert.equal(s.w, 512 + s.pad * 2 - 0); // width dominates
  assert.ok(s.h < s.w);
  assert.ok(s.pad >= 8);
  const sq = stickerOutputSize(200, 200);
  assert.equal(sq.w, sq.h);
});

test("pack manifest lists files with slug names", () => {
  const pack = emptyPack();
  pack.name = "Winter Fun";
  pack.stickers.push({ id: "1", src: "data:,", caption: "Snow Day!", frame: "snow", w: 100, h: 100 });
  pack.stickers.push({ id: "2", src: "data:,", caption: "", frame: "pine", w: 100, h: 100 });
  const m = packManifest(pack);
  assert.equal(m.count, 2);
  assert.equal(m.stickers[0].file, "snow-day.png");
  assert.equal(stickerFileName(pack, pack.stickers[1], 1), "sticker-2.png");
  assert.ok(m.note.includes("transparent"));
});
