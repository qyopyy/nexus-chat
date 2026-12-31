"use client";

// 999 Studio (1.111.0) — everything about locks that has a screen: the lock
// of the app (AppLockGate, AppLockSection), the lock of one song
// (SongLockSheet) and the way into a locked song (UnlockSheet). What they do
// is in dawAppLock.ts, dawSongLock.ts and dawFace.ts.

import { createContext, useCallback, useEffect, useRef, useState } from "react";
import { Delete, Eye, EyeOff, LockKeyhole, LockKeyholeOpen, ScanFace } from "lucide-react";
import type { DawProject } from "@/lib/daw";
import { type AppLock, LOCK_AFTER, loadTries, makeAppLock, opensApp, readAppLock, relocks, saveAppLock, writeTries } from "@/lib/dawAppLock";
import { type FaceInfo, coverInSwitcher, faceDrop, faceHas, faceInfo, facePut, faceTake } from "@/lib/dawFace";
import { type LockKind, PASSWORD_MIN, PIN_LENGTH, openKey, secretProblem, waitLeft, waitText } from "@/lib/dawLock";
import { type OpenSong, openRecord, setSongFace, songFace, songFaces } from "@/lib/dawSongLock";
import { Sheet } from "./DawDialogs";
import { Seg, Switch } from "./Knob";

const nameOf = (kind: LockKind) => (kind === "pin" ? "PIN" : "password");
const said = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

/** What this device recognises its owner with (null: nothing, undefined: still asking). */
export function useFace(): FaceInfo | null | undefined {
  const [info, setInfo] = useState<FaceInfo | null | undefined>(undefined);
  useEffect(() => {
    let dead = false;
    void faceInfo().then((i) => !dead && setInfo(i));
    return () => {
      dead = true;
    };
  }, []);
  return info;
}

/**
 * One guess at a time, each one counted before it is checked, so closing the app doesn't give a free try. After five
 * wrong ones there is a wait that grows.
 */
function useGuess<T>(what: string, kind: LockKind, check: (secret: string, progress: (f: number) => void) => Promise<T | null>, onRight: (value: T, secret: string) => void) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(() => loadTries(what));
  const [now, setNow] = useState(() => Date.now());
  const wait = waitLeft(tries, now);
  const waiting = wait > 0;
  useEffect(() => {
    if (!waiting) return;
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [waiting]);
  const guess = async (secret: string): Promise<boolean> => {
    if (busy || waitLeft(loadTries(what), Date.now()) > 0) return false;
    setBusy("Checking…");
    setError(null);
    const next = { n: (loadTries(what)?.n ?? 0) + 1, at: Date.now() };
    writeTries(what, next);
    try {
      const value = await check(secret, (f) => setBusy(`Checking… ${Math.round(f * 100)}%`));
      if (value === null) {
        writeTries(what, { ...next, at: Date.now() });
        setTries({ ...next, at: Date.now() });
        setNow(Date.now());
        setError(`That ${nameOf(kind)} isn’t right.`);
        return false;
      }
      writeTries(what, null);
      onRight(value, secret);
      return true;
    } catch (e) {
      setError(said(e, "That didn’t work. Try again."));
      return false;
    } finally {
      setBusy(null);
    }
  };
  return { busy, error, setError, wait, guess };
}

/** Six pads' worth of PIN or a password field. The pads are the ones the drums are played on. */
export function SecretEntry({ kind, busy, error, wait = 0, action, fresh = false, onDone, face, name }: { kind: LockKind; busy: string | null; error: string | null; wait?: number; action: string; /** a new one is being chosen: browsers may offer to keep it */ fresh?: boolean; onDone: (secret: string) => void | Promise<unknown>; face?: { label: string; ask: () => void } | null; /** what the field is for, read aloud */ name: string }) {
  const [value, setValue] = useState("");
  const [show, setShow] = useState(false);
  const [hit, setHit] = useState<string | null>(null);
  const off = !!busy || wait > 0;
  const done = useRef(onDone);
  done.current = onDone;
  const submit = useCallback(async (secret: string) => {
    await done.current(secret);
    setValue("");
  }, []);
  const press = useCallback(
    (d: string) => {
      if (off) return;
      setHit(d);
      window.setTimeout(() => setHit((h) => (h === d ? null : h)), 130);
      const next = d === "back" ? value.slice(0, -1) : (value + d).slice(0, PIN_LENGTH);
      setValue(next);
      if (d !== "back" && next.length === PIN_LENGTH) void submit(next);
    },
    [off, submit, value],
  );
  // A real keyboard types the PIN too, and nothing it types reaches the studio behind.
  const pressRef = useRef(press);
  pressRef.current = press;
  useEffect(() => {
    if (kind !== "pin") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^\d$/.test(e.key)) pressRef.current(e.key);
      else if (e.key === "Backspace") pressRef.current("back");
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [kind]);

  const line = wait > 0 ? `Too many wrong tries. Try again in ${waitText(wait)}.` : (busy ?? error);
  const say = (
    <p className={`dw-lock-say${!busy && (error || wait > 0) ? " is-bad" : ""}`} role="status" data-lock-say>
      {busy ? <span className="dw-spinner" /> : null}
      {line}
    </p>
  );
  const withFace = face ? (
    <button type="button" className="dw-btn dw-lock-face" onClick={face.ask} disabled={!!busy} data-lock-face>
      <ScanFace size={18} /> Use {face.label}
    </button>
  ) : null;

  if (kind === "pin")
    return (
      <div className="dw-lock-entry" data-lock-entry="pin">
        <div className={`dw-lock-dots${error && !value ? " is-bad" : ""}`} aria-label={`${name}: ${value.length} of ${PIN_LENGTH} digits`} role="img">
          {Array.from({ length: PIN_LENGTH }, (_, i) => (
            <i key={i} className={i < value.length ? "is-on" : ""} />
          ))}
        </div>
        {say}
        <div className="dw-lock-pads">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "back"].map((d) =>
            d === "" ? (
              <span key="gap" />
            ) : (
              <button key={d} type="button" className={`dw-lock-pad${hit === d ? " is-hit" : ""}${d === "back" ? " is-back" : ""}`} onClick={() => press(d)} disabled={off} aria-label={d === "back" ? "Delete the last digit" : d}>
                {d === "back" ? <Delete size={22} /> : d}
              </button>
            ),
          )}
        </div>
        {withFace}
      </div>
    );
  return (
    <form
      className="dw-lock-entry"
      data-lock-entry="password"
      onSubmit={(e) => {
        e.preventDefault();
        if (!off && value) void submit(value);
      }}
    >
      <label className="dw-field">
        <span>{name}</span>
        <span className="dw-lock-field">
          <input className="dw-input" type={show ? "text" : "password"} value={value} onChange={(e) => setValue(e.target.value)} autoComplete={fresh ? "new-password" : "off"} autoCapitalize="none" autoCorrect="off" spellCheck={false} disabled={off} autoFocus />
          <button type="button" className="dw-ibtn" onClick={() => setShow((v) => !v)} aria-label={show ? "Hide it" : "Show it"}>
            {show ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        </span>
      </label>
      {say}
      <button type="submit" className="dw-btn dw-btn-primary" disabled={off || !value} data-lock-go>
        {action}
      </button>
      {withFace}
    </form>
  );
}

/** Choose a PIN or password and repeat it. */
function NewSecret({ busy, error, onDone, forSong }: { busy: string | null; error: string | null; onDone: (kind: LockKind, secret: string) => void | Promise<unknown>; forSong: boolean }) {
  const [kind, setKind] = useState<LockKind>("pin");
  const [first, setFirst] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const step = async (secret: string) => {
    if (first === null) {
      const bad = secretProblem(kind, secret);
      setProblem(bad);
      if (!bad) setFirst(secret);
      return;
    }
    if (secret !== first) {
      setFirst(null);
      setProblem("Those two weren’t the same. Start again.");
      return;
    }
    setProblem(null);
    await onDone(kind, secret);
  };
  return (
    <div className="dw-lock-new">
      <Seg<LockKind>
        value={kind}
        label="PIN or password"
        onChange={(k) => {
          if (busy) return;
          setKind(k);
          setFirst(null);
          setProblem(null);
        }}
        options={[
          { id: "pin", label: `${PIN_LENGTH}-digit PIN` },
          { id: "password", label: "Password" },
        ]}
      />
      <p className="dw-dim">
        {first !== null
          ? `Once more, to be sure.`
          : kind === "pin"
            ? forSong
              ? "Quick to enter. Someone who gets the file itself could still try every PIN with a computer, so use a password for a song you send away."
              : "Quick to enter on a phone."
            : `At least ${PASSWORD_MIN} characters. A few words you won’t forget are better than one hard one.`}
      </p>
      <SecretEntry key={`${kind}${first === null ? "" : "2"}`} kind={kind} busy={busy} error={problem ?? error} action={first === null ? "Continue" : forSong ? "Lock the song" : "Turn the lock on"} fresh onDone={step} name={first === null ? `New ${nameOf(kind)}` : `The same ${nameOf(kind)} again`} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// The app

const APP_FACE = "app";

/** The app lock is down in front of the studio, which goes on living behind it. Nothing may listen or make a sound meanwhile. */
export const AppCovered = createContext(false);

/**
 * Keeps the studio shut until the PIN, password or face is given: when it opens, and when it was away longer than chosen.
 * Until the first time it is opened nothing of the studio is on the page at all.
 */
export function AppLockGate({ children, onForgot }: { children: React.ReactNode; /** sign out, so that signing in again takes the lock off. Null without an account. */ onForgot: (() => Promise<string | null>) | null }) {
  const [lock, setLock] = useState<AppLock | null>(() => readAppLock());
  const [shut, setShut] = useState(() => !!readAppLock());
  const [opened, setOpened] = useState(() => !readAppLock());
  const [veil, setVeil] = useState(false);
  const away = useRef<number | null>(null);

  useEffect(() => {
    void coverInSwitcher(!!lock);
    const onVisible = () => {
      const cur = readAppLock(); // turned on, changed or off since: what counts is what is stored
      setLock(cur);
      if (document.visibilityState === "hidden") {
        away.current = Date.now();
        setVeil(!!cur);
        return;
      }
      setVeil(false);
      if (cur && away.current !== null && relocks(cur, Date.now() - away.current)) setShut(true);
      away.current = null;
    };
    const onChange = () => {
      const cur = readAppLock();
      setLock(cur);
      if (!cur) setShut(false);
    };
    const onLockNow = () => readAppLock() && setShut(true);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("daw999:lock", onChange);
    window.addEventListener("daw999:lock-now", onLockNow);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("daw999:lock", onChange);
      window.removeEventListener("daw999:lock-now", onLockNow);
    };
  }, [lock]);

  const covered = shut && !!lock;
  return (
    <>
      {opened ? (
        <div className="dw-lock-behind" inert={covered} data-covered={covered || undefined}>
          <AppCovered.Provider value={covered}>{children}</AppCovered.Provider>
        </div>
      ) : null}
      {covered && lock ? (
        <LockScreen
          lock={lock}
          onOpen={() => {
            setOpened(true);
            setShut(false);
          }}
          onForgot={onForgot}
        />
      ) : veil ? (
        <div className="dw-lock-screen" aria-hidden="true" />
      ) : null}
    </>
  );
}

const tellLock = () => window.dispatchEvent(new Event("daw999:lock"));
export const lockNow = () => window.dispatchEvent(new Event("daw999:lock-now"));

function LockScreen({ lock, onOpen, onForgot }: { lock: AppLock; onOpen: () => void; onForgot: (() => Promise<string | null>) | null }) {
  const face = useFace();
  const canFace = !!face && lock.face && faceHas(APP_FACE, true);
  const { busy, error, setError, wait, guess } = useGuess<true>("app", lock.kind, async (s) => ((await opensApp(lock, s)) ? true : null), onOpen);
  const [forgot, setForgot] = useState(false);
  const [asking, setAsking] = useState(false);
  const ask = useCallback(async () => {
    setAsking(true);
    setError(null);
    const { result, secret } = await faceTake(APP_FACE, "Open 999 Studio");
    setAsking(false);
    if (secret) {
      writeTries("app", null);
      onOpen();
    } else if (result === "failed") setError(`${face?.label ?? "That"} didn’t open it. Use your ${nameOf(lock.kind)}.`);
  }, [face?.label, lock.kind, onOpen, setError]);
  // In the app it asks by itself, as every app on an iPhone does. A browser wants a tap first.
  const asked = useRef(false);
  useEffect(() => {
    if (!canFace || asked.current || face?.way !== "native") return;
    asked.current = true;
    void ask();
  }, [ask, canFace, face?.way]);

  return (
    <div className="dw-lock-screen" role="dialog" aria-modal="true" aria-label="999 Studio is locked" data-app-lock>
      <div className="dw-lock-box">
        <div className="dw-logo" aria-hidden="true">
          <span className="dw-logo-999">999</span>
          <span className="dw-logo-word">Studio</span>
        </div>
        {forgot ? (
          <Forgot onBack={() => setForgot(false)} onForgot={onForgot} kind={lock.kind} />
        ) : (
          <>
            <p className="dw-lock-lead">Enter your {nameOf(lock.kind)}</p>
            <SecretEntry kind={lock.kind} busy={asking ? `Waiting for ${face?.label ?? "you"}…` : busy} error={error} wait={wait} action="Open the studio" onDone={guess} name={`Your ${nameOf(lock.kind)}`} face={canFace && face ? { label: face.label, ask: () => void ask() } : null} />
            <button type="button" className="dw-lock-forgot" onClick={() => setForgot(true)}>
              Forgot it?
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function Forgot({ kind, onBack, onForgot }: { kind: LockKind; onBack: () => void; onForgot: (() => Promise<string | null>) | null }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="dw-lock-forgotten">
      {onForgot ? (
        <>
          <p>Sign out, then sign in with your Nexus account again. That proves it is you, and takes this lock off. Your songs stay on the device meanwhile.</p>
          <button
            type="button"
            className="dw-btn dw-btn-primary"
            disabled={busy}
            data-lock-signout
            onClick={() => {
              setBusy(true);
              setError(null);
              void onForgot().then((problem) => {
                setBusy(false);
                setError(problem);
              });
            }}
          >
            {busy ? "Signing out…" : "Sign out and sign in again"}
          </button>
        </>
      ) : (
        <p>
          You use the studio without an account, so nothing but your {nameOf(kind)} can prove it is you. If it is gone for good, delete {typeof window !== "undefined" && (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.() ? "the 999 Studio app and install it again" : "this website’s data in your browser’s settings"}. The songs kept here go with it.
        </p>
      )}
      {error ? <p className="dw-error">{error}</p> : null}
      <button type="button" className="dw-btn" onClick={onBack} disabled={busy}>
        Back
      </button>
    </div>
  );
}

/** The lock of the app in "Privacy and security". */
export function AppLockSection() {
  const face = useFace();
  const [lock, setLock] = useState<AppLock | null>(() => readAppLock());
  const [step, setStep] = useState<"new" | "change" | "off" | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const put = (next: AppLock | null) => {
    saveAppLock(next);
    setLock(next);
    tellLock();
  };
  const setFace = async (on: boolean) => {
    if (!lock) return;
    setNote(null);
    if (!on) {
      await faceDrop(APP_FACE);
      put({ ...lock, face: false });
      return;
    }
    const got = await facePut(APP_FACE, crypto.getRandomValues(new Uint8Array(32)), true);
    if (got === "ok") put({ ...lock, face: true });
    else if (got !== "cancelled") setNote(`${face?.label ?? "That"} couldn’t be set up here. Your ${nameOf(lock.kind)} still works.`);
  };
  return (
    <section>
      <h3>
        <LockKeyhole size={17} /> Lock
      </h3>
      <p>{lock ? `999 Studio asks for your ${nameOf(lock.kind)} when it opens on this device.` : "Ask for a PIN or password whenever 999 Studio opens on this device."} To encrypt a song itself, lock the song: ⋯ next to it, then Lock this song.</p>
      {lock ? (
        <>
          <label className="dw-field dw-lock-after">
            <span>Ask again when the studio was away</span>
            <select className="dw-input" value={lock.after} onChange={(e) => put({ ...lock, after: Number(e.target.value) })} data-lock-after>
              {LOCK_AFTER.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          {face ? (
            <label className="dw-check" data-lock-face-switch>
              <Switch on={lock.face} label={`Open with ${face.label}`} onChange={(on) => void setFace(on)} />
              <span>
                Open with {face.label}
                <small>Your {nameOf(lock.kind)} always works too.</small>
              </span>
            </label>
          ) : null}
          <div className="dw-drive-acts">
            <button type="button" className="dw-btn dw-btn-sm" onClick={lockNow} data-lock-now>
              Lock now
            </button>
            <button type="button" className="dw-btn dw-btn-sm" onClick={() => setStep("change")}>
              Change the {nameOf(lock.kind)}
            </button>
            <button type="button" className="dw-btn dw-btn-sm" onClick={() => setStep("off")} data-lock-off>
              Turn it off
            </button>
          </div>
        </>
      ) : (
        <button type="button" className="dw-btn dw-btn-sm" onClick={() => setStep("new")} data-lock-on>
          Set up a lock
        </button>
      )}
      {note ? <p className="dw-error">{note}</p> : null}
      {step ? <AppLockSheet lock={lock} step={step} face={face ?? null} onClose={() => setStep(null)} onDone={(next) => (put(next), setStep(null))} /> : null}
    </section>
  );
}

function AppLockSheet({ lock, step, face, onClose, onDone }: { lock: AppLock | null; step: "new" | "change" | "off"; face: FaceInfo | null; onClose: () => void; onDone: (next: AppLock | null) => void }) {
  const [known, setKnown] = useState(step === "new");
  const [making, setMaking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { busy, error: wrong, wait, guess } = useGuess<true>("app", lock?.kind ?? "pin", async (s) => (lock && (await opensApp(lock, s)) ? true : null), () => {
    if (step === "off") {
      void faceDrop(APP_FACE);
      onDone(null);
    } else setKnown(true);
  });
  const make = async (kind: LockKind, secret: string) => {
    setMaking("Turning it on…");
    setError(null);
    try {
      let withFace = !!lock?.face;
      if (step === "new" && face?.way === "native") withFace = (await facePut(APP_FACE, crypto.getRandomValues(new Uint8Array(32)), true)) === "ok";
      onDone(await makeAppLock(kind, secret, withFace, lock?.after ?? 60));
    } catch {
      setError("This device wouldn’t keep the lock, so it is not on. Private windows often don’t.");
    } finally {
      setMaking(null);
    }
  };
  return (
    <Sheet title={step === "off" ? "Turn the lock off" : step === "change" ? "Change the lock" : "Lock 999 Studio"} onClose={making ? () => undefined : onClose}>
      <div className="dw-lock-sheet" data-app-lock-sheet={step}>
        {known ? <NewSecret busy={making} error={error} onDone={make} forSong={false} /> : <SecretEntry kind={lock?.kind ?? "pin"} busy={busy} error={wrong} wait={wait} action="Continue" onDone={guess} name={`Your ${nameOf(lock?.kind ?? "pin")}`} />}
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// One song

/** The way into a locked song. */
export function UnlockSheet({ record, reason, onOpen, onClose }: { record: DawProject; /** what comes after, when it isn't simply opening it */ reason?: string; onOpen: (open: OpenSong) => void; onClose: () => void }) {
  const lock = record.lock;
  const face = useFace();
  const [faces, setFaces] = useState<string[]>([]);
  useEffect(() => void songFaces().then(setFaces), []);
  const [asking, setAsking] = useState(false);
  const tag = lock?.tag ?? "";
  const kind = lock?.kind ?? "password";
  const canFace = !!face && faces.includes(tag) && faceHas(songFace(tag), true);
  const { busy, error, setError, wait, guess } = useGuess<OpenSong>(
    tag,
    kind,
    async (secret, progress) => {
      const key = lock ? await openKey(lock, secret, progress) : null;
      if (!key) return null;
      try {
        return await openRecord(record, key);
      } catch {
        throw new Error("That is the right one, but the song is damaged and can’t be opened. If you have a backup of it, open that.");
      }
    },
    onOpen,
  );
  const ask = useCallback(async () => {
    setAsking(true);
    setError(null);
    const { result, secret } = await faceTake(songFace(tag), `Open “${record.name}”`);
    setAsking(false);
    if (secret?.length === 32) {
      try {
        const open = await openRecord(record, secret);
        writeTries(tag, null);
        onOpen(open);
        return;
      } catch {
        await faceDrop(songFace(tag));
        await setSongFace(tag, false);
        setFaces(await songFaces());
      }
    }
    if (result !== "cancelled") setError(`${face?.label ?? "That"} didn’t open it. Use the song’s ${nameOf(kind)}.`);
  }, [face?.label, kind, onOpen, record, setError, tag]);
  const asked = useRef(false);
  useEffect(() => {
    if (!canFace || asked.current || face?.way !== "native") return;
    asked.current = true;
    void ask();
  }, [ask, canFace, face?.way]);
  return (
    <Sheet title={record.name} onClose={onClose}>
      <div className="dw-lock-sheet" data-unlock={record.name}>
        <p className="dw-lock-lead">
          <LockKeyhole size={16} /> {reason ?? `This song is locked. Enter its ${nameOf(kind)}.`}
        </p>
        <SecretEntry kind={kind} busy={asking ? `Waiting for ${face?.label ?? "you"}…` : busy} error={error} wait={wait} action="Open the song" onDone={guess} name={`The song’s ${nameOf(kind)}`} face={canFace && face ? { label: face.label, ask: () => void ask() } : null} />
      </div>
    </Sheet>
  );
}

export type SongLockJob = { do: "lock"; kind: LockKind; secret: string; /** also open it with Face ID on this device */ face: boolean } | { do: "change"; kind: LockKind; secret: string; open: OpenSong } | { do: "remove"; open: OpenSong; /** although a recording of it is nowhere to be found */ anyway?: boolean };
/** What went wrong. With `anyway`, the person may still go on, knowing it. */
export type LockProblem = string | { text: string; anyway: true };

/** Lock a song, or change or remove its lock. `onJob` does it and answers with what went wrong, or null. */
export function SongLockSheet({ record: now, shared, onJob, onClose }: { record: DawProject; /** other people are on it: it can't be locked until they are not */ shared: boolean | null; onJob: (job: SongLockJob, step: (text: string) => void) => Promise<LockProblem | null>; onClose: (note?: string) => void }) {
  const [record] = useState(now); // as it was when the sheet opened: locking it changes the record under us
  const face = useFace();
  const [withFace, setWithFace] = useState(true);
  const locked = !!record.lock;
  const tag = record.lock?.tag ?? "";
  const [open, setOpen] = useState<OpenSong | null>(null);
  const [mode, setMode] = useState<"menu" | "change" | "remove">("menu");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [anyway, setAnyway] = useState(false);
  const [byFace, setByFace] = useState<boolean | null>(null);
  useEffect(() => void songFaces().then((l) => setByFace(l.includes(tag))), [tag]);
  const run = async (job: SongLockJob, done: string) => {
    setBusy("One moment…");
    setError(null);
    const problem = await onJob(job, setBusy);
    setBusy(null);
    setAnyway(typeof problem === "object" && problem !== null);
    if (problem) setError(typeof problem === "string" ? problem : problem.text);
    else onClose(done);
  };
  const setFace = async (on: boolean) => {
    if (!open) return;
    setError(null);
    if (!on) {
      await faceDrop(songFace(tag));
      await setSongFace(tag, false);
      setByFace(false);
      return;
    }
    const got = await facePut(songFace(tag), open.key);
    if (got === "ok") {
      await setSongFace(tag, true);
      setByFace(true);
    } else if (got === "unsupported") setError(`This browser can’t keep a song’s key behind ${face?.label ?? "that"}. The 999 Studio app for iPhone can.`);
    else if (got === "failed") setError(`${face?.label ?? "That"} couldn’t be set up. The song’s ${nameOf(record.lock?.kind ?? "pin")} still works.`);
  };

  if (locked && !open) return <UnlockSheet record={record} reason={`Enter the song’s ${nameOf(record.lock?.kind ?? "pin")} to change its lock.`} onOpen={setOpen} onClose={() => onClose()} />;
  return (
    <Sheet title={locked ? `Lock of “${record.name}”` : `Lock “${record.name}”`} onClose={busy ? () => undefined : () => onClose()}>
      <div className="dw-lock-sheet" data-song-lock>
        {!locked ? (
          shared ? (
            <p>Other people are on this song, or can join it with a link. Stop sharing it first, then lock it. A locked song is yours alone.</p>
          ) : (
            <>
              <p className="dw-dim">The song and its recordings are encrypted with a key only this opens: on this device, in your account, in Nexus Drive and in its project file. Its name and tempo stay readable. <b>Nobody can recover a forgotten PIN or password, not even Nexus.</b> Copies you made before stay as they are.</p>
              {shared === null ? (
                <p className="dw-busy">
                  <span className="dw-spinner" />
                  Checking who is on this song…
                </p>
              ) : (
                <NewSecret busy={busy} error={error} forSong onDone={(kind, secret) => run({ do: "lock", kind, secret, face: withFace && face?.way === "native" }, `“${record.name}” is locked.`)} />
              )}
              {face?.way === "native" && !busy ? (
                <label className="dw-check">
                  <Switch on={withFace} label={`Also open it with ${face.label}`} onChange={setWithFace} />
                  <span>
                    Also open it with {face.label} on this device
                    <small>You can change this later.</small>
                  </span>
                </label>
              ) : null}
            </>
          )
        ) : mode === "change" && open ? (
          <>
            <p className="dw-dim">The new one opens the song from now on. Copies you made before still open with the old one.</p>
            <NewSecret busy={busy} error={error} forSong onDone={(kind, secret) => run({ do: "change", kind, secret, open }, `“${record.name}” has a new ${nameOf(kind)}.`)} />
          </>
        ) : mode === "remove" && open ? (
          <div className="dw-confirm" data-lock-remove>
            <p>Take the lock off “{record.name}”? Its recordings are decrypted, and it can be shared again.</p>
            {busy ? (
              <p className="dw-busy">
                <span className="dw-spinner" />
                {busy}
              </p>
            ) : null}
            {error ? <p className="dw-error">{error}</p> : null}
            {anyway ? (
              <button type="button" className="dw-btn dw-btn-danger" disabled={!!busy} onClick={() => void run({ do: "remove", open, anyway: true }, `“${record.name}” is not locked any more.`)} data-lock-anyway>
                Take it off anyway
              </button>
            ) : (
              <button type="button" className="dw-btn dw-btn-primary" disabled={!!busy} onClick={() => void run({ do: "remove", open }, `“${record.name}” is not locked any more.`)}>
                Take the lock off
              </button>
            )}
            <button type="button" className="dw-btn" disabled={!!busy} onClick={() => setMode("menu")}>
              Keep it locked
            </button>
          </div>
        ) : (
          <>
            {face ? (
              <label className="dw-check" data-song-face>
                <Switch on={byFace === true} label={`Open with ${face.label}`} onChange={(on) => void setFace(on)} />
                <span>
                  Open with {face.label} on this device
                  <small>The song’s {nameOf(record.lock?.kind ?? "pin")} always works too.</small>
                </span>
              </label>
            ) : null}
            {error ? <p className="dw-error">{error}</p> : null}
            <div className="dw-menu-list">
              <button type="button" onClick={() => setMode("change")} data-lock-change>
                <LockKeyhole size={17} /> Change the PIN or password
              </button>
              <button type="button" onClick={() => setMode("remove")} data-lock-takeoff>
                <LockKeyholeOpen size={17} /> Take the lock off…
              </button>
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}
