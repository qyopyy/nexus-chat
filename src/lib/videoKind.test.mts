import test from "node:test";
import assert from "node:assert/strict";
import { mp4FileName, videoNeedsMp4 } from "./videoKind.ts";

test("MOV, HEVC, and MKV need an MP4", () => {
  assert.equal(videoNeedsMp4("clip.MOV", ""), true);
  assert.equal(videoNeedsMp4("phone.mp4", "video/mp4; codecs=hvc1"), true);
  assert.equal(videoNeedsMp4("film.mkv", "video/x-matroska"), true);
  assert.equal(videoNeedsMp4("ready.mp4", "video/mp4"), false);
  assert.equal(mp4FileName("clip.MOV"), "clip.mp4");
});
