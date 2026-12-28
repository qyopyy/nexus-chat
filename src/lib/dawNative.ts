"use client";

// 999 Studio (1.111.0) — the rest of what the iPhone app's own plugin
// (mobile-daw/studio-vault) does for the studio: a project file someone opens
// from Files, Mail or AirDrop, and Sign in with Apple. Face ID is in
// dawFace.ts. In a browser, or in an app from before 1.111.0, all of this
// answers "not here".

import { b64, unb64 } from "@/lib/passCrypto";
import { authProviders } from "@/lib/authProviders";
import { supabase } from "@/lib/supabase";

interface Opened {
  name?: string;
  size?: number;
}
interface StudioPlugin {
  openedFile?: () => Promise<Opened>;
  readFile?: (o: { offset: number; length: number }) => Promise<{ data?: string }>;
  doneWithFile?: () => Promise<void>;
  addListener?: (event: "fileOpened", fn: () => void) => Promise<{ remove: () => Promise<void> }> | { remove: () => Promise<void> };
  appleSignIn?: (o: { nonce: string }) => Promise<{ identityToken?: string; givenName?: string; familyName?: string }>;
}
type Cap = { isNativePlatform?: () => boolean; Plugins?: { StudioVault?: StudioPlugin } };
const cap = (): Cap | undefined => (typeof window === "undefined" ? undefined : (window as unknown as { Capacitor?: Cap }).Capacitor);
const plugin = (): StudioPlugin | null => (cap()?.isNativePlatform?.() ? (cap()?.Plugins?.StudioVault ?? null) : null);

const PIECE = 1024 * 1024;

/** The file the app was opened with, read in pieces. Null when there is none. */
export async function takeOpenedFile(onProgress?: (done: number, total: number) => void): Promise<File | null> {
  const p = plugin();
  if (!p?.openedFile || !p.readFile) return null;
  const { name, size } = await p.openedFile();
  if (!name || !size) return null;
  try {
    const parts: Uint8Array[] = [];
    let at = 0;
    while (at < size) {
      const { data } = await p.readFile({ offset: at, length: PIECE });
      const bytes = unb64(data ?? "");
      if (!bytes.length) break;
      parts.push(bytes);
      at += bytes.length;
      onProgress?.(at, size);
    }
    if (at !== size) throw new Error(`Only a part of ${name} could be read. Open it again from Files.`);
    return new File(parts as BlobPart[], name);
  } finally {
    await p.doneWithFile?.().catch(() => undefined);
  }
}

/** Called whenever a file is opened with the studio, now or before the page was there. Returns how to stop. */
export function onFileOpened(fn: () => void): () => void {
  const p = plugin();
  if (!p?.addListener) return () => undefined;
  let stop: { remove: () => Promise<void> } | null = null;
  let gone = false;
  void Promise.resolve(p.addListener("fileOpened", fn)).then((h) => {
    if (gone) void h.remove();
    else stop = h;
  });
  return () => {
    gone = true;
    void stop?.remove();
  };
}

/** Can someone sign in with Apple here? Only once it is switched on for this Nexus, and in a browser only where that is set up as well. */
export async function appleReady(): Promise<"app" | "web" | null> {
  const native = plugin();
  const web = process.env.NEXT_PUBLIC_APPLE_WEB_SIGN_IN === "1" && !cap()?.isNativePlatform?.();
  if (!native?.appleSignIn && !web) return null;
  const on = (await authProviders())?.on.has("apple");
  return on ? (native?.appleSignIn ? "app" : "web") : null;
}

/** Null when it worked or was called off, otherwise what to say. */
export async function signInWithApple(): Promise<string | null> {
  const native = plugin();
  if (native?.appleSignIn) {
    // Apple signs the hash of a number only this page knows, so nobody can use the answer a second time
    const nonce = b64(crypto.getRandomValues(new Uint8Array(24)));
    const hashed = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(nonce))), (n) => n.toString(16).padStart(2, "0")).join("");
    try {
      const got = await native.appleSignIn({ nonce: hashed });
      if (!got.identityToken) return "Apple didn’t confirm who you are. Try again.";
      const { error } = await supabase.auth.signInWithIdToken({ provider: "apple", token: got.identityToken, nonce });
      if (error) return "Nexus couldn’t use that Apple sign-in. Try again, or use your email and password.";
      const name = [got.givenName, got.familyName].filter(Boolean).join(" ").trim();
      // Apple tells the name once and never again
      if (name) await supabase.auth.updateUser({ data: { full_name: name } }).catch(() => undefined);
      return null;
    } catch (e) {
      return /cancel/i.test(e instanceof Error ? e.message : String(e)) ? null : "Sign in with Apple isn’t available in this copy of the app. Use your email and password.";
    }
  }
  const { error } = await supabase.auth.signInWithOAuth({ provider: "apple", options: { redirectTo: `${window.location.origin}/daw/app`, scopes: "name email" } });
  return error ? "Apple sign-in couldn’t be opened. Try again." : null;
}
