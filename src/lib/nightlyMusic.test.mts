import assert from "node:assert/strict";
import test from "node:test";
import {
  PROG_PRESETS,
  TAG_STYLES,
  LUFS_TARGETS,
  beatTagFilename,
  beatTagText,
  checkCoverArt,
  chordsFor,
  integratedLufs,
  lineSyllables,
  loadChordProg,
  loadLyricSections,
  lufsVerdict,
  lyricStats,
  midiBase64,
  progressionToMidiBytes,
  rhymeKey,
  rhymeScheme,
  syllableCount,
  truePeakDb,
} from "./nightlyMusic.ts";

test("chordsFor resolves C major I–V–vi–IV to C, G, Am, F with correct notes", () => {
  const chords = chordsFor("C", "major", ["I", "V", "vi", "IV"]);
  assert.deepEqual(chords.map((c) => c.name), ["C", "G", "Am", "F"]);
  assert.deepEqual(chords[0].notes, ["C4", "E4", "G4"]);
  assert.deepEqual(chords[0].midiNotes, [60, 64, 67]);
  assert.deepEqual(chords[1].notes, ["G4", "B4", "D5"]);
  assert.deepEqual(chords[2].notes, ["A4", "C5", "E5"]);
  assert.deepEqual(chords[3].notes, ["F4", "A4", "C5"]);
});

test("chordsFor handles minor keys, sevenths and presets", () => {
  const minor = chordsFor("A", "minor", ["i", "VI", "III", "VII"]);
  assert.deepEqual(minor.map((c) => c.name), ["Am", "F", "C", "G"]);
  const jazzy = chordsFor("C", "major", ["ii", "V", "I"], true);
  assert.equal(jazzy[0].midiNotes.length, 4);
  assert.equal(jazzy[0].name, "Dm7");
  assert.equal(jazzy[2].name, "Cmaj7");
  assert.ok(PROG_PRESETS.length >= 5);
  assert.ok(PROG_PRESETS.some((p) => p.id === "pop" && p.numerals.join(" ") === "I V vi IV"));
  assert.deepEqual(chordsFor("NotAKey", "major", ["I"]), []);
});

test("progressionToMidiBytes emits a valid SMF header and track", () => {
  const chords = chordsFor("C", "major", ["I", "V", "vi", "IV"]);
  const bytes = progressionToMidiBytes({ bpm: 120, chords, beatsPerChord: 4 });
  const head = String.fromCharCode(...bytes.slice(0, 4));
  assert.equal(head, "MThd");
  const asText = String.fromCharCode(...bytes);
  assert.ok(asText.includes("MTrk"));
  // Format 0, one track, 480 ticks per quarter.
  assert.equal(bytes[8], 0);
  assert.equal(bytes[9], 0);
  assert.equal(bytes[10], 0);
  assert.equal(bytes[11], 1);
  assert.equal(bytes[12], 0x01);
  assert.equal(bytes[13], 0xe0);
  // Tempo meta event for 120 bpm = 500000 µs per quarter = 0x07A120.
  assert.ok(asText.includes("\xff\x51\x03\x07\xa1\x20"));
  // Note on for middle C (60) at velocity 96.
  assert.ok(bytes.some((b, i) => b === 0x90 && bytes[i + 1] === 60 && bytes[i + 2] === 96));
  // End of track.
  assert.deepEqual([...bytes.slice(-3)], [0xff, 0x2f, 0x00]);
  const b64 = midiBase64(bytes);
  assert.equal(b64.slice(0, 4), "TVRo"); // "MThd" in base64
  assert.equal(Buffer.from(b64, "base64").length, bytes.length);
});

test("syllableCount matches the documented values", () => {
  assert.equal(syllableCount("hello"), 2);
  assert.equal(syllableCount("tonight"), 2);
  assert.equal(syllableCount("sky"), 1);
  assert.equal(syllableCount(""), 0);
  assert.equal(lineSyllables("hello tonight sky"), 5);
});

test("rhymeKey and rhymeScheme detect an ABAB scheme", () => {
  assert.equal(rhymeKey("night"), "ight");
  assert.equal(rhymeKey("Light!"), "ight");
  assert.equal(rhymeKey("away"), "ay");
  const scheme = rhymeScheme([
    "city sleeps at night",
    "chasing yesterday",
    "neon in the light",
    "take me far away",
  ]);
  assert.equal(scheme, "ABAB");
  assert.equal(rhymeScheme(["one line", "one line"]), "AA");
});

test("lyricStats aggregates lines, words, syllables and per-section schemes", () => {
  const stats = lyricStats([
    {
      id: "v1",
      kind: "verse",
      title: "Verse 1",
      lines: ["hello tonight", "under the sky"],
    },
    { id: "h1", kind: "hook", title: "Hook", lines: ["we run all night", "into the light"] },
  ]);
  assert.equal(stats.lines, 4);
  assert.equal(stats.words, 12);
  assert.equal(stats.sections[0].scheme, "AB");
  assert.equal(stats.sections[1].scheme, "AA");
  assert.ok(stats.avgSyllables > 0);
});

test("beat tag text and filename", () => {
  assert.ok(TAG_STYLES.includes("classic shout"));
  assert.equal(beatTagText({ producer: "Qyopy", style: "classic shout" }), "Qyopy on the beat!");
  assert.equal(beatTagText({ producer: "Qyopy", shout: "Qyopy did it", style: "whisper" }), "qyopy did it…");
  assert.equal(beatTagFilename("Qyopy Prod!", 140, "C"), "qyopy-prod-tag-140bpm-c.wav");
  assert.equal(beatTagFilename("MA  Beats", 150, "F#"), "ma-beats-tag-150bpm-fsharp.wav");
  assert.equal(beatTagFilename("!!!", 0, ""), "producer-tag-0bpm-unknown-key.wav");
});

test("integratedLufs rates a full-scale 1 kHz sine in the expected range and nulls silence", () => {
  const sampleRate = 44100;
  const sine = new Float32Array(sampleRate);
  for (let i = 0; i < sampleRate; i++) sine[i] = Math.sin((2 * Math.PI * 1000 * i) / sampleRate);
  const lufs = integratedLufs(sine, sampleRate);
  assert.ok(lufs !== null);
  assert.ok(lufs > -6 && lufs < -2, `expected between -6 and -2 LUFS, got ${lufs}`);
  assert.equal(integratedLufs(new Float32Array(4410), sampleRate), null);
  assert.equal(integratedLufs(new Float32Array(0), sampleRate), null);
});

test("truePeakDb and lufsVerdict", () => {
  const peak = truePeakDb(new Float32Array([0.5, -0.5, 0.25]));
  assert.ok(Math.abs(peak - -6.02) < 0.1, `expected ≈ -6.02 dB, got ${peak}`);
  assert.equal(truePeakDb(new Float32Array(0)), Number.NEGATIVE_INFINITY);
  assert.ok(LUFS_TARGETS.some((t) => t.id === "streaming" && t.lufs === -14));
  assert.ok(LUFS_TARGETS.some((t) => t.id === "loud" && t.lufs === -9));
  assert.equal(lufsVerdict(-14.2, -14).label, "On target");
  assert.equal(lufsVerdict(-9, -14).label, "Too loud");
  assert.equal(lufsVerdict(-20, -14).label, "Too quiet");
  assert.equal(lufsVerdict(-9, -14).delta, 5);
  assert.equal(lufsVerdict(null, -14).label, "Silent / no signal");
});

test("checkCoverArt passes good art and fails each broken rule", () => {
  const good = checkCoverArt({ width: 3000, height: 3000, bytes: 5 * 1024 * 1024, format: "jpg" });
  assert.equal(good.ok, true);
  assert.ok(good.checks.every((c) => c.ok));
  assert.ok(good.checks.some((c) => c.id === "color-mode" && /RGB assumed/.test(c.detail)));

  const notSquare = checkCoverArt({ width: 3000, height: 2000, bytes: 1024, format: "png" });
  assert.equal(notSquare.ok, false);
  assert.equal(notSquare.checks.find((c) => c.id === "square")?.ok, false);

  const tooSmall = checkCoverArt({ width: 1000, height: 1000, bytes: 1024, format: "jpg" });
  assert.equal(tooSmall.checks.find((c) => c.id === "min-resolution")?.ok, false);

  const badFormat = checkCoverArt({ width: 3000, height: 3000, bytes: 1024, format: "gif" });
  assert.equal(badFormat.checks.find((c) => c.id === "format")?.ok, false);

  const tooBig = checkCoverArt({ width: 3000, height: 3000, bytes: 30 * 1024 * 1024, format: "jpg" });
  assert.equal(tooBig.checks.find((c) => c.id === "file-size")?.ok, false);

  const huge = checkCoverArt({ width: 12000, height: 12000, bytes: 1024, format: "png" });
  assert.equal(huge.checks.find((c) => c.id === "max-resolution")?.ok, false);
});

test("localStorage helpers are safe without a browser", () => {
  assert.deepEqual(loadLyricSections(), []);
  assert.equal(loadChordProg(), null);
});
