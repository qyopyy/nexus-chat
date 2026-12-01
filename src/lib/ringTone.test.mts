import test from "node:test";
import assert from "node:assert/strict";
import { beepWav, wavDataUri } from "./ringTone.ts";

test("the ring tone is a wav with sound in it", () => {
  const wav = beepWav();
  assert.equal(String.fromCharCode(wav[0], wav[1], wav[2], wav[3]), "RIFF");
  assert.ok(wav.length > 44);
  const view = new DataView(wav.buffer);
  let loud = 0;
  for (let i = 44; i < wav.length; i += 2) if (Math.abs(view.getInt16(i, true)) > 1000) loud++;
  assert.ok(loud > 20);
  assert.equal(wavDataUri(wav).startsWith("data:audio/wav;base64,"), true);
});
