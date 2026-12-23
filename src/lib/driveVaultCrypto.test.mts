import test from "node:test";
import assert from "node:assert/strict";
import {
  decryptFromVault, deriveVaultKey, encryptForVault, makeVaultCheck, newVaultSalt, packEnvelope,
  readVaultMeta, unpackEnvelope, verifyVaultCheck, type VaultEnvelopeHeader,
} from "./driveVaultCrypto.ts";

const header: VaultEnvelopeHeader = { v: 1, iv: "AAAAAAAAAAAAAAAA", metaIv: "AAAAAAAAAAAAAAAA", meta: "AAAA" };

test("envelope layout round-trips and rejects foreign data", () => {
  const cipher = new Uint8Array([9, 8, 7, 6]);
  const packed = packEnvelope(header, cipher);
  const out = unpackEnvelope(packed);
  assert.deepEqual(out.header, header);
  assert.deepEqual([...out.ciphertext], [9, 8, 7, 6]);
  assert.throws(() => unpackEnvelope(new TextEncoder().encode("plain text file")), /Not a Private Vault file/);
  assert.throws(() => unpackEnvelope(new Uint8Array(4)), /Not a Private Vault file/);
  const damaged = packed.slice();
  damaged[7] = 0xff; // absurd header length
  assert.throws(() => unpackEnvelope(damaged), /damaged/);
});

test("encrypt/decrypt round-trip; the blob leaks neither name nor content", async () => {
  const salt = newVaultSalt();
  const key = await deriveVaultKey("correct horse battery staple", salt);
  const file = new Blob([new Uint8Array([1, 2, 3, 4, 5])], { type: "audio/wav" });
  const env = await encryptForVault(key, file, "Secret Mix.wav", "audio/wav");
  const asText = new TextDecoder().decode(env);
  assert.equal(asText.includes("Secret Mix"), false); // the real name is ciphertext, not plaintext
  assert.equal(asText.includes("audio/wav"), false);

  const meta = await readVaultMeta(key, env);
  assert.deepEqual(meta, { name: "Secret Mix.wav", mime: "audio/wav", size: 5 });

  const back = await decryptFromVault(key, env);
  assert.equal(back.name, "Secret Mix.wav");
  assert.equal(back.mime, "audio/wav");
  assert.deepEqual([...new Uint8Array(await back.blob.arrayBuffer())], [1, 2, 3, 4, 5]);

  const wrong = await deriveVaultKey("tr0ub4dor", salt);
  await assert.rejects(() => decryptFromVault(wrong, env), /Wrong passphrase/);
  await assert.rejects(() => readVaultMeta(wrong, env));
});

test("tampered ciphertext fails authentication", async () => {
  const key = await deriveVaultKey("pw", newVaultSalt());
  const env = await encryptForVault(key, new Blob(["hello"]), "a.txt", "text/plain");
  const tampered = env.slice();
  tampered[tampered.length - 1] = tampered[tampered.length - 1]! ^ 0xff;
  await assert.rejects(() => decryptFromVault(key, tampered), /Wrong passphrase|damaged/);
});

test("unlock verifier accepts only the setup passphrase", async () => {
  const salt = newVaultSalt();
  const key = await deriveVaultKey("open sesame", salt);
  const check = await makeVaultCheck(key);
  assert.equal(await verifyVaultCheck(key, check), true);
  const other = await deriveVaultKey("open sesami", salt);
  assert.equal(await verifyVaultCheck(other, check), false);
  const otherSalt = await deriveVaultKey("open sesame", newVaultSalt());
  assert.equal(await verifyVaultCheck(otherSalt, check), false);
});
