import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LAST_GOOD_MIC_KEY,
  describeInput,
  detectInputBrand,
  detectInputKind,
  formatTrackInfo,
  lastGoodMicId,
  nextSilenceState,
  pickFallbackInput,
  silenceRecoveryDone,
  silenceRecoveryDue,
  rememberLastGoodMic,
} from "./inputDetect.ts";
import type { MicDevice } from "./microphone.ts";

test("audio interfaces get their own kind, ahead of plain USB", () => {
  assert.equal(detectInputKind("Focusrite Scarlett 2i2 USB", "abc"), "interface");
  assert.equal(detectInputKind("GoXLR Mini", "abc"), "interface");
  assert.equal(detectInputKind("Universal Audio Apollo Twin", "abc"), "interface");
  assert.equal(detectInputKind("PreSonus AudioBox USB 96", "abc"), "interface");
  // not interfaces: the 1.35.0 classification still applies
  assert.equal(detectInputKind("Blue Yeti USB Microphone", "abc"), "usb");
  assert.equal(detectInputKind("AirPods Pro", "abc"), "bluetooth");
  assert.equal(detectInputKind("Default - Scarlett 2i2", "default"), "default");
});

test("brand + model detection for the mics people actually plug in", () => {
  assert.deepEqual(detectInputBrand("Shure SM7B"), { brand: "Shure", model: "SM7B" });
  assert.deepEqual(detectInputBrand("MV7+ / SM58"), { brand: "Shure", model: "SM58" });
  assert.deepEqual(detectInputBrand("Blue Yeti Stereo Microphone"), { brand: "Blue", model: "Yeti" });
  assert.deepEqual(detectInputBrand("AirPods Pro (Hands-Free)"), { brand: "Apple", model: "AirPods Pro" });
  assert.deepEqual(detectInputBrand("Scarlett 2i2 USB"), { brand: "Focusrite", model: "Scarlett" });
  assert.deepEqual(detectInputBrand("GoXLR Mini Broadcast Mixer"), { brand: "TC Helicon", model: "GoXLR" });
  assert.equal(detectInputBrand("Generic USB Mic"), null);
  assert.equal(detectInputBrand(""), null);
  assert.equal(detectInputBrand(null), null);
});

test("describeInput combines kind, kind label and title", () => {
  const d = describeInput("Focusrite Scarlett 2i2 USB", "abc");
  assert.equal(d.kind, "interface");
  assert.equal(d.kindLabel, "Audio interface");
  assert.equal(d.title, "Focusrite Scarlett");
  const plain = describeInput("Built-in Microphone", "xyz");
  assert.equal(plain.kind, "builtin");
  assert.equal(plain.title, null);
});

test("track info formats sample rate and channels", () => {
  assert.equal(formatTrackInfo({ sampleRate: 48000, channelCount: 2 }), "48 kHz · stereo");
  assert.equal(formatTrackInfo({ sampleRate: 44100, channelCount: 1 }), "44.1 kHz · mono");
  assert.equal(formatTrackInfo({ sampleRate: 16000 }), "16 kHz");
  assert.equal(formatTrackInfo({ channelCount: 2 }), "stereo");
  assert.equal(formatTrackInfo({}), null);
  assert.equal(formatTrackInfo(null), null);
  assert.equal(formatTrackInfo(undefined), null);
});

test("silence tracker warns only after sustained silence while the mic should be live", () => {
  const opts = { active: true, afterMs: 15_000 };
  let s = nextSilenceState({ silentSince: null, warned: false, recovered: false }, 0.0002, 1_000, opts);
  assert.deepEqual(s, { silentSince: 1_000, warned: false, recovered: false });
  s = nextSilenceState(s, 0.0001, 10_000, opts);
  assert.equal(s.warned, false);
  s = nextSilenceState(s, 0.0001, 16_500, opts);
  assert.equal(s.warned, true);
  // real signal clears the warning
  s = nextSilenceState(s, 0.05, 17_000, opts);
  assert.deepEqual(s, { silentSince: null, warned: false, recovered: false });
  // silence while muted (inactive) never warns and resets the tracker
  let m = nextSilenceState({ silentSince: null, warned: false, recovered: false }, 0, 2_000, { active: false });
  assert.deepEqual(m, { silentSince: null, warned: false, recovered: false });
  m = nextSilenceState({ silentSince: 2_000, warned: true, recovered: true }, 0, 99_000, { active: false });
  assert.deepEqual(m, { silentSince: null, warned: false, recovered: false });
});

test("silence recovery is due exactly once per silence episode", () => {
  const opts = { active: true, afterMs: 15_000 };
  let s = nextSilenceState({ silentSince: null, warned: false, recovered: false }, 0, 1_000, opts);
  assert.equal(silenceRecoveryDue(s), false);
  s = nextSilenceState(s, 0, 20_000, opts);
  assert.equal(s.warned, true);
  assert.equal(silenceRecoveryDue(s), true);
  // spending the attempt stops further recovery for this episode
  s = silenceRecoveryDone(s);
  assert.equal(silenceRecoveryDue(s), false);
  s = nextSilenceState(s, 0, 60_000, opts);
  assert.equal(s.warned, true);
  assert.equal(silenceRecoveryDue(s), false);
  // a fresh episode (real signal, then silence again) re-arms recovery
  s = nextSilenceState(s, 0.05, 61_000, opts);
  assert.deepEqual(s, { silentSince: null, warned: false, recovered: false });
  s = nextSilenceState(s, 0, 62_000, opts);
  s = nextSilenceState(s, 0, 90_000, opts);
  assert.equal(silenceRecoveryDue(s), true);
});

const dev = (deviceId: string, kind: MicDevice["kind"]): MicDevice => ({ deviceId, label: deviceId, kind, displayName: deviceId });

test("fallback pick skips the gone device and prefers the system default route", () => {
  const devices = [dev("gone", "usb"), dev("d2", "builtin"), dev("default", "default")];
  assert.equal(pickFallbackInput(devices, "gone")?.deviceId, "default");
  assert.equal(pickFallbackInput([dev("gone", "usb"), dev("d2", "builtin")], "gone")?.deviceId, "d2");
  assert.equal(pickFallbackInput([dev("gone", "usb")], "gone"), null);
  assert.equal(pickFallbackInput([], "gone"), null);
});

test("last good mic is remembered per browser; the default route is never stored", () => {
  const store = new Map<string, string>();
  const storage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  };
  assert.equal(lastGoodMicId(storage), null);
  rememberLastGoodMic("mic-123", storage);
  assert.equal(store.get(LAST_GOOD_MIC_KEY), "mic-123");
  assert.equal(lastGoodMicId(storage), "mic-123");
  rememberLastGoodMic("default", storage);
  assert.equal(lastGoodMicId(storage), "mic-123");
  rememberLastGoodMic(null, storage);
  assert.equal(lastGoodMicId(storage), "mic-123");
});
