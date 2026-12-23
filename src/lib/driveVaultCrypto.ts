/**
 * Private Vault envelope (Drive round 2, 1.69.0) — the byte format and the
 * WebCrypto operations behind Drive's client-side encrypted folder.
 *
 * Design:
 *  - The passphrase never leaves the device and is never stored. A key is
 *    derived with PBKDF2 (SHA-256, 210k rounds, random 16-byte salt) and
 *    kept in memory only while the vault is unlocked.
 *  - Each file is encrypted with AES-256-GCM under a fresh random IV. The
 *    stored blob is: magic "NXV1" + uint32 header length + header JSON +
 *    ciphertext. The header carries only the body IV and a small
 *    separately-encrypted metadata block (real name / mime / size) — so
 *    the real filename exists nowhere in plaintext: the vault_files row
 *    carries a generic name and the blob's header is ciphertext too. The
 *    vault list decrypts just the metadata block (a short range fetch)
 *    to show names while unlocked.
 *  - GCM authentication means a wrong key or a tampered blob fails loudly
 *    instead of returning garbage.
 *
 * The byte-layout helpers are pure and tested; the subtle-crypto calls are
 * thin wrappers over them.
 */

export const VAULT_MAGIC = "NXV1";
export const VAULT_KDF_ROUNDS = 210_000;
export type VaultEnvelopeHeader = { v: 1; iv: string; metaIv: string; meta: string };
export type VaultMeta = { name: string; mime: string; size: number };

const b64 = (bytes: Uint8Array): string => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};
const unb64 = (s: string): Uint8Array => {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
export const bytesToB64 = b64;
export const b64ToBytes = unb64;

// ------------------------------------------------------------------ layout (pure)
export function packEnvelope(header: VaultEnvelopeHeader, ciphertext: Uint8Array): Uint8Array {
  const head = new TextEncoder().encode(JSON.stringify(header));
  const out = new Uint8Array(4 + 4 + head.byteLength + ciphertext.byteLength);
  out.set(new TextEncoder().encode(VAULT_MAGIC), 0);
  new DataView(out.buffer).setUint32(4, head.byteLength);
  out.set(head, 8);
  out.set(ciphertext, 8 + head.byteLength);
  return out;
}

export function unpackEnvelope(data: Uint8Array): { header: VaultEnvelopeHeader; ciphertext: Uint8Array; headerBytes: number } {
  if (data.byteLength < 8 || new TextDecoder().decode(data.subarray(0, 4)) !== VAULT_MAGIC) throw new Error("Not a Private Vault file");
  const len = new DataView(data.buffer, data.byteOffset).getUint32(4);
  if (len <= 0 || 8 + len > data.byteLength) throw new Error("This vault file is damaged");
  let header: VaultEnvelopeHeader;
  try {
    header = JSON.parse(new TextDecoder().decode(data.subarray(8, 8 + len))) as VaultEnvelopeHeader;
  } catch {
    throw new Error("This vault file is damaged");
  }
  if (header.v !== 1 || typeof header.iv !== "string" || typeof header.meta !== "string") throw new Error("This vault file is damaged");
  return { header, ciphertext: data.subarray(8 + len), headerBytes: 8 + len };
}

// ------------------------------------------------------------------ keys
const subtle = () => {
  const c = globalThis.crypto;
  if (!c?.subtle) throw new Error("This browser can't run the Private Vault (no WebCrypto)");
  return c.subtle;
};

export async function deriveVaultKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const base = await subtle().importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return subtle().deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: VAULT_KDF_ROUNDS, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export const newVaultSalt = (): Uint8Array => globalThis.crypto.getRandomValues(new Uint8Array(16));

const gcmEncrypt = async (key: CryptoKey, iv: Uint8Array, data: Uint8Array): Promise<Uint8Array> =>
  new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, data as BufferSource));
const gcmDecrypt = async (key: CryptoKey, iv: Uint8Array, data: Uint8Array): Promise<Uint8Array> =>
  new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, data as BufferSource));

/** Encrypt a file's bytes; returns the envelope bytes to upload as an opaque blob. */
export async function encryptForVault(key: CryptoKey, file: Blob, name: string, mime: string): Promise<Uint8Array> {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const metaIv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const meta: VaultMeta = { name, mime, size: file.size };
  const metaCipher = await gcmEncrypt(key, metaIv, new TextEncoder().encode(JSON.stringify(meta)));
  const plain = new Uint8Array(await file.arrayBuffer());
  const cipher = await gcmEncrypt(key, iv, plain);
  return packEnvelope({ v: 1, iv: b64(iv), metaIv: b64(metaIv), meta: b64(metaCipher) }, cipher);
}

/** Decrypt just the metadata block from envelope bytes (a header-only range fetch is enough). */
export async function readVaultMeta(key: CryptoKey, data: Uint8Array): Promise<VaultMeta> {
  const { header } = unpackEnvelope(data);
  const plain = await gcmDecrypt(key, unb64(header.metaIv), unb64(header.meta));
  const meta = JSON.parse(new TextDecoder().decode(plain)) as VaultMeta;
  if (typeof meta.name !== "string") throw new Error("This vault file is damaged");
  return meta;
}

/** Decrypt envelope bytes back to the original file (name + mime from the encrypted metadata). */
export async function decryptFromVault(key: CryptoKey, data: Uint8Array): Promise<{ blob: Blob; name: string; mime: string }> {
  const { header, ciphertext } = unpackEnvelope(data);
  let plain: Uint8Array;
  try {
    plain = await gcmDecrypt(key, unb64(header.iv), ciphertext);
  } catch {
    throw new Error("Wrong passphrase, or this vault file is damaged");
  }
  const meta = await readVaultMeta(key, data);
  const mime = meta.mime || "application/octet-stream";
  return { blob: new Blob([plain as BlobPart], { type: mime }), name: meta.name, mime };
}

// ------------------------------------------------------------------ unlock verifier
/**
 * The unlock check: a tiny known plaintext encrypted under the derived key,
 * stored (salt + ciphertext) in localStorage. Unlocking re-derives the key
 * and tries to decrypt it — no passphrase material is ever persisted.
 */
export const VAULT_CHECK_TEXT = "nexus-drive-vault-ok";

export async function makeVaultCheck(key: CryptoKey): Promise<{ iv: string; data: string }> {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const cipher = await gcmEncrypt(key, iv, new TextEncoder().encode(VAULT_CHECK_TEXT));
  return { iv: b64(iv), data: b64(cipher) };
}

export async function verifyVaultCheck(key: CryptoKey, check: { iv: string; data: string }): Promise<boolean> {
  try {
    const plain = await gcmDecrypt(key, unb64(check.iv), unb64(check.data));
    return new TextDecoder().decode(plain) === VAULT_CHECK_TEXT;
  } catch {
    return false;
  }
}
