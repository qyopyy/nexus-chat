import test from "node:test";
import assert from "node:assert/strict";
import {
  bytesHaveScreenCaptureMarker,
  cidHardBlock,
  contentIdEnabledFor,
  fileIsRasterImage,
  fileLooksLikeScreenCapture,
  imageMagic,
  isImageAttachment,
  isScreenCaptureName,
  wavIsNonMusical,
  wavIsSilence,
} from "./contentId.ts";

function wav(samples: Float32Array) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  w(8, "WAVE");
  w(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true);
  v.setUint32(28, 16000, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, "data");
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 0x7fff, true);
  return new Uint8Array(buf);
}

test("screenshots and screen recordings are recognized by name", () => {
  assert.equal(isScreenCaptureName("Screen Recording 2024-12-16 at 9.41.03 PM.mov"), true);
  assert.equal(isScreenCaptureName("Screen_Recording_2024-12-16.mp4"), true);
  assert.equal(isScreenCaptureName("Screenshot 2024-12-16 at 10.22.05.png"), true);
  assert.equal(isScreenCaptureName("Screen Shot 2024-12-16.png"), true);
  assert.equal(isScreenCaptureName("RPReplay_Final1734.mp4"), true);
  assert.equal(isImageAttachment("Screenshot.png", ""), true);
  assert.equal(isImageAttachment("photo", "image/jpeg"), true);
  assert.equal(isScreenCaptureName("voice-1764300000000-d3.m4a"), false);
  assert.equal(isScreenCaptureName("recording-take.wav"), false);
  assert.equal(isScreenCaptureName("my-song.mp3"), false);
});

test("image bytes are not audio, even when the name says video", async () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(imageMagic(png), true);
  const file = new File([png], "Screen Recording.mp4", { type: "video/mp4" });
  assert.equal(await fileIsRasterImage(file), true);
  const heic = new Uint8Array(16);
  heic.set([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63], 0);
  assert.equal(imageMagic(heic), true);
});

test("ReplayKit and Live Photo metadata mark a screen capture", async () => {
  const bytes = new TextEncoder().encode("....com.apple.quicktime.software ReplayKit....");
  assert.equal(bytesHaveScreenCaptureMarker(bytes), true);
  const file = new File([bytes], "clip.mp4", { type: "video/mp4" });
  assert.equal(await fileLooksLikeScreenCapture(file), true);
  const song = new File([new TextEncoder().encode("ftypisom")], "song.mp4", { type: "video/mp4" });
  assert.equal(await fileLooksLikeScreenCapture(song), false);
});

test("silence and a short blip are not a soundtrack; sustained audio is", () => {
  const silence = wav(new Float32Array(8000));
  assert.equal(wavIsSilence(silence), true);
  assert.equal(wavIsNonMusical(silence), true);
  const blip = new Float32Array(8000);
  blip.fill(0.4, 0, 500);
  const ding = wav(blip);
  assert.equal(wavIsSilence(ding), false);
  assert.equal(wavIsNonMusical(ding), true);
  const music = wav(new Float32Array(8000).fill(0.2));
  assert.equal(wavIsSilence(music), false);
  assert.equal(wavIsNonMusical(music), false);
});

test("a YouTube id without a confident score does not block", () => {
  assert.equal(cidHardBlock([{ youtube_id: "abc", score: 42 }]), false);
  assert.equal(cidHardBlock([{ youtube_id: "abc", score: null }]), false);
  assert.equal(cidHardBlock([{ rule: "Block", score: 20 }]), false);
  assert.equal(cidHardBlock([{ youtube_id: "abc", score: 70 }]), true);
  assert.equal(cidHardBlock([{ rule: "Block", score: 40 }]), true);
  assert.equal(cidHardBlock([{ score: 80 }], { capture: true }), false);
  assert.equal(cidHardBlock([{ score: 90 }], { capture: true }), true);
  assert.equal(cidHardBlock([{ score: 99, own: true }]), false);
  assert.equal(cidHardBlock([{ score: 99, shield: true }]), false);
});

test("the Settings switch skips everyday uploads and leaves store checks on", () => {
  assert.equal(contentIdEnabledFor("chat", false), false);
  assert.equal(contentIdEnabledFor("video", false), false);
  assert.equal(contentIdEnabledFor("space", false), false);
  assert.equal(contentIdEnabledFor("chat", true), true);
  assert.equal(contentIdEnabledFor("chat", undefined), true);
  assert.equal(contentIdEnabledFor("release", false), true);
  assert.equal(contentIdEnabledFor("tool", false), true);
});
