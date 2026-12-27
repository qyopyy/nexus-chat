// 999 Studio (1.110.0) — the lock of the app on this device: a PIN or a
// password, with Face ID beside it, asked for when the studio opens and when
// it comes back after a while. It keeps other people who hold the device out
// of the studio. It does not encrypt the songs: that is what locking a song
// does (dawLock.ts). No DOM in here except localStorage, so the rules are
// unit tested.

import { type LockKind, type Tries, readTries } from "./dawLock.ts";
import { type Kdf, KDF_PIN, checkKdf, deriveKey, newKdf, openJson, sealJson } from "./passCrypto.ts";

export interface AppLock {
  v: 1;
  kind: LockKind;
  kdf: Kdf;
  /** opens only with the key made from the right PIN or password */
  check: string;
  /** Face ID or its like opens it too */
  face: boolean;
  /** how many seconds the studio may be away before it asks again */
  after: number;
}

export const LOCK_AFTER = [
  { id: 0, label: "Right away" },
  { id: 60, label: "After a minute" },
  { id: 300, label: "After 5 minutes" },
  { id: 900, label: "After 15 minutes" },
] as const;

export const LS_LOCK = "daw999.lock.v1";
const LS_TRIES = "daw999.tries.";
/** set while someone who forgot it signs in again: that proves more than the lock does, so the lock goes */
const LS_FORGOT = "daw999.lock.forgot";
const WORD = "999-studio:app";

export function parseAppLock(raw: string | null | undefined): AppLock | null {
  try {
    const r = JSON.parse(raw ?? "null") as Partial<AppLock> | null;
    if (!r || r.v !== 1 || typeof r.check !== "string" || !r.check) return null;
    return { v: 1, kind: r.kind === "pin" ? "pin" : "password", kdf: checkKdf(r.kdf), check: r.check, face: r.face === true, after: LOCK_AFTER.some((o) => o.id === r.after) ? (r.after as number) : 60 };
  } catch {
    return null;
  }
}

const store = () => (typeof localStorage === "undefined" ? null : localStorage);
export function readAppLock(): AppLock | null {
  try {
    return parseAppLock(store()?.getItem(LS_LOCK));
  } catch {
    return null;
  }
}
/** Throws when the device won't keep it: a lock that is forgotten on the next start must not look like one. */
export function saveAppLock(lock: AppLock | null): void {
  if (lock) store()?.setItem(LS_LOCK, JSON.stringify(lock));
  else {
    store()?.removeItem(LS_LOCK);
    store()?.removeItem(LS_FORGOT);
    writeTries("app", null);
  }
}

export async function makeAppLock(kind: LockKind, secret: string, face: boolean, after: number): Promise<AppLock> {
  const kdf = newKdf(KDF_PIN);
  return { v: 1, kind, kdf, check: await sealJson(await deriveKey(secret, kdf), WORD, WORD), face, after };
}

export async function opensApp(lock: AppLock, secret: string): Promise<boolean> {
  const made = await deriveKey(secret, lock.kdf);
  try {
    return (await openJson<string>(made, lock.check, WORD)) === WORD;
  } catch {
    return false;
  }
}

/** Back after `away` milliseconds: ask again? */
export const relocks = (lock: Pick<AppLock, "after">, away: number): boolean => away >= lock.after * 1000;

/** Wrong tries, kept on the device so closing the app doesn't start them over. */
export function loadTries(what: string): Tries | null {
  try {
    return readTries(store()?.getItem(LS_TRIES + what));
  } catch {
    return null;
  }
}
export function writeTries(what: string, tries: Tries | null): void {
  try {
    if (tries) store()?.setItem(LS_TRIES + what, JSON.stringify(tries));
    else store()?.removeItem(LS_TRIES + what);
  } catch {
    /* counted for as long as this page is open */
  }
}

export function markForgot(): void {
  try {
    store()?.setItem(LS_FORGOT, "1");
  } catch {
    /* then the lock stays, and it says how to go on */
  }
}
/** A sign-in just succeeded. True when it was the way back in, and the lock was taken off. */
export function signedInAgain(): boolean {
  try {
    if (store()?.getItem(LS_FORGOT) !== "1") return false;
    saveAppLock(null);
    return true;
  } catch {
    return false;
  }
}
