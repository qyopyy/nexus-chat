"use client";

import { useEffect, useRef, useState } from "react";
import { supabase, errorText } from "./supabase";
import { useApp, toast } from "@/store/app";
import { thisDeviceId, refreshHandset, isPhoneDevice, type Handset } from "./handset";
import { useAcetatePlayer } from "./acetatePlayer";
import { addCloudFiles, addVoiceMemo, cloudUnlocked } from "./nexusCloud";
import { recordVoiceBlob } from "./voiceMemo";
import { sendDrop } from "./nexusDrop";
import { openConversation } from "./data";
import { setPhoneFocusUntil } from "./phoneFocus";
import { locatorOptIn, refreshLocationNow } from "./locator";
import { haptic } from "./haptics";
import { beepWav, wavDataUri } from "./ringTone";

export type PhoneCommandKind =
  | "open_url"
  | "note"
  | "clipboard"
  | "clipboard_pull"
  | "ring"
  | "vibrate"
  | "torch"
  | "find_stop"
  | "locate"
  | "play"
  | "pause"
  | "next"
  | "prev"
  | "volume"
  | "seek"
  | "sleep"
  | "crossfade"
  | "ping"
  | "camera"
  | "voice"
  | "sign_out"
  | "screenshot"
  | "gallery"
  | "message"
  | "speak"
  | "timer"
  | "wake_on"
  | "wake_off"
  | "reload"
  | "battery_now"
  | "sos";

export type PhoneCommand = {
  id: string;
  user_id: string;
  device_id: string;
  kind: PhoneCommandKind;
  payload: { url?: string; text?: string; delta?: number; seconds?: number; minutes?: number; ms?: number };
  status: "pending" | "done" | "denied" | "expired";
  created_at: string;
};

export type ClipboardItem = {
  id: string;
  user_id: string;
  device_id: string | null;
  direction: "to_phone" | "to_computer";
  body: string;
  created_at: string;
};

export type HandsetGrant = {
  user_id: string;
  device_id: string;
  clipboard: boolean;
  files: boolean;
  chats: boolean;
  find: boolean;
  acetate: boolean;
  screenshot: boolean;
  gallery: boolean;
  focus: boolean;
};

export const DEFAULT_GRANT: Omit<HandsetGrant, "user_id" | "device_id"> = {
  clipboard: true,
  files: true,
  chats: true,
  find: true,
  acetate: true,
  screenshot: false,
  gallery: false,
  focus: true,
};

export type HandsetInbox = {
  id: string;
  user_id: string;
  from_device: string | null;
  kind: "note" | "link" | "clipboard" | "share";
  body: string;
  created_at: string;
  seen_at: string | null;
};

export type DeviceNotice = {
  id: number;
  user_id: string;
  device_id: string | null;
  title: string;
  body: string | null;
  href: string | null;
  created_at: string;
  seen_at: string | null;
};

const SENSITIVE = new Set<PhoneCommandKind>(["camera", "voice", "sign_out", "screenshot", "gallery", "clipboard_pull"]);

export async function sendCommand(deviceId: string, kind: PhoneCommandKind, payload: PhoneCommand["payload"] = {}) {
  const userId = useApp.getState().userId;
  if (!userId) throw new Error("Sign in required");
  const { error } = await supabase.from("nexus_handset_commands").insert({ user_id: userId, device_id: deviceId, kind, payload });
  if (error) throw new Error(errorText(error));
  if (kind === "clipboard" && payload.text) await saveClipboard("to_phone", payload.text);
}

export async function resolveCommand(id: string, status: "done" | "denied") {
  const { error } = await supabase.from("nexus_handset_commands").update({ status }).eq("id", id).eq("status", "pending");
  if (error) throw new Error(errorText(error));
}

function claimCommand(id: string) {
  const key = `nexus.phone.cmd.${id}`;
  try {
    const raw = localStorage.getItem(key);
    if (raw === "done") return "done" as const;
    if (raw?.startsWith("run:")) {
      const at = Number(raw.slice(4));
      if (Number.isFinite(at) && Date.now() - at < 20_000) return "busy" as const;
    }
    localStorage.setItem(key, `run:${Date.now()}`);
  } catch {
    /* private mode: this tab still runs the command */
  }
  return "mine" as const;
}

function finishClaim(id: string) {
  try {
    localStorage.setItem(`nexus.phone.cmd.${id}`, "done");
  } catch {
    /* private mode */
  }
}

export async function setControlEnabled(on: boolean) {
  const userId = useApp.getState().userId;
  if (!userId) throw new Error("Sign in required");
  const { error } = await supabase.from("nexus_handsets").update({ control_enabled: on }).eq("user_id", userId).eq("device_id", thisDeviceId());
  if (error) throw new Error(errorText(error));
  // Remember an explicit "off" so the phone never switches itself back on
  try {
    if (on) localStorage.removeItem(CONTROL_OFF_KEY);
    else localStorage.setItem(CONTROL_OFF_KEY, "1");
  } catch {
    /* private mode */
  }
}

const CONTROL_OFF_KEY = "nexus:phonelink:off";

function ownerTurnedControlOff() {
  try {
    return localStorage.getItem(CONTROL_OFF_KEY) === "1";
  } catch {
    return false;
  }
}

export async function saveClipboard(direction: "to_phone" | "to_computer", body: string) {
  const userId = useApp.getState().userId;
  if (!userId) throw new Error("Sign in required");
  const text = body.trim().slice(0, 4000);
  if (!text) return;
  const { error } = await supabase.from("nexus_clipboard").insert({
    user_id: userId,
    device_id: thisDeviceId(),
    direction,
    body: text,
  });
  if (error) throw new Error(errorText(error));
}

export async function listClipboard() {
  const userId = useApp.getState().userId;
  if (!userId) return [] as ClipboardItem[];
  const { data } = await supabase.from("nexus_clipboard").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(40);
  return (data ?? []) as ClipboardItem[];
}

let chatMirrorCache: { at: number; allowed: boolean } | null = null;

/** Message previews are copied to your other screens only while this phone's "Chat reply" permission is on. */
async function chatMirrorAllowed() {
  if (chatMirrorCache && Date.now() - chatMirrorCache.at < 30_000) return chatMirrorCache.allowed;
  let allowed: boolean = DEFAULT_GRANT.chats;
  try {
    const grant = await loadGrant(thisDeviceId());
    allowed = grant?.chats ?? DEFAULT_GRANT.chats;
  } catch {
    return false; // unknown: do not copy message text
  }
  chatMirrorCache = { at: Date.now(), allowed };
  return allowed;
}

export async function recordChatNotice(input: { title: string; body?: string | null; href?: string | null }) {
  if (!(await chatMirrorAllowed())) return;
  await recordDeviceNotice(input);
}

export async function loadGrant(deviceId: string) {
  const userId = useApp.getState().userId;
  if (!userId) return null;
  const { data } = await supabase.from("nexus_handset_grants").select("*").eq("user_id", userId).eq("device_id", deviceId).maybeSingle();
  return (data as HandsetGrant | null) ?? null;
}

export async function saveGrant(deviceId: string, patch: Partial<Omit<HandsetGrant, "user_id" | "device_id">>) {
  const userId = useApp.getState().userId;
  if (!userId) throw new Error("Sign in required");
  const current = (await loadGrant(deviceId)) ?? { ...DEFAULT_GRANT, user_id: userId, device_id: deviceId };
  const { error } = await supabase.from("nexus_handset_grants").upsert({
    ...current,
    ...patch,
    user_id: userId,
    device_id: deviceId,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(errorText(error));
  chatMirrorCache = null;
}

export async function setDeviceFocus(deviceId: string, minutes: number) {
  const userId = useApp.getState().userId;
  if (!userId) throw new Error("Sign in required");
  const focus_until = minutes > 0 ? new Date(Date.now() + minutes * 60_000).toISOString() : null;
  const { error } = await supabase.from("nexus_handsets").update({ focus_until }).eq("user_id", userId).eq("device_id", deviceId);
  if (error) throw new Error(errorText(error));
}

export async function sendToComputers(kind: "note" | "link" | "clipboard" | "share", body: string) {
  const userId = useApp.getState().userId;
  if (!userId) throw new Error("Sign in required");
  const text = body.trim().slice(0, 4000);
  if (!text) throw new Error("Nothing to send");
  const { error } = await supabase.from("nexus_handset_inbox").insert({ user_id: userId, from_device: thisDeviceId(), kind, body: text });
  if (error) throw new Error(errorText(error));
  if (kind === "clipboard" || kind === "share") await saveClipboard("to_computer", text);
}

export async function recordDeviceNotice(input: { title: string; body?: string | null; href?: string | null }) {
  const userId = useApp.getState().userId;
  if (!userId) return;
  await supabase.from("nexus_device_notices").insert({
    user_id: userId,
    device_id: thisDeviceId(),
    title: input.title.slice(0, 120),
    body: input.body?.slice(0, 240) ?? null,
    href: input.href?.slice(0, 300) ?? null,
  });
}

export async function listInbox() {
  const userId = useApp.getState().userId;
  if (!userId) return [] as HandsetInbox[];
  const { data } = await supabase.from("nexus_handset_inbox").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(30);
  return (data ?? []) as HandsetInbox[];
}

export async function listNotices() {
  const userId = useApp.getState().userId;
  if (!userId) return [] as DeviceNotice[];
  const { data } = await supabase.from("nexus_device_notices").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(30);
  return (data ?? []) as DeviceNotice[];
}

export async function markNoticeSeen(id: number) {
  await supabase.from("nexus_device_notices").update({ seen_at: new Date().toISOString() }).eq("id", id);
}

let torchStream: MediaStream | null = null;
let ringTimer = 0;
let ringBuzz = 0;
let ringStop = 0;
let ringCtx: AudioContext | null = null;
let ringAudio: HTMLAudioElement | null = null;

type AudioCtor = typeof AudioContext;

function audioCtor(): AudioCtor | null {
  if (typeof window === "undefined") return null;
  return window.AudioContext || (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext || null;
}

/** Call from a tap so a later ring can make sound. iOS blocks audio that starts from a network event. */
export function armPhoneAudio() {
  const Ctor = audioCtor();
  if (!Ctor) return;
  try {
    if (!ringCtx) ringCtx = new Ctor();
    void ringCtx.resume().catch(() => undefined);
    const buf = ringCtx.createBuffer(1, 1, 22050);
    const src = ringCtx.createBufferSource();
    src.buffer = buf;
    src.connect(ringCtx.destination);
    src.start();
  } catch {
    /* this browser still has audio locked */
  }
}

export function stopFindEffects() {
  window.clearInterval(ringTimer);
  window.clearInterval(ringBuzz);
  window.clearTimeout(ringStop);
  ringTimer = 0;
  ringBuzz = 0;
  ringStop = 0;
  if (ringAudio) {
    ringAudio.pause();
    ringAudio.src = "";
    ringAudio = null;
  }
  torchStream?.getTracks().forEach((track) => track.stop());
  torchStream = null;
  navigator.vibrate?.(0);
  const flash = document.getElementById("nexus-find-flash");
  if (flash) {
    window.clearInterval(Number(flash.dataset.timer));
    flash.remove();
  }
}

function buzz() {
  try {
    haptic.heavy();
  } catch {
    /* haptics plugin missing */
  }
  try {
    navigator.vibrate?.([400, 180, 400]);
  } catch {
    /* iOS Safari ignores vibrate */
  }
}

function playBeep() {
  if (!ringCtx) return;
  void ringCtx.resume().then(() => {
    if (!ringCtx) return;
    const osc = ringCtx.createOscillator();
    const gain = ringCtx.createGain();
    osc.frequency.value = 880;
    gain.gain.value = 0.35;
    osc.connect(gain);
    gain.connect(ringCtx.destination);
    const now = ringCtx.currentTime;
    osc.start(now);
    osc.stop(now + 0.4);
  }).catch(() => undefined);
}

async function ringBanner() {
  const cap = (window as unknown as { Capacitor?: { Plugins?: { LocalNotifications?: { requestPermissions?: () => Promise<unknown>; schedule?: (body: unknown) => Promise<unknown> } } } }).Capacitor;
  const notes = cap?.Plugins?.LocalNotifications;
  if (!notes?.schedule) return;
  try {
    await notes.requestPermissions?.();
    await notes.schedule({
      notifications: [
        {
          id: 880880,
          title: "Nexus is ringing this phone",
          body: "The app is open. Tap Stop on the screen to end it.",
          sound: "default",
          channelId: "messages",
        },
      ],
    });
  } catch {
    /* notifications are off; the screen and haptics still ring */
  }
}

/** Full-screen ring. Sound, haptics, and a banner each fail on their own without cancelling the others. */
export function startRing() {
  stopFindEffects();
  const flash = document.createElement("div");
  flash.id = "nexus-find-flash";
  flash.setAttribute("role", "alertdialog");
  flash.setAttribute("aria-label", "Nexus is ringing this phone");
  flash.style.cssText = "position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;background:#fff;color:#111;font:700 28px system-ui;text-align:center;padding:24px";
  const label = document.createElement("div");
  label.textContent = "Nexus is ringing this phone";
  const stop = document.createElement("button");
  stop.type = "button";
  stop.textContent = "Stop";
  stop.style.cssText = "margin-top:22px;border:0;border-radius:999px;padding:12px 28px;font:700 16px system-ui;background:#111;color:#fff";
  stop.onclick = () => stopFindEffects();
  flash.append(label, stop);
  document.body.appendChild(flash);
  let on = true;
  const blink = window.setInterval(() => {
    on = !on;
    flash.style.background = on ? "#fff" : "#111";
    flash.style.color = on ? "#111" : "#fff";
    label.style.color = flash.style.color;
  }, 500);
  flash.dataset.timer = String(blink);
  armPhoneAudio();
  try {
    ringAudio = new Audio(wavDataUri(beepWav()));
    ringAudio.loop = true;
    void ringAudio.play().catch(() => undefined);
  } catch {
    /* no audio element */
  }
  playBeep();
  ringTimer = window.setInterval(playBeep, 1200);
  buzz();
  ringBuzz = window.setInterval(buzz, 900);
  void ringBanner();
  ringStop = window.setTimeout(() => stopFindEffects(), 30_000);
}

async function startTorch() {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
  torchStream = stream;
  const track = stream.getVideoTracks()[0];
  await track.applyConstraints({ advanced: [{ torch: true } as MediaTrackConstraintSet] });
}

let wakeLock: { release: () => Promise<void> } | null = null;
let timerHandle = 0;

/** A full-screen note from the computer. The person on the phone dismisses it. */
function showPhoneMessage(text: string) {
  document.getElementById("nexus-phone-message")?.remove();
  const box = document.createElement("div");
  box.id = "nexus-phone-message";
  box.setAttribute("role", "alertdialog");
  box.setAttribute("aria-label", "Message from your computer");
  box.style.cssText = "position:fixed;inset:0;z-index:80;display:grid;place-items:center;background:rgba(0,0,0,.88);color:#fff;font:600 26px/1.35 system-ui;text-align:center;padding:28px";
  const inner = document.createElement("div");
  inner.style.cssText = "max-width:520px";
  const label = document.createElement("div");
  label.textContent = "From your computer";
  label.style.cssText = "font:700 12px system-ui;letter-spacing:.2em;text-transform:uppercase;color:#7ee0c6;margin-bottom:14px";
  const body = document.createElement("div");
  body.textContent = text; // text only, never HTML
  const close = document.createElement("button");
  close.textContent = "Dismiss";
  close.style.cssText = "margin-top:26px;border:0;border-radius:999px;padding:12px 28px;font:700 16px system-ui;background:#f4f1ea;color:#070709";
  close.onclick = () => box.remove();
  inner.append(label, body, close);
  box.append(inner);
  document.body.appendChild(box);
  close.focus();
}

async function runCommand(command: PhoneCommand) {
  const payload = command.payload ?? {};
  if (command.kind === "message") {
    const text = String(payload.text ?? "").trim().slice(0, 240);
    if (!text) throw new Error("Empty message");
    showPhoneMessage(text);
    navigator.vibrate?.(200);
    return;
  }
  if (command.kind === "speak") {
    const text = String(payload.text ?? "").trim().slice(0, 240);
    if (!text) throw new Error("Nothing to say");
    if (!("speechSynthesis" in window)) {
      showPhoneMessage(text);
      toast("This browser can't speak aloud, so the text is on screen instead.", "info");
      return;
    }
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
    return;
  }
  if (command.kind === "timer") {
    window.clearTimeout(timerHandle);
    const minutes = Math.min(180, Math.max(0, Math.floor(Number(payload.minutes) || 0)));
    if (minutes === 0) {
      toast("Timer cancelled", "info");
      return;
    }
    timerHandle = window.setTimeout(() => {
      startRing();
      showPhoneMessage(`Your ${minutes}-minute timer from your computer is done.`);
    }, minutes * 60_000);
    toast(`Timer set for ${minutes} min. Keep Nexus open on this phone.`, "info");
    return;
  }
  if (command.kind === "wake_on" || command.kind === "wake_off") {
    if (command.kind === "wake_off") {
      await wakeLock?.release().catch(() => undefined);
      wakeLock = null;
      toast("Screen can sleep again", "info");
      return;
    }
    const api = (navigator as unknown as { wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
    if (!api) throw new Error("This browser can't keep the screen awake");
    wakeLock = await api.request("screen");
    toast("Keeping the screen awake while Nexus is open", "info");
    return;
  }
  if (command.kind === "battery_now") {
    await refreshHandset();
    return;
  }
  if (command.kind === "sos") {
    const dot = 150, dash = 450, gap = 150;
    const ok = navigator.vibrate?.([dot, gap, dot, gap, dot, gap, dash, gap, dash, gap, dash, gap, dot, gap, dot, gap, dot]);
    if (!ok) toast("This browser did not vibrate. iOS Safari usually ignores vibrate.", "info");
    return;
  }
  if (command.kind === "reload") {
    // Resolve first: reloading before the command is marked done would replay it forever.
    await resolveCommand(command.id, "done");
    finishClaim(command.id);
    window.setTimeout(() => window.location.reload(), 400);
    return;
  }
  if (command.kind === "find_stop") {
    stopFindEffects();
    return;
  }
  if (command.kind === "ring" || command.kind === "locate") {
    if (command.kind === "ring") {
      startRing();
      toast("Your computer is ringing this phone", "info");
      if (locatorOptIn()) void refreshLocationNow().catch(() => undefined);
      return;
    }
    if (!locatorOptIn()) {
      toast("Location sharing is off on this phone. Turn it on in Locator.", "info");
      return;
    }
    try {
      await refreshLocationNow();
      toast("Sent a fresh location fix", "success");
    } catch {
      toast("This phone could not read a location fix.", "info");
    }
    return;
  }
  if (command.kind === "vibrate") {
    const ok = navigator.vibrate?.([500, 200, 500, 200, 800]);
    if (!ok) toast("This browser did not vibrate. iOS Safari usually ignores vibrate.", "info");
    else toast("Vibrating", "info");
    return;
  }
  if (command.kind === "torch") {
    try {
      await startTorch();
      toast("Flashlight is on. Your computer can turn it off.", "info");
    } catch {
      toast("This browser cannot toggle the flashlight. Android can when Nexus is open. iOS Safari cannot.", "info");
    }
    return;
  }
  if (command.kind === "open_url" && payload.url) {
    const url = payload.url;
    if (url.startsWith("/?conv=")) {
      const id = new URL(url, window.location.origin).searchParams.get("conv");
      if (id) {
        sessionStorage.setItem("nexus:open-conv", id);
        if (window.location.pathname === "/") openConversation(id, null);
        else window.location.assign(url);
        return;
      }
    }
    if (url.startsWith("/")) window.location.assign(url);
    else window.open(url, "_blank", "noopener");
    return;
  }
  if (command.kind === "note" || command.kind === "clipboard") {
    const text = payload.text || "";
    if (text && navigator.clipboard?.writeText) await navigator.clipboard.writeText(text).catch(() => undefined);
    toast(command.kind === "clipboard" ? "Clipboard text from your computer" : "Note from your computer", "info");
    return;
  }
  const player = useAcetatePlayer.getState();
  if (command.kind === "play" || command.kind === "pause") player.setPlaying(command.kind === "play");
  if (command.kind === "next") player.next();
  if (command.kind === "prev") player.prev();
  if (command.kind === "volume") {
    if (!player.queue.length) {
      toast("Volume here only changes Acetate, and nothing is playing.", "info");
      return;
    }
    player.setVolume(player.volume + (payload.delta ?? 0));
  }
  if (command.kind === "seek") player.seek(Math.max(0, Number(payload.seconds) || 0));
  if (command.kind === "sleep") player.setSleep(Math.max(0, Number(payload.minutes) || 0));
  if (command.kind === "crossfade") player.setCrossfade(Math.max(0, Number(payload.ms) || 0));
  if (command.kind === "ping") toast("Your computer checked this phone", "info");
}

async function finishSensitive(command: PhoneCommand, allow: boolean) {
  if (!allow) {
    await resolveCommand(command.id, "denied");
    return;
  }
  if (command.kind === "sign_out") {
    await resolveCommand(command.id, "done");
    const userId = useApp.getState().userId;
    if (userId) await supabase.from("nexus_handsets").delete().eq("user_id", userId).eq("device_id", thisDeviceId());
    await supabase.auth.signOut({ scope: "local" });
    return;
  }
  if (command.kind === "camera") {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.setAttribute("capture", "environment");
    const file = await new Promise<File | null>((resolve) => {
      input.onchange = () => resolve(input.files?.[0] ?? null);
      input.click();
    });
    if (!file) {
      await resolveCommand(command.id, "denied");
      return;
    }
    if (cloudUnlocked()) await addCloudFiles([file], "photo");
    else await sendDrop(file);
    toast(cloudUnlocked() ? "Photo saved to Cloud" : "Photo sent to your Nexus inbox", "success");
  }
  if (command.kind === "screenshot" || command.kind === "gallery") {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    if (command.kind === "gallery") input.multiple = true;
    const files = await new Promise<File[]>((resolve) => {
      input.onchange = () => resolve([...(input.files ?? [])]);
      input.click();
    });
    if (!files.length) {
      await resolveCommand(command.id, "denied");
      return;
    }
    for (const file of files.slice(0, 8)) await sendDrop(file);
    toast(command.kind === "screenshot" ? "Screenshot sent to your computer" : "Photos sent to your computer", "success");
  }
  if (command.kind === "clipboard_pull") {
    let text = "";
    try {
      text = await navigator.clipboard.readText();
    } catch {
      toast("This phone did not share the clipboard. iOS only allows a read right after you tap Allow, and some browsers never do.", "info");
      await resolveCommand(command.id, "denied");
      return;
    }
    if (!text.trim()) {
      await resolveCommand(command.id, "denied");
      return;
    }
    await sendToComputers("clipboard", text);
    toast("Clipboard sent to your computer", "success");
  }
  if (command.kind === "voice") {
    const file = await recordVoiceBlob(8000);
    if (cloudUnlocked()) await addVoiceMemo(file);
    else await sendDrop(file);
    toast("Voice memo saved", "success");
  }
  await resolveCommand(command.id, "done");
}

export function usePhoneAgent(userId: string | null) {
  const [prompt, setPrompt] = useState<PhoneCommand | null>(null);
  const [lost, setLost] = useState<Handset | null>(null);
  const seen = useRef(new Set<string>());
  const mine = thisDeviceId();

  useEffect(() => {
    if (!userId) return;
    let live = true;
    const loadLost = async () => {
      const { data } = await supabase.from("nexus_handsets").select("*").eq("user_id", userId).eq("device_id", mine).maybeSingle();
      if (live) setLost((data as Handset | null)?.lost ? (data as Handset) : null);
    };
    const take = async () => {
      const { data: self } = await supabase.from("nexus_handsets").select("control_enabled, lost, lost_message, label, focus_until").eq("user_id", userId).eq("device_id", mine).maybeSingle();
      if (!live) return;
      const row = self as (Handset & { focus_until?: string | null }) | null;
      setLost(row?.lost ? row : null);
      setPhoneFocusUntil(row?.focus_until ? Date.parse(row.focus_until) : null);
      if (!row) return;
      if (!row.control_enabled) {
        // Phone Link is on unless this phone's owner switched it off here. Phones registered
        // before that became the default come back on by themselves.
        if (ownerTurnedControlOff() || !isPhoneDevice()) return;
        const { error } = await supabase.from("nexus_handsets").update({ control_enabled: true }).eq("user_id", userId).eq("device_id", mine);
        if (error) return;
      }
      const { data } = await supabase
        .from("nexus_handset_commands")
        .select("*")
        .eq("user_id", userId)
        .eq("device_id", mine)
        .eq("status", "pending")
        .order("created_at", { ascending: true })
        .limit(8);
      for (const command of (data ?? []) as PhoneCommand[]) {
        if (seen.current.has(command.id)) continue;
        const claim = claimCommand(command.id);
        if (claim === "done") {
          seen.current.add(command.id);
          continue;
        }
        if (claim === "busy") continue;
        if (Date.now() - Date.parse(command.created_at) > 10 * 60_000) {
          try {
            await resolveCommand(command.id, "denied");
            finishClaim(command.id);
            seen.current.add(command.id);
          } catch {
            /* leave it pending so the next poll can retry */
          }
          continue;
        }
        if (SENSITIVE.has(command.kind)) {
          seen.current.add(command.id);
          setPrompt(command);
          if (document.hidden && "Notification" in window && Notification.permission === "granted") {
            new Notification("Nexus Phone Link", { body: "Your computer asked this phone to confirm an action." });
          }
          break;
        }
        try {
          await runCommand(command);
          await resolveCommand(command.id, "done");
          finishClaim(command.id);
          seen.current.add(command.id);
        } catch (error) {
          toast(error instanceof Error ? error.message : "That phone action failed", "error");
          try {
            await resolveCommand(command.id, "denied");
            finishClaim(command.id);
            seen.current.add(command.id);
          } catch {
            try {
              localStorage.removeItem(`nexus.phone.cmd.${command.id}`);
            } catch {
              /* retry next poll */
            }
          }
        }
      }
    };
    void loadLost();
    void take();
    const arm = () => armPhoneAudio();
    window.addEventListener("pointerdown", arm, { once: true });
    const onVisible = () => {
      if (!document.hidden) void take();
    };
    document.addEventListener("visibilitychange", onVisible);
    const channel = supabase
      .channel(`phone-agent:${mine}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "nexus_handset_commands", filter: `user_id=eq.${userId}` }, () => void take())
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "nexus_handsets", filter: `user_id=eq.${userId}` }, () => void take())
      .subscribe();
    const timer = window.setInterval(() => void take(), 2500);
    return () => {
      live = false;
      window.removeEventListener("pointerdown", arm);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
      void supabase.removeChannel(channel);
    };
  }, [userId, mine]);

  return {
    prompt,
    lost,
    allow: () => {
      if (!prompt) return;
      const current = prompt;
      setPrompt(null);
      void finishSensitive(current, true)
        .then(() => finishClaim(current.id))
        .catch((error: Error) => {
          seen.current.delete(current.id);
          try {
            localStorage.removeItem(`nexus.phone.cmd.${current.id}`);
          } catch {
            /* retry */
          }
          toast(error.message, "error");
        });
    },
    deny: () => {
      if (!prompt) return;
      const current = prompt;
      setPrompt(null);
      void finishSensitive(current, false)
        .then(() => finishClaim(current.id))
        .catch(() => seen.current.delete(current.id));
    },
  };
}
