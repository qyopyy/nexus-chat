"use client";

// 999 Studio — the way in: email and password, Apple where that is switched
// on, or no account at all; and the second step for accounts that have one
// (1.111.0: before, the studio signed in with the password alone).

import { useCallback, useEffect, useState } from "react";
import { Fingerprint } from "lucide-react";
import { supabase, isConfigured } from "@/lib/supabase";
import { readDriveLink } from "@/lib/dawDriveRules";
import { appleReady, signInWithApple } from "@/lib/dawNative";
import { readStudioLink } from "@/lib/dawPresets";
import { homeLink } from "@/lib/homeAddress";
import { presetByToken } from "@/lib/dawShare";
import { type MfaFactor, isSecurityKeyFactor, mfaAuthenticatePasskeyFactor, mfaChallengeAndVerify, mfaListFactors, mfaTrustThisDevice } from "@/lib/mfa";
import { Switch } from "./Knob";
import { PrivacyLinks, PrivacySheet } from "./DawPrivacy";

export function Logo() {
  return (
    <div className="dw-logo" aria-label="999 Studio">
      <span className="dw-logo-999">999</span>
      <span className="dw-logo-word">Studio</span>
    </div>
  );
}

/** Apple's own mark and wording, as its rules for this button ask. */
function AppleMark() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path
        fill="currentColor"
        d="M16.365 12.73c-.03-2.02 1.65-2.99 1.73-3.04-.94-1.38-2.41-1.57-2.93-1.59-1.25-.13-2.44.74-3.07.74-.63 0-1.61-.72-2.65-.7-1.36.02-2.62.79-3.32 2.01-1.42 2.46-.36 6.1 1.02 8.1.67.98 1.48 2.08 2.53 2.04 1.02-.04 1.4-.66 2.63-.66 1.22 0 1.57.66 2.65.64 1.09-.02 1.79-1 2.46-1.98.77-1.13 1.09-2.23 1.11-2.29-.02-.01-2.13-.82-2.16-3.27zM14.35 6.8c.56-.68.94-1.62.83-2.56-.81.03-1.79.54-2.37 1.22-.52.6-.98 1.56-.85 2.48.9.07 1.83-.46 2.39-1.14z"
      />
    </svg>
  );
}

/** Shown when the studio is served from an address that isn't ours (lib/homeAddress.ts). */
export function DawElsewhere() {
  return (
    <div className="dw-signin">
      <div className="dw-signin-card" data-elsewhere>
        <Logo />
        <h1 className="dw-second-title">This is a copy</h1>
        <p>999 Studio lives at nexusproject.cc and in its own app. This page is somewhere else and doesn’t belong to Nexus, so don’t enter your password here.</p>
        <a className="dw-btn dw-btn-primary dw-btn-big" href={homeLink("/daw/app")}>
          Go to the real 999 Studio
        </a>
      </div>
    </div>
  );
}

export function DawSignIn({ onGuest }: { onGuest: () => void }) {
  const [reading, setReading] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [apple, setApple] = useState(false);
  // Arriving through a share link: say what is waiting on the other side of the sign-in.
  const [waiting, setWaiting] = useState<string | null>(null);
  useEffect(() => {
    let dead = false;
    void appleReady().then((way) => !dead && setApple(way !== null));
    const asked = readStudioLink(window.location.search);
    if (readDriveLink(window.location.search)) setWaiting("Sign in to open the file from your Nexus Drive.");
    if (asked.join) setWaiting("Sign in to join the song you were invited to.");
    else if (asked.preset && isConfigured) {
      setWaiting("Sign in to add the preset you were sent.");
      presetByToken(asked.preset).then(
        (p) => {
          if (p && !dead) setWaiting(`Sign in to add “${p.name}”, a preset by ${p.ownerName}.`);
        },
        () => undefined,
      );
    }
    return () => {
      dead = true;
    };
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!isConfigured) {
      setError("Sign-in isn't set up on this deployment.");
      return;
    }
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (err) setError(err.message === "Invalid login credentials" ? "That email and password don't match a Nexus account." : err.message);
    // success: the auth listener in DawAppRoot swaps the screen
  };
  const withApple = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const problem = await signInWithApple();
    setBusy(false);
    setError(problem);
  };

  return (
    <div className="dw-signin">
      <div className="dw-signin-card">
        <Logo />
        <p className="dw-signin-sub">Record, beat-make and mix. Then finish it on your phone.</p>
        {waiting ? <p className="dw-notice dw-signin-waiting">{waiting}</p> : null}
        {apple ? (
          <button type="button" className="dw-apple" onClick={() => void withApple()} disabled={busy} data-apple>
            <AppleMark /> Sign in with Apple
          </button>
        ) : null}
        <form onSubmit={submit} className="dw-signin-form">
          <label className="dw-field">
            <span>Email</span>
            <input className="dw-input" type="email" autoComplete="email" placeholder="you@nexusproject.cc" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label className="dw-field">
            <span>Password</span>
            <input className="dw-input" type="password" autoComplete="current-password" placeholder="Your Nexus password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          {error ? <p className="dw-error">{error}</p> : null}
          <button className="dw-btn dw-btn-primary dw-btn-big" type="submit" disabled={busy}>
            {busy ? "Signing in…" : "Sign in with Nexus"}
          </button>
        </form>
        <p className="dw-dim dw-signin-note">Use the same account as Nexus Chat. New here? Create your account in Nexus first, then come back.</p>
        <div className="dw-signin-guest">
          <button type="button" className="dw-btn dw-btn-big" onClick={onGuest} data-guest>
            Continue without an account
          </button>
          <p className="dw-dim">Everything that makes music works. Your songs stay on this device, and you can sign in later and take them with you.</p>
        </div>
        <PrivacyLinks onOpen={() => setReading(true)} />
        <p className="dw-credit">Made with love by Nexus Project Team</p>
      </div>
      {reading ? <PrivacySheet userId={null} guest={false} manage={false} onClose={() => setReading(false)} /> : null}
    </div>
  );
}

const howOf = (f: MfaFactor): { title: string; what: string } =>
  f.factor_type !== "webauthn"
    ? { title: f.friendly_name || "Authenticator app", what: "Open your authenticator app and enter the 6 digits it shows for Nexus." }
    : isSecurityKeyFactor(f)
      ? { title: "Security key", what: "Plug in your security key or hold it to the device." }
      : { title: "Passkey", what: "Confirm with the passkey you added to your account." };

/** The password was right, and this account asks for one more thing on a device it doesn't know. */
export function SecondStep({ email, onDone, onOther }: { email: string; onDone: () => void; onOther: () => void }) {
  const [factors, setFactors] = useState<MfaFactor[] | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const { all } = await mfaListFactors();
    const mine = all.filter((f) => f.status === "verified");
    // in the iPhone app a passkey of the website can't be used, so the code comes first there
    const native = !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();
    const order = [...mine.filter((f) => f.factor_type === "totp"), ...(native && mine.some((f) => f.factor_type === "totp") ? [] : mine.filter((f) => f.factor_type !== "totp"))];
    setFactors(order);
    setPick(order[0]?.id ?? null);
    if (!order.length) setError("Your account’s second step couldn’t be loaded. Check your connection and try again.");
  }, []);
  useEffect(() => void load(), [load]);

  const factor = factors?.find((f) => f.id === pick) ?? null;
  const byCode = factor?.factor_type === "totp";
  const go = async () => {
    if (!factor || busy) return;
    setBusy(true);
    setError(null);
    const good = byCode ? await mfaChallengeAndVerify(factor.id, code) : await mfaAuthenticatePasskeyFactor(factor.id, isSecurityKeyFactor(factor));
    if (good) {
      if (remember) await mfaTrustThisDevice();
      onDone();
      return;
    }
    setBusy(false);
    setCode("");
    setError(byCode ? "That code isn’t right, or it has run out. Enter the one it shows now." : "That didn’t confirm it is you. Try again.");
  };

  return (
    <div className="dw-signin">
      <div className="dw-signin-card" data-second-step>
        <Logo />
        <h1 className="dw-second-title">One more step</h1>
        <form
          className="dw-signin-form"
          onSubmit={(e) => {
            e.preventDefault();
            void go();
          }}
        >
          <p className="dw-dim">
            {email} asks for a second step on a new device. {factor ? howOf(factor).what : "Looking it up…"}
          </p>
          {factors && factors.length > 1 ? (
            <label className="dw-field">
              <span>How</span>
              <select
                className="dw-input"
                value={pick ?? ""}
                onChange={(e) => {
                  setPick(e.target.value);
                  setError(null);
                }}
              >
                {factors.map((f) => (
                  <option key={f.id} value={f.id}>
                    {howOf(f).title}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {byCode ? (
            <label className="dw-field">
              <span>Code</span>
              <input className="dw-input dw-second-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="000000" autoFocus data-second-code />
            </label>
          ) : null}
          <label className="dw-check">
            <Switch on={remember} label="Don’t ask again on this device for 30 days" onChange={setRemember} />
            <span>
              Don’t ask again on this device for 30 days
              <small>Leave this off on a device that isn’t yours.</small>
            </span>
          </label>
          {error ? <p className="dw-error">{error}</p> : null}
          {factors && !factors.length ? (
            <button type="button" className="dw-btn dw-btn-primary dw-btn-big" onClick={() => void load()}>
              Try again
            </button>
          ) : (
            <button type="submit" className="dw-btn dw-btn-primary dw-btn-big" disabled={busy || !factor || (byCode && code.length !== 6)} data-second-go>
              {byCode ? null : <Fingerprint size={17} />} {busy ? "Checking…" : byCode ? "Continue" : "Confirm it is me"}
            </button>
          )}
        </form>
        <button type="button" className="dw-btn" onClick={onOther}>
          Use another account
        </button>
      </div>
    </div>
  );
}
