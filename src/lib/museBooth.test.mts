import assert from "node:assert/strict";
import test from "node:test";
import { CLIP_SECONDS, clipCaption, ownSoundFile } from "./museBooth.ts";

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
