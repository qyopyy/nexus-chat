"use client";

/**
 * ChatLockGate (1.93.0) — the PIN pad shown in place of the locked
 * chat list. First use creates the PIN (entered twice); after that it
 * verifies. Unlocking lasts for this app session only — a reload
 * locks the list again. Copy is honest about scope: device-local
 * hiding, not account security.
 */

import { useState } from "react";
import { Lock } from "lucide-react";
import { hasChatLockPin, setChatLockPin, setChatLockUnlocked, validPinFormat, verifyChatLockPin } from "@/lib/chatLock";

export default function ChatLockGate({ onUnlocked }: { onUnlocked: () => void }) {
  const [hasPin] = useState(() => hasChatLockPin());
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError("");
    if (!validPinFormat(pin)) {
      setError("PINs are 4–6 digits.");
      return;
    }
    setBusy(true);
    try {
      if (hasPin) {
        if (await verifyChatLockPin(pin)) {
          setChatLockUnlocked(true);
          onUnlocked();
        } else {
          setError("Wrong PIN — try again.");
          setPin("");
        }
      } else {
        if (pin !== confirm) {
          setError("The two PINs don't match.");
          return;
        }
        if (await setChatLockPin(pin)) {
          setChatLockUnlocked(true);
          onUnlocked();
        } else {
          setError("Couldn't save the PIN on this device.");
        }
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-3 my-6 rounded-3xl bg-side px-5 py-6 text-center">
      <span className="mx-auto grid size-12 place-items-center rounded-full bg-accent/15 text-accent">
        <Lock className="size-6" />
      </span>
      <h3 className="mt-3 font-bold">{hasPin ? "Locked chats" : "Set a lock PIN"}</h3>
      <p className="mx-auto mt-1 max-w-70 text-xs text-sub">
        {hasPin
          ? "Enter your PIN to see locked chats. It unlocks for this session only."
          : "Choose a 4–6 digit PIN for locked chats on this device. It only hides chats from this device's list — not account security, and messages still arrive."}
      </p>
      <form
        className="mx-auto mt-4 max-w-56 space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <input
          type="password"
          inputMode="numeric"
          autoComplete="off"
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
          placeholder={hasPin ? "PIN" : "New PIN"}
          aria-label={hasPin ? "PIN" : "New PIN"}
          className="w-full rounded-xl bg-bg px-3 py-2.5 text-center text-lg tracking-[.4em] outline-none"
        />
        {!hasPin && (
          <input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="Repeat PIN"
            aria-label="Repeat PIN"
            className="w-full rounded-xl bg-bg px-3 py-2.5 text-center text-lg tracking-[.4em] outline-none"
          />
        )}
        {error && <p className="text-xs font-semibold text-red-400">{error}</p>}
        <button type="submit" disabled={busy || pin.length < 4} className="w-full rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40">
          {hasPin ? "Unlock" : "Set PIN & unlock"}
        </button>
      </form>
    </div>
  );
}
