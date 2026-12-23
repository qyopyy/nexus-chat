"use client";

// SHA-256 hashes recorded at upload time (Drive round 2, 1.69.0).
// vault_files has no metadata column and this batch ships no schema
// change for hashes, so the record lives on this device, keyed by file
// id: { fileId: hex }. The details sheet labels it honestly —
// "recorded at upload · this device".

const KEY = "nexus.drive.hashes.v1";
const MAX = 400;

type Map_ = Record<string, string>;

function read(): Map_ {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as unknown;
    if (!v || typeof v !== "object") return {};
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, x]) => typeof x === "string" && /^[0-9a-f]{64}$/.test(x as string))) as Map_;
  } catch {
    return {};
  }
}

export function recordUploadHash(fileId: string, hex: string) {
  if (!/^[0-9a-f]{64}$/.test(hex)) return;
  try {
    const m = read();
    m[fileId] = hex;
    const keys = Object.keys(m);
    if (keys.length > MAX) for (const k of keys.slice(0, keys.length - MAX)) delete m[k];
    localStorage.setItem(KEY, JSON.stringify(m));
  } catch {
    /* private mode / quota: the hash is a nice-to-have, never block an upload */
  }
}

export const uploadHashFor = (fileId: string): string | null => read()[fileId] ?? null;
export const shortHash = (hex: string) => `${hex.slice(0, 12)}…${hex.slice(-8)}`;
