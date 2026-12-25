/**
 * Chat Lock (1.93.0) — hide chosen chats from the chat list behind a
 * device-local PIN. Honest scope, stated in the UI: the PIN lives only
 * on this device (salted SHA-256, never sent anywhere), it only hides
 * chats from THIS device's list, and it is not account security —
 * messages still arrive and the account is untouched. Forgetting the
 * PIN means the chats stay hidden on this device until the PIN record
 * is cleared from Settings → Chat (which also unlocks everything).
 */

const PIN_KEY = "nexus.chatlock.pin.v1";
const SESSION_KEY = "nexus.chatlock.unlocked";

/** A lock PIN is 4–6 digits. */
export function validPinFormat(pin: string): boolean {
  return /^\d{4,6}$/.test(pin ?? "");
}

/** Pure toggle for the locked-id set (used by the chat prefs store). */
export function toggleLockedId(ids: readonly string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [id, ...ids];
}

type PinRecord = { salt: string; hash: string };

function readRecord(): PinRecord | null {
  try {
    const raw = localStorage.getItem(PIN_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw) as Partial<PinRecord>;
    return typeof o.salt === "string" && typeof o.hash === "string" ? { salt: o.salt, hash: o.hash } : null;
  } catch {
    return null;
  }
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function hasChatLockPin(): boolean {
  return readRecord() != null;
}

export async function setChatLockPin(pin: string): Promise<boolean> {
  if (!validPinFormat(pin)) return false;
  try {
    const saltBytes = crypto.getRandomValues(new Uint8Array(16));
    const salt = [...saltBytes].map((b) => b.toString(16).padStart(2, "0")).join("");
    const hash = await sha256Hex(`${salt}:${pin}`);
    localStorage.setItem(PIN_KEY, JSON.stringify({ salt, hash }));
    return true;
  } catch {
    return false;
  }
}

export async function verifyChatLockPin(pin: string): Promise<boolean> {
  const rec = readRecord();
  if (!rec || !validPinFormat(pin)) return false;
  try {
    return (await sha256Hex(`${rec.salt}:${pin}`)) === rec.hash;
  } catch {
    return false;
  }
}

/** Remove the PIN entirely (Settings → Chat). Locked chats reappear. */
export function clearChatLockPin(): void {
  try {
    localStorage.removeItem(PIN_KEY);
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* private mode */
  }
}

/** Session-only unlock: a full app reload locks the list again. */
export function isChatLockUnlocked(): boolean {
  try {
    return sessionStorage.getItem(SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

export function setChatLockUnlocked(v: boolean): void {
  try {
    if (v) sessionStorage.setItem(SESSION_KEY, "1");
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* private mode */
  }
}
