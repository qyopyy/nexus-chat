"use client";

// Real phone numbers from the Nexus Call app, through Twilio. The server decides who may call (owner by default);
// this file only asks, loads Twilio's browser SDK, and runs the one call.

import { create } from "zustand";
import { supabase, errorText } from "./supabase";

export type PstnStatus = { allowed: boolean; reason?: string; configured?: boolean; used_minutes?: number; daily_minutes?: number };

type TwilioCall = {
  on: (ev: string, fn: (...a: unknown[]) => void) => void;
  mute: (m: boolean) => void;
  isMuted: () => boolean;
  disconnect: () => void;
  sendDigits: (d: string) => void;
};
type TwilioDevice = { connect: (o: { params: Record<string, string> }) => Promise<TwilioCall>; destroy: () => void; on: (ev: string, fn: (...a: unknown[]) => void) => void };
type TwilioNS = { Device: new (token: string, o?: Record<string, unknown>) => TwilioDevice };

// Twilio stopped hosting the 2.x browser file, so it comes from the npm package through a CDN, pinned to a version.
const SDK_VERSION = "2.13.0";
const SDK_URLS = [`https://cdn.jsdelivr.net/npm/@twilio/voice-sdk@${SDK_VERSION}/dist/twilio.min.js`, `https://unpkg.com/@twilio/voice-sdk@${SDK_VERSION}/dist/twilio.min.js`];

let sdkP: Promise<TwilioNS> | null = null;
function loadSdk(): Promise<TwilioNS> {
  const w = window as unknown as { Twilio?: TwilioNS };
  if (w.Twilio?.Device) return Promise.resolve(w.Twilio);
  const from = (src: string) =>
    new Promise<TwilioNS>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.crossOrigin = "anonymous";
      s.onload = () => (w.Twilio?.Device ? resolve(w.Twilio) : reject(new Error("Phone engine failed to load")));
      s.onerror = () => {
        s.remove();
        reject(new Error("Couldn't load the phone engine. Check your connection."));
      };
      document.head.appendChild(s);
    });
  sdkP ??= from(SDK_URLS[0]!)
    .catch(() => from(SDK_URLS[1]!))
    .catch((e: Error) => {
      sdkP = null;
      throw e;
    });
  return sdkP;
}

export type PstnState = {
  phase: "idle" | "starting" | "ringing" | "live" | "ended";
  number: string | null;
  muted: boolean;
  startedAt: number | null;
  error: string | null;
  seconds: number;
};
export const usePstn = create<PstnState>(() => ({ phase: "idle", number: null, muted: false, startedAt: null, error: null, seconds: 0 }));
const set = usePstn.setState;

let device: TwilioDevice | null = null;
let call: TwilioCall | null = null;

async function invoke<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("pstn", { body });
  if (error) throw new Error(errorText(error));
  return data as T;
}

export async function pstnStatus(): Promise<PstnStatus> {
  try {
    return await invoke<PstnStatus>({ action: "status" });
  } catch {
    return { allowed: false, reason: "Couldn't check right now", configured: false };
  }
}

export async function startPstnCall(e164: string): Promise<void> {
  if (usePstn.getState().phase === "starting" || usePstn.getState().phase === "ringing" || usePstn.getState().phase === "live") return;
  set({ phase: "starting", number: e164, muted: false, startedAt: null, error: null, seconds: 0 });
  try {
    // microphone first, so the permission prompt happens while the person is still looking at the screen
    const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
    mic.getTracks().forEach((t) => t.stop());

    const b = await invoke<{ allowed: boolean; reason?: string; token?: string; ticket?: string }>({ action: "begin", to: e164 });
    if (!b.allowed || !b.token || !b.ticket) throw new Error(b.reason || "This call isn't allowed");
    const T = await loadSdk();
    device?.destroy();
    device = new T.Device(b.token, { codecPreferences: ["opus", "pcmu"], closeProtection: true });
    const c = await device.connect({ params: { To: e164, ticket: b.ticket } });
    call = c;
    set({ phase: "ringing" });
    c.on("accept", () => set({ phase: "live", startedAt: Date.now() }));
    c.on("disconnect", () => end(null));
    c.on("cancel", () => end(null));
    c.on("reject", () => end("The call was declined"));
    c.on("error", (e) => end((e as { message?: string } | undefined)?.message || "The call failed"));
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Couldn't start the call";
    end(/Permission|NotAllowed/i.test(msg) ? "Allow the microphone to make calls" : msg);
  }
}

function end(error: string | null) {
  const s = usePstn.getState();
  const seconds = s.startedAt ? Math.round((Date.now() - s.startedAt) / 1000) : 0;
  try {
    device?.destroy();
  } catch {
    /* already gone */
  }
  device = null;
  call = null;
  if (s.phase !== "idle") set({ phase: "ended", error, seconds });
}

export function hangUpPstn() {
  try {
    call?.disconnect();
  } catch {
    /* ignore */
  }
  end(null);
}
export function mutePstn(m: boolean) {
  try {
    call?.mute(m);
    set({ muted: m });
  } catch {
    /* ignore */
  }
}
export function dtmfPstn(d: string) {
  try {
    call?.sendDigits(d);
  } catch {
    /* ignore */
  }
}
export const resetPstn = () => set({ phase: "idle", number: null, muted: false, startedAt: null, error: null, seconds: 0 });
