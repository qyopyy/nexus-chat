import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FOUNDER_RANK,
  audibleVolume,
  founderPresentInCall,
  isFounderRank,
  remoteSpeakingVisible,
  shouldKeepMutedAudioFlowing,
} from "./listenIn.ts";

test("only rank 5 is founder — owner (4) and below never qualify", () => {
  assert.equal(FOUNDER_RANK, 5);
  assert.equal(isFounderRank(5), true);
  assert.equal(isFounderRank(4), false);
  assert.equal(isFounderRank(3), false);
  assert.equal(isFounderRank(0), false);
  assert.equal(isFounderRank(null), false);
  assert.equal(founderPresentInCall([0, 2, 4]), false);
  assert.equal(founderPresentInCall([0, 5, 2]), true);
  assert.equal(founderPresentInCall([]), false);
});

test("sender keeps muted audio flowing only for a founder, never while deafened", () => {
  assert.equal(shouldKeepMutedAudioFlowing({ founderPresent: true, selfMuted: true, selfDeafened: false }), true);
  assert.equal(shouldKeepMutedAudioFlowing({ founderPresent: false, selfMuted: true, selfDeafened: false }), false);
  assert.equal(shouldKeepMutedAudioFlowing({ founderPresent: true, selfMuted: false, selfDeafened: false }), false);
  assert.equal(shouldKeepMutedAudioFlowing({ founderPresent: true, selfMuted: true, selfDeafened: true }), false);
});

test("receiver: muted participant is silent for everyone except a founder viewer", () => {
  const base = { participantMuted: true, localMuted: false, userVolume: 1.4 };
  assert.equal(audibleVolume({ ...base, viewerRank: 5 }), 1.4, "founder hears at his normal per-user volume");
  assert.equal(audibleVolume({ ...base, viewerRank: 4 }), 0, "owner does NOT get listen-in");
  assert.equal(audibleVolume({ ...base, viewerRank: 3 }), 0);
  assert.equal(audibleVolume({ ...base, viewerRank: 0 }), 0);
  // unmuted participant: normal volume for everyone
  assert.equal(audibleVolume({ participantMuted: false, localMuted: false, userVolume: 0.8, viewerRank: 0 }), 0.8);
  // founder's own local mute still wins over listen-in
  assert.equal(audibleVolume({ participantMuted: true, localMuted: true, userVolume: 1, viewerRank: 5 }), 0);
});

test("founder's own mute state never enters the receiver math", () => {
  // audibleVolume has no viewerMuted input by design: the founder hears
  // muted participants whether or not he himself is muted.
  assert.equal(audibleVolume({ participantMuted: true, localMuted: false, userVolume: 1, viewerRank: 5 }), 1);
});

test("speaking ring for a muted participant shows only to a founder", () => {
  const base = { participantMuted: true, rawSpeaking: true, viewerDeafened: false };
  assert.equal(remoteSpeakingVisible({ ...base, viewerRank: 5 }), true);
  assert.equal(remoteSpeakingVisible({ ...base, viewerRank: 4 }), false);
  assert.equal(remoteSpeakingVisible({ ...base, viewerRank: 0 }), false);
  assert.equal(remoteSpeakingVisible({ participantMuted: false, rawSpeaking: true, viewerDeafened: false, viewerRank: 0 }), true);
  assert.equal(remoteSpeakingVisible({ participantMuted: false, rawSpeaking: true, viewerDeafened: true, viewerRank: 5 }), false);
  assert.equal(remoteSpeakingVisible({ participantMuted: true, rawSpeaking: false, viewerDeafened: false, viewerRank: 5 }), false);
});
