import assert from "node:assert/strict";
import { test } from "node:test";
import {
  bossGreeting,
  effectiveChristmasSound,
  effectiveWelcomeVoice,
  effectiveWelcomeVolume,
  DEFAULT_WELCOME_VOLUME,
  pickVoice,
  planProfileBackground,
  profileBgKind,
  resolveSoundPack,
  uiSoundNotes,
  voicePreset,
} from "./soundFx.ts";

test("christmas sound + welcome voice are on by default, explicit off wins", () => {
  assert.equal(effectiveChristmasSound(null), true);
  assert.equal(effectiveChristmasSound(undefined), true);
  assert.equal(effectiveChristmasSound(true), true);
  assert.equal(effectiveChristmasSound(false), false);
  assert.equal(effectiveWelcomeVoice(null), true);
  assert.equal(effectiveWelcomeVoice(false), false);
});

test("voice presets: female is the default, all types shaped", () => {
  assert.equal(voicePreset(null).id, "female");
  assert.equal(voicePreset("bogus").id, "female");
  assert.equal(voicePreset("male").id, "male");
  assert.ok(voicePreset("deep").pitch < voicePreset("male").pitch);
  assert.ok(voicePreset("chipmunk").pitch > 1.5);
  for (const id of ["female", "male", "deep", "robot", "chipmunk", "narrator"]) {
    const v = voicePreset(id);
    assert.ok(v.pitch >= 0 && v.pitch <= 2, id);
    assert.ok(v.rate >= 0.5 && v.rate <= 1.5, id);
  }
});

test("pickVoice matches female/male device voices with graceful fallback", () => {
  const voices = [
    { name: "Microsoft David - English (United States)", lang: "en-US" },
    { name: "Microsoft Zira - English (United States)", lang: "en-US" },
    { name: "Google Deutsch", lang: "de-DE" },
  ];
  assert.match(pickVoice(voices, "female")!.name, /Zira/);
  assert.match(pickVoice(voices, "male")!.name, /David/);
  assert.match(pickVoice(voices, "deep")!.name, /David/);
  // tiny voice list: still returns something speakable
  assert.equal(pickVoice([{ name: "Only Voice", lang: "en" }], "female")!.name, "Only Voice");
  assert.equal(pickVoice([], "female"), null);
  // non-English only: falls back instead of returning null
  assert.equal(pickVoice([{ name: "Google Deutsch", lang: "de-DE" }], "male")!.name, "Google Deutsch");
});

test("boss greeting variants personalize safely", () => {
  assert.equal(bossGreeting("Martin"), "Welcome back, boss Martin.");
  assert.equal(bossGreeting(null), "Welcome back, boss.");
  assert.equal(bossGreeting("  Martin   Q  "), "Welcome back, boss Martin.");
  assert.match(bossGreeting("Martin", "christmas"), /Merry Christmas, boss Martin/);
  assert.match(bossGreeting("Martin", "classy", 9), /Good morning, Martin/);
  assert.match(bossGreeting(null, "hype"), /Welcome back, boss/);
  assert.equal(bossGreeting("🎄🎄"), "Welcome back, boss.");
});

test("sound pack resolution: explicit wins, christmas theme auto-picks christmas", () => {
  assert.equal(resolveSoundPack(null, "christmas"), "christmas");
  assert.equal(resolveSoundPack(null, "discord"), "classic");
  assert.equal(resolveSoundPack("scifi", "christmas"), "scifi");
  assert.equal(resolveSoundPack("off", "christmas"), "off");
  assert.equal(resolveSoundPack("bogus", "christmas"), "christmas");
});

test("ui sound recipes exist for every pack/event, off is silent", () => {
  const events = ["click", "send", "recv", "notify", "success", "error", "toggleOn", "toggleOff", "open", "close", "win", "lose"] as const;
  for (const pack of ["christmas", "classic", "scifi", "soft"] as const) {
    for (const e of events) assert.ok(uiSoundNotes(pack, e).length > 0, `${pack}/${e}`);
  }
  for (const e of events) assert.deepEqual(uiSoundNotes("off", e), []);
});

test("profile background kind from URL", () => {
  assert.equal(profileBgKind("https://x.supabase.co/banner-1.mp4"), "video");
  assert.equal(profileBgKind("https://x/banner.webm?token=1"), "video");
  assert.equal(profileBgKind("https://x/banner.gif"), "gif");
  assert.equal(profileBgKind("https://x/banner.jpg"), "image");
  assert.equal(profileBgKind(null), "none");
});

test("mp4 background validation: 15s max, size cap, duration required", () => {
  assert.deepEqual(planProfileBackground({ type: "video/mp4", size: 5_000_000, name: "bg.mp4" }, 15), {
    ok: true, kind: "video", ext: "mp4",
  });
  assert.equal(planProfileBackground({ type: "video/mp4", size: 5_000_000, name: "bg.mp4" }, 9.4).ok, true);
  const long = planProfileBackground({ type: "video/mp4", size: 5_000_000, name: "bg.mp4" }, 16);
  assert.equal(long.ok, false);
  if (!long.ok) assert.match(long.error, /15 seconds/);
  assert.equal(planProfileBackground({ type: "video/mp4", size: 5_000_000, name: "bg.mp4" }, null).ok, false);
  assert.equal(planProfileBackground({ type: "video/mp4", size: 30 * 1024 * 1024, name: "bg.mp4" }, 10).ok, false);
  assert.deepEqual(planProfileBackground({ type: "video/webm", size: 1000, name: "bg.webm" }, 3), {
    ok: true, kind: "video", ext: "webm",
  });
});

test("gif/image background validation", () => {
  assert.deepEqual(planProfileBackground({ type: "image/gif", size: 2_000_000, name: "bg.gif" }), {
    ok: true, kind: "gif", ext: "gif",
  });
  assert.equal(planProfileBackground({ type: "image/gif", size: 9 * 1024 * 1024, name: "bg.gif" }).ok, false);
  assert.equal(planProfileBackground({ type: "image/png", size: 2_000_000, name: "bg.png" }).ok, true);
  assert.equal(planProfileBackground({ type: "application/pdf", size: 1000, name: "bg.pdf" }).ok, false);
  assert.equal(planProfileBackground({ type: "image/png", size: 0, name: "bg.png" }).ok, false);
});

test("welcome volume defaults to half and multiplies the master volume", () => {
  assert.equal(DEFAULT_WELCOME_VOLUME, 0.5);
  assert.equal(effectiveWelcomeVolume(1, undefined), 0.5);
  assert.equal(effectiveWelcomeVolume(1, 0.5), 0.5);
  assert.equal(effectiveWelcomeVolume(0.8, 0.5), 0.4);
  assert.equal(effectiveWelcomeVolume(1, 1), 1);
  assert.equal(effectiveWelcomeVolume(0, 0.5), 0);
  assert.equal(effectiveWelcomeVolume(1, 0), 0);
  assert.equal(effectiveWelcomeVolume(2, 3), 1); // clamped
  assert.equal(effectiveWelcomeVolume(Number.NaN, Number.NaN), 0.5);
});
