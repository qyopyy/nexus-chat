"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  classifyMicDevices,
  diffMicDevices,
  micRouteNotice,
  preferredMicDevice,
  type MicDevice,
} from "./microphone";

/**
 * Live audio-input detection: enumerates microphones, keeps them
 * classified (Bluetooth / USB / headset / built-in / system default),
 * and raises a one-line notice when the route changes mid-session —
 * e.g. AirPods connect and the default input silently moves to them.
 *
 * Honest limits: browsers only reveal device labels after mic
 * permission was granted once, and on iOS the *output* route
 * (Bluetooth speaker vs phone speaker) is not enumerable from the
 * web at all — this hook reports inputs only.
 */
export function useAudioInputs() {
  const [inputs, setInputs] = useState<MicDevice[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const prev = useRef<MicDevice[] | null>(null);

  const reload = useCallback(async () => {
    try {
      const raw = await navigator.mediaDevices?.enumerateDevices();
      if (!raw) return;
      const next = classifyMicDevices(raw);
      const before = prev.current;
      prev.current = next;
      setInputs(next);
      // The first enumeration is a baseline, not a "connected" event.
      if (before && before.length) {
        const note = micRouteNotice(diffMicDevices(before, next), preferredMicDevice(next));
        if (note) setNotice(note);
      }
    } catch {
      /* enumeration unavailable in this webview */
    }
  }, []);

  useEffect(() => {
    void reload();
    const md = navigator.mediaDevices;
    md?.addEventListener?.("devicechange", reload);
    return () => md?.removeEventListener?.("devicechange", reload);
  }, [reload]);

  return { inputs, notice, dismissNotice: () => setNotice(null), reload };
}
