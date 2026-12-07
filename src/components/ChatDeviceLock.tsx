"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  checkLock,
  hasFaceId,
  lockKey,
  makeLock,
  readLock,
  verifyFaceId,
} from "@/lib/chatDeviceLock";

const inputClass = "w-full rounded-lg bg-input px-3 py-2 text-txt";
const buttonClass =
  "rounded-lg bg-accent px-3 py-2 font-semibold text-white disabled:opacity-50";

export function ChatLockSettings({ user }: { user: string }) {
  const [record, setRecord] = useState(() => readLock(user));
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [face, setFace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    void hasFaceId().then(setFace);
  }, []);
  async function update(action: "password" | "disable" | "face") {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const before = localStorage.getItem(lockKey(user));
      const saved = readLock(user);
      if (saved && !(await checkLock(current, saved, user)))
        throw new Error("The current app password is incorrect.");
      let result = saved;
      if (action === "disable") result = null;
      if (action === "password") {
        if (next !== confirm) throw new Error("The new passwords don’t match.");
        result = {
          ...(await makeLock(next, user)),
          biometric: saved?.biometric ?? false,
        };
      }
      if (action === "face" && saved) {
        if (!saved.biometric) await verifyFaceId();
        result = { ...saved, biometric: !saved.biometric };
      }
      if (localStorage.getItem(lockKey(user)) !== before)
        throw new Error(
          "The lock settings changed. Reopen Settings and try again.",
        );
      if (result) localStorage.setItem(lockKey(user), JSON.stringify(result));
      else localStorage.removeItem(lockKey(user));
      setRecord(result);
      setCurrent("");
      setNext("");
      setConfirm("");
      setMessage("App lock settings saved.");
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : "Could not update the app lock.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="my-4 space-y-2 rounded-xl bg-side p-4">
      <h3 className="font-bold">Nexus Chat app lock</h3>
      <p className="text-sm text-sub">
        Require a password on this device when opening chat or returning after
        30 seconds away.
      </p>
      {record && (
        <input
          aria-label="Current app password"
          placeholder="Current app password"
          type="password"
          autoComplete="current-password"
          className={inputClass}
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
        />
      )}
      <input
        aria-label="New app password"
        placeholder="New app password"
        type="password"
        autoComplete="new-password"
        className={inputClass}
        value={next}
        onChange={(e) => setNext(e.target.value)}
      />
      <input
        aria-label="Confirm app password"
        placeholder="Confirm app password"
        type="password"
        autoComplete="new-password"
        className={inputClass}
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
      />
      <div className="flex flex-wrap gap-3 text-sm">
        <button
          type="button"
          className={buttonClass}
          disabled={busy || !next || !confirm}
          onClick={() => void update("password")}
        >
          {record ? "Change password" : "Enable app lock"}
        </button>
        {record && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void update("disable")}
          >
            Disable lock
          </button>
        )}
        {record && (face || record.biometric) && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void update("face")}
          >
            {record.biometric ? "Disable Face ID" : "Enable Face ID"}
          </button>
        )}
        {record && (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              window.dispatchEvent(new Event("nexus-chat-lock-now"))
            }
          >
            Lock now
          </button>
        )}
      </div>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </section>
  );
}

export default function ChatDeviceLock({
  user,
  children,
}: {
  user: string;
  children: ReactNode;
}) {
  const [locked, setLocked] = useState(() => {
    try {
      return !!readLock(user);
    } catch {
      return true;
    }
  });
  const [password, setPassword] = useState("");
  const [face, setFace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const generation = useRef(0);
  useEffect(() => {
    let hiddenAt: number | null = null;
    const lock = () => {
      generation.current++;
      setPassword("");
      setError("");
      try {
        setLocked(!!readLock(user));
      } catch {
        setLocked(true);
      }
    };
    const storage = (e: StorageEvent) => {
      if (!e.key || e.key === lockKey(user)) lock();
    };
    const hide = () => {
      hiddenAt ??= Date.now();
    };
    const show = () => {
      if (hiddenAt !== null && Date.now() - hiddenAt >= 30000) lock();
      hiddenAt = null;
    };
    const visibility = () => {
      if (document.hidden) hide();
      else show();
    };
    window.addEventListener("storage", storage);
    window.addEventListener("nexus-chat-lock-now", lock);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", show);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      generation.current++;
      window.removeEventListener("storage", storage);
      window.removeEventListener("nexus-chat-lock-now", lock);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", show);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [user]);
  useEffect(() => {
    let live = true;
    if (locked) {
      try {
        if (readLock(user)?.biometric)
          void hasFaceId().then((ok) => {
            if (live) setFace(ok);
          });
      } catch {
        /* Password form reports unreadable settings. */
      }
    }
    return () => {
      live = false;
      setFace(false);
    };
  }, [user, locked]);
  async function unlock(biometric: boolean) {
    if (busy) return;
    setBusy(true);
    setError("");
    const revision = generation.current;
    try {
      const record = readLock(user);
      if (record) {
        if (biometric && record.biometric) await verifyFaceId();
        else if (!(await checkLock(password, record, user)))
          throw new Error("Incorrect app password.");
      }
      if (
        revision !== generation.current ||
        JSON.stringify(record) !== JSON.stringify(readLock(user))
      )
        throw new Error("Please unlock again.");
      setPassword("");
      setLocked(false);
    } catch (e) {
      setPassword("");
      setError(e instanceof Error ? e.message : "Could not unlock Nexus Chat.");
    } finally {
      setBusy(false);
    }
  }
  if (!locked) return <>{children}</>;
  return (
    <main className="grid h-dvh place-items-center bg-rail p-5 text-txt">
      <form
        className="w-full max-w-sm space-y-4 rounded-2xl bg-panel p-6"
        onSubmit={(e) => {
          e.preventDefault();
          void unlock(false);
        }}
      >
        <h1 className="text-xl font-bold">Unlock Nexus Chat</h1>
        <input
          aria-label="App password"
          type="password"
          placeholder="App password"
          autoComplete="current-password"
          className={inputClass}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <button className={buttonClass} disabled={busy || !password}>
          Unlock
        </button>
        {face && (
          <button
            className="ml-3 text-sm"
            type="button"
            disabled={busy}
            onClick={() => void unlock(true)}
          >
            Unlock with Face ID
          </button>
        )}
        {error && <p role="alert">{error}</p>}
      </form>
    </main>
  );
}
