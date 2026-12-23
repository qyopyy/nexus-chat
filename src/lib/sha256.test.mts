import test from "node:test";
import assert from "node:assert/strict";
import { Sha256, sha256Hex, sha256HexOfBlob } from "./sha256.ts";

const enc = (s: string) => new TextEncoder().encode(s);

test("standard vectors", () => {
  assert.equal(sha256Hex(enc("")), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  assert.equal(sha256Hex(enc("abc")), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(
    sha256Hex(enc("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq")),
    "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1",
  );
  assert.equal(sha256Hex(new Uint8Array(1_000_000).fill(0x61)), "cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0");
});

test("chunked updates match one-shot, including block boundaries", () => {
  const data = new Uint8Array(10_000);
  for (let i = 0; i < data.length; i++) data[i] = (i * 31 + 7) & 0xff;
  const want = sha256Hex(data);
  for (const step of [1, 3, 63, 64, 65, 127, 1000]) {
    const h = new Sha256();
    for (let off = 0; off < data.length; off += step) h.update(data.subarray(off, Math.min(data.length, off + step)));
    assert.equal(h.digestHex(), want, `step ${step}`);
  }
});

test("matches crypto.subtle on random data and streams a Blob", async () => {
  const data = new Uint8Array(123_457);
  for (let off = 0; off < data.length; off += 32_768) globalThis.crypto.getRandomValues(data.subarray(off, off + 32_768));
  const subtle = await globalThis.crypto.subtle.digest("SHA-256", data);
  const want = [...new Uint8Array(subtle)].map((b) => b.toString(16).padStart(2, "0")).join("");
  assert.equal(sha256Hex(data), want);
  assert.equal(await sha256HexOfBlob(new Blob([data])), want);
});
