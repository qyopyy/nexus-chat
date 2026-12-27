"use client";

// 999 Studio (1.110.0) — Face ID, Touch ID and their relatives, as a place
// to keep a secret: what is put in comes out only after the device has
// recognised its owner. The PIN or password always works beside it.
//
//   In the iPhone app the secret is in the Keychain, bound to the faces or
//   fingers enrolled now (mobile-daw/studio-vault). iOS itself hands it over.
//   In a browser a passkey made for this device derives the key that opens it
//   (WebAuthn with the PRF extension). Browsers without PRF can still answer
//   "it is the owner", which is enough to open the app but not to decrypt a
//   song, so there songs are opened with their PIN or password.

import { b64, unb64 } from "@/lib/passCrypto";

export interface FaceInfo {
  way: "native" | "web";
  /** what it is called on this device */
  label: string;
}

interface VaultPlugin {
  available: () => Promise<{ biometry?: string }>;
  put: (o: { name: string; value: string }) => Promise<void>;
  take: (o: { name: string; reason: string }) => Promise<{ value?: string }>;
  drop: (o: { name: string }) => Promise<void>;
  cover?: (o: { on: boolean }) => Promise<void>;
}

type Cap = { isNativePlatform?: () => boolean; Plugins?: { StudioVault?: VaultPlugin } };
const cap = (): Cap | undefined => (typeof window === "undefined" ? undefined : (window as unknown as { Capacitor?: Cap }).Capacitor);
const native = (): VaultPlugin | null => (cap()?.isNativePlatform?.() ? (cap()?.Plugins?.StudioVault ?? null) : null);

/** The app for iPhone hides its picture from the app switcher itself. False where the page has to do it. */
export async function coverInSwitcher(on: boolean): Promise<boolean> {
  try {
    const v = native();
    if (!v?.cover) return false;
    await v.cover({ on });
    return true;
  } catch {
    return false;
  }
}

const webLabel = (ua: string, touch: number): string => {
  if (/iPhone/.test(ua)) return "Face ID or Touch ID";
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && touch > 1)) return "Face ID or Touch ID";
  if (/Macintosh/.test(ua)) return "Touch ID";
  if (/Windows/.test(ua)) return "Windows Hello";
  return "your fingerprint or face";
};

/** What this device can recognise its owner with, or null. Asks nobody anything. */
export async function faceInfo(): Promise<FaceInfo | null> {
  try {
    if (cap()?.isNativePlatform?.()) {
      const kind = (await native()?.available())?.biometry;
      return kind === "face" ? { way: "native", label: "Face ID" } : kind === "touch" ? { way: "native", label: "Touch ID" } : kind === "optic" ? { way: "native", label: "Optic ID" } : null;
    }
    if (!window.PublicKeyCredential || !(await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())) return null;
    return { way: "web", label: webLabel(navigator.userAgent, navigator.maxTouchPoints ?? 0) };
  } catch {
    return null;
  }
}

// -- the browser's way ------------------------------------------------------

/** One entry per secret: which passkey, the salt its key is made with, and the secret sealed with that key (none without PRF). */
interface WebEntry {
  cred: string;
  salt: string;
  sealed: string | null;
}
const LS = "daw999.face.v1";
const readAll = (): Record<string, WebEntry> => {
  try {
    const all = JSON.parse(localStorage.getItem(LS) ?? "{}") as unknown;
    return all && typeof all === "object" ? (all as Record<string, WebEntry>) : {};
  } catch {
    return {};
  }
};
const writeAll = (all: Record<string, WebEntry>) => {
  if (Object.keys(all).length) localStorage.setItem(LS, JSON.stringify(all));
  else localStorage.removeItem(LS);
};

const rnd = (n: number) => crypto.getRandomValues(new Uint8Array(n));
type Prf = { prf?: { enabled?: boolean; results?: { first?: ArrayBuffer } } };
const prfOut = (c: PublicKeyCredential): Uint8Array | null => {
  const first = (c.getClientExtensionResults() as Prf).prf?.results?.first;
  return first ? new Uint8Array(first) : null;
};
const aes = async (raw: Uint8Array) => crypto.subtle.importKey("raw", (await crypto.subtle.digest("SHA-256", raw as BufferSource)) as BufferSource, "AES-GCM", false, ["encrypt", "decrypt"]);

/** Ask for the owner with an existing passkey. The bytes its PRF makes from `salt`, or null without PRF. Throws when cancelled. */
async function ask(cred: string, salt: Uint8Array): Promise<Uint8Array | null> {
  const got = (await navigator.credentials.get({
    publicKey: {
      challenge: rnd(32) as BufferSource,
      allowCredentials: [{ type: "public-key", id: unb64(cred) as BufferSource, transports: ["internal"] }],
      userVerification: "required",
      timeout: 60_000,
      extensions: { prf: { eval: { first: salt } } } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null;
  if (!got) throw new Error("cancelled");
  return prfOut(got);
}

async function makePasskey(salt: Uint8Array): Promise<{ cred: string; out: Uint8Array | null; prf: boolean }> {
  const made = (await navigator.credentials.create({
    publicKey: {
      rp: { name: "999 Studio" },
      user: { id: rnd(16) as BufferSource, name: "999 Studio lock", displayName: "999 Studio lock" },
      challenge: rnd(32) as BufferSource,
      pubKeyCredParams: [
        { type: "public-key", alg: -7 },
        { type: "public-key", alg: -257 },
      ],
      authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" },
      timeout: 60_000,
      extensions: { prf: { eval: { first: salt } } } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null;
  if (!made) throw new Error("cancelled");
  return { cred: b64(new Uint8Array(made.rawId)), out: prfOut(made), prf: (made.getClientExtensionResults() as Prf).prf?.enabled === true || !!prfOut(made) };
}

export type FaceResult = "ok" | "cancelled" | "unsupported" | "failed";

const why = (e: unknown): FaceResult => {
  const text = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  return /NotAllowed|cancel|abort/i.test(text) ? "cancelled" : "failed";
};

/**
 * Put a secret behind the owner's face or finger. `gate`: it only has to answer yes or no (the lock of the app), so a
 * browser without PRF will do. Otherwise that browser answers "unsupported".
 */
export async function facePut(name: string, secret: Uint8Array, gate = false): Promise<FaceResult> {
  try {
    if (cap()?.isNativePlatform?.()) {
      const v = native();
      if (!v) return "unsupported";
      await v.put({ name, value: b64(secret) });
      return "ok";
    }
    const all = readAll();
    const salt = rnd(32);
    // one passkey for the whole studio: the first secret makes it, the others use it with a salt of their own
    let cred = Object.values(all)[0]?.cred ?? null;
    let out: Uint8Array | null = null;
    if (cred) out = await ask(cred, salt).catch((e) => (why(e) === "cancelled" ? Promise.reject(e) : null));
    if (!out) {
      const made = await makePasskey(salt);
      if (!gate && !made.prf) return "unsupported";
      cred = made.cred;
      out = made.out ?? (made.prf ? await ask(made.cred, salt) : null);
      if (!gate && !out) return "unsupported";
    }
    let sealed: string | null = null;
    if (out) {
      const iv = rnd(12);
      const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, await aes(out), secret as BufferSource));
      sealed = `${b64(iv)}.${b64(ct)}`;
    }
    all[name] = { cred: cred as string, salt: b64(salt), sealed };
    writeAll(all);
    return "ok";
  } catch (e) {
    return why(e);
  }
}

/** Is there something behind it? Asks nobody anything. */
export const faceHas = (name: string, known: boolean): boolean => (cap()?.isNativePlatform?.() ? known && !!native() : !!readAll()[name]);

/** The secret, after the owner has been recognised. For a `gate` in a browser without PRF an empty array: yes, it is them. */
export async function faceTake(name: string, reason: string): Promise<{ result: FaceResult; secret: Uint8Array | null }> {
  try {
    if (cap()?.isNativePlatform?.()) {
      const value = (await native()?.take({ name, reason }))?.value;
      return value ? { result: "ok", secret: unb64(value) } : { result: "failed", secret: null };
    }
    const entry = readAll()[name];
    if (!entry) return { result: "failed", secret: null };
    const out = await ask(entry.cred, unb64(entry.salt));
    if (!entry.sealed) return { result: "ok", secret: new Uint8Array(0) };
    if (!out) return { result: "failed", secret: null };
    const [iv, ct] = entry.sealed.split(".");
    return { result: "ok", secret: new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) as BufferSource }, await aes(out), unb64(ct) as BufferSource)) };
  } catch (e) {
    return { result: why(e), secret: null };
  }
}

export async function faceDrop(name: string): Promise<void> {
  try {
    if (cap()?.isNativePlatform?.()) await native()?.drop({ name });
    else {
      const all = readAll();
      delete all[name];
      writeAll(all);
    }
  } catch {
    /* nothing was kept, or it can no longer be reached: the same thing */
  }
}
