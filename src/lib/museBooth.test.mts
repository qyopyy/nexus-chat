import assert from "node:assert/strict";
import test from "node:test";
import { CLIP_SECONDS, boothTags, clipCaption, nextHeart, ownSoundFile, soundOffset } from "./museBooth.ts";

test("booth sounds are local audio files, not streaming links", () => {
  assert.equal(ownSoundFile("demo.mp3", "audio/mpeg").ok, true);
  assert.equal(ownSoundFile("clip from youtube.mp3", "audio/mpeg").ok, false);
  assert.equal(ownSoundFile("notes.txt", "text/plain").ok, false);
});

test("captions stay short and clips are fifteen seconds", () => {
  assert.equal(CLIP_SECONDS, 15);
  assert.equal(clipCaption("  hello   world  "), "hello world");
  assert.equal(clipCaption("x".repeat(120)).length, 80);
});

test("booth tags, sound offset, and hearts stay inside their limits", () => {
  assert.deepEqual(boothTags("hi #Night #night #Crew extra #ok #nope"), ["#night", "#crew", "#ok"]);
  assert.equal(soundOffset(12.8), 12);
  assert.equal(soundOffset(-4), 0);
  assert.equal(soundOffset(400), 90);
  assert.equal(nextHeart(0), 1);
  assert.equal(nextHeart(999), 999);
});
