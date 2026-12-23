"use client";

// Private Vault session state (1.69.0). The derived key lives in module
// memory ONLY — never in localStorage, never in a cookie, never sent
// anywhere. localStorage holds just the KDF salt and the encrypted unlock
// check, neither of which can recover the passphrase or the key.
// Auto-lock: 10 minutes without pointer/keyboard activity locks the vault.

import { b64ToBytes, bytesToB64, deriveVaultKey, makeVaultCheck, newVaultSalt, verifyVaultCheck } from "./driveVaultCrypto";

const STORE = "nexus.drive.vault.v1";
export const VAULT_FOLDER = ".vault";
export const VAULT_AUTOLOCK_MS = 10 * 60_000;

type Stored = { salt: string; check: { iv: string; data: string } };
let key: CryptoKey | null = null;
let lastActivity = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

function readStored(): Stored | null {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE) ?? "null") as Stored | null;
    return raw && typeof raw.salt === "string" && raw.check ? raw : null;
  } catch {
    return null;
  }
}

export const vaultIsSetUp = () => readStored() !== null;
export const vaultUnlocked = () => key !== null;
export const vaultKey = () => key;

export function subscribeVault(fn: () => void) {
  subs.add(fn);
  return () => void subs.delete(fn);
}

export async function setupVault(passphrase: string): Promise<void> {
  if (passphrase.length < 8) throw new Error("Use at least 8 characters for the vault passphrase.");
  const salt = newVaultSalt();
  const k = await deriveVaultKey(passphrase, salt);
  const check = await makeVaultCheck(k);
  try {
    localStorage.setItem(STORE, JSON.stringify({ salt: bytesToB64(salt), check } satisfies Stored));
  } catch {
    throw new Error("This browser blocked local storage, so the vault can't be set up here.");
  }
  key = k;
  lastActivity = Date.now();
  emit();
}

export async function unlockVault(passphrase: string): Promise<boolean> {
  const stored = readStored();
  if (!stored) return false;
  const k = await deriveVaultKey(passphrase, b64ToBytes(stored.salt));
  if (!(await verifyVaultCheck(k, stored.check))) return false;
  key = k;
  lastActivity = Date.now();
  emit();
  return true;
}

export function lockVault() {
  if (!key) return;
  key = null;
  emit();
}

export function touchVaultActivity() {
  if (key) lastActivity = Date.now();
}

/** Lock when the idle window has passed. Returns true when it locked. */
export function vaultIdleLock(now = Date.now()): boolean {
  if (key && lastActivity && now - lastActivity > VAULT_AUTOLOCK_MS) {
    lockVault();
    return true;
  }
  return false;
}
