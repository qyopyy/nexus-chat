import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_SCREEN_VOLUME, clampScreenVolume, peerAudioGains, screenShareGain } from "./screenVolume.ts";

const base = {
  participantMuted: false,
  localMuted: false,
  userVolume: 1,
  screenVolume: 1,
  screenMuted: false,
  deafened: false,
};

test("screen volume clamps to 0–200%", () => {
  assert.equal(MAX_SCREEN_VOLUME, 2);
  assert.equal(clampScreenVolume(1), 1);
  assert.equal(clampScreenVolume(2), 2);
  assert.equal(clampScreenVolume(2.5), 2);
  assert.equal(clampScreenVolume(-1), 0);
  assert.equal(clampScreenVolume(Number.NaN), 1);
});

test("screen gain: mute and deafen silence the share, volume passes through", () => {
  assert.equal(screenShareGain({ volume: 1, muted: false, deafened: false }), 1);
  assert.equal(screenShareGain({ volume: 1.5, muted: false, deafened: false }), 1.5);
  assert.equal(screenShareGain({ volume: 0.25, muted: false, deafened: false }), 0.25);
  assert.equal(screenShareGain({ volume: 1, muted: true, deafened: false }), 0);
  assert.equal(screenShareGain({ volume: 1, muted: false, deafened: true }), 0);
});

test("screen gain is independent of the voice volume and local mute", () => {
  const a = peerAudioGains(base);
  assert.deepEqual(a, { voice: 1, screen: 1 });
  // turning the person down (or locally muting them) must not touch their share
  const b = peerAudioGains({ ...base, userVolume: 0.2 });
  assert.equal(b.voice, 0.2);
  assert.equal(b.screen, 1);
  const c = peerAudioGains({ ...base, localMuted: true });
  assert.equal(c.voice, 0);
  assert.equal(c.screen, 1);
  // the participant muting their own mic must not mute their shared audio either
  const d = peerAudioGains({ ...base, participantMuted: true });
  assert.equal(d.voice, 0);
  assert.equal(d.screen, 1);
});

test("voice gain is independent of the screen volume and screen mute", () => {
  const a = peerAudioGains({ ...base, screenVolume: 0.1 });
  assert.equal(a.screen, 0.1);
  assert.equal(a.voice, 1);
  const b = peerAudioGains({ ...base, screenMuted: true, screenVolume: 2 });
  assert.equal(b.screen, 0);
  assert.equal(b.voice, 1);
  const c = peerAudioGains({ ...base, userVolume: 3 });
  assert.equal(c.voice, 3);
  assert.equal(c.screen, 1);
});

test("deafen silences the share; a participant's own mute is absolute for everyone", () => {
  const a = peerAudioGains({ ...base, deafened: true });
  assert.equal(a.screen, 0);
  // mute is absolute (founder listen-in removed in 1.61.0): a muted
  // participant's mic gain is 0 no matter who is listening, while their
  // screen-share audio keeps its own independent gain
  const b = peerAudioGains({ ...base, participantMuted: true });
  assert.equal(b.voice, 0);
  assert.equal(b.screen, 1);
});
