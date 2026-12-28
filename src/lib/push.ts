"use client";

import { create } from "zustand";
import { supabase, errorText } from "./supabase";
import { useApp, toast } from "@/store/app";
import { openConversation } from "./data";
import { isBumpApp, isNativeApp } from "./useMobile";

// Push notifications for new messages.
//  • Browsers + installed web app (Android Chrome, desktop, iPhone "Add to Home Screen" on iOS 16.4+) → Web Push
//  • Android app → Firebase Cloud Messaging when the app was built with Firebase (user agent contains "NexusFCM")
//  • Both native apps → local notifications while the app is open in the background

export const VAPID_PUBLIC_KEY = "BMXzC1bmqYuLLtuLmATTSHLgrkqEB4U_CWgB8CfcMgz6oQ69TwYqj8VH8sYL4Z2vAe_YMKPZvDWZGz0SjdjsSsw";

type Cap = {
  Capacitor?: {
    getPlatform?: () => string;
    Plugins?: {
      PushNotifications?: any;
      LocalNotifications?: any;
      Badge?: any;
    };
  };
};
const cap = () => (typeof window === "undefined" ? undefined : (window as unknown as Cap).Capacitor);
const platform = () => cap()?.getPlatform?.() ?? "web";

export type PushState = "unsupported" | "ios-install" | "default" | "denied" | "on" | "native-local" | "native-push";
export const usePush = create<{ state: PushState; busy: boolean }>(() => ({ state: "default", busy: false }));

const isIOS = () => typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent) && !isNativeApp();
const standalone = () =>
  typeof window !== "undefined" && (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true);
const webPushSupported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const fcmBuild = () => typeof navigator !== "undefined" && /NexusFCM/.test(navigator.userAgent);
const isIosNative = () => isNativeApp() && platform() === "ios";
/** real closed-app push: FCM on Android builds, APNs on iOS builds (needs Push Notifications capability in the IPA) */
const nativePushCapable = () => !!cap()?.Plugins?.PushNotifications && (fcmBuild() || isIosNative());
/** App Store bundle ids — APNs topic must match the app that registered */
const appBundle = () => (isBumpApp() ? "hu.qyopy.bump.B44X8B76QR" : "hu.qyopy.nexus.B44X8B76QR");
let apnsRegistered = false;

function b64ToBytes(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function save(kind: "web" | "fcm" | "apns", endpoint: string, p256dh: string | null, auth: string | null) {
  const args: Record<string, unknown> = { p_kind: kind, p_endpoint: endpoint, p_p256dh: p256dh, p_auth: auth, p_platform: platform() };
  if (kind === "apns") args.p_app = appBundle();
  const { error } = await supabase.rpc("register_push", args);
  if (error) throw new Error(errorText(error));
}

/** what we can offer on this device right now */
export async function detectPush(): Promise<PushState> {
  if (isNativeApp()) {
    const plugins = cap()?.Plugins;
    if (plugins?.PushNotifications && nativePushCapable()) {
      const p = await plugins.PushNotifications.checkPermissions().catch(() => ({ receive: "prompt" }));
      if (p.receive === "granted") return "native-push";
      // older iPhone builds: local banners already allowed → keep them working until push is turned on
      if (plugins.LocalNotifications) {
        const l = await plugins.LocalNotifications.checkPermissions().catch(() => ({ display: "prompt" }));
        if (l.display === "granted") return "native-local";
      }
      return p.receive === "denied" ? "denied" : "default";
    }
    if (plugins?.LocalNotifications) {
      const p = await plugins.LocalNotifications.checkPermissions().catch(() => ({ display: "prompt" }));
      return p.display === "granted" ? "native-local" : p.display === "denied" ? "denied" : "default";
    }
    return "unsupported";
  }
  if (isIOS() && !standalone()) return "ios-install";
  if (!webPushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  if (Notification.permission !== "granted") return "default";
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  webSubLive = !!sub;
  webSubCheckedAt = Date.now();
  return sub ? "on" : "default";
}

/* ── web-push subscription liveness (1.63.0) ──────────────────────────
 * The zustand push state is only a belief. iOS invalidates PWA push
 * subscriptions silently and the server deletes endpoints that answer
 * 404/410, so "state: on" can describe a subscription that no longer
 * exists anywhere — and every code path that trusted the belief (the
 * realtime local-notification fallback) showed nothing at all. Track
 * whether a live subscription was actually verified on this device. */
let webSubLive: boolean | null = null;
let webSubCheckedAt = 0;

/** Last verified web-push subscription state: true / false / null = never checked. */
export function webPushSubLive(): boolean | null {
  return webSubLive;
}

/** Re-check for a live subscription (cached 30 s); updates webPushSubLive(). */
export async function refreshWebPushSubLive(): Promise<boolean | null> {
  if (isNativeApp() || !webPushSupported()) return webSubLive;
  if (webSubLive !== null && Date.now() - webSubCheckedAt < 30_000) return webSubLive;
  try {
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = await reg?.pushManager.getSubscription();
    webSubLive = !!sub;
    webSubCheckedAt = Date.now();
  } catch {
    /* keep the last known value */
  }
  return webSubLive;
}

async function webSubscribe() {
  const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(VAPID_PUBLIC_KEY) });
  const j = sub.toJSON() as { endpoint: string; keys?: { p256dh: string; auth: string } };
  await save("web", j.endpoint, j.keys?.p256dh ?? null, j.keys?.auth ?? null);
  webSubLive = true;
  webSubCheckedAt = Date.now();
}

/**
 * Self-heal (1.63.0): permission is granted but the subscription is gone
 * (iOS dropped it / server cleaned it up) — recreate + re-register it
 * without making the user re-tap "Turn on notifications".
 */
export async function ensureWebPush(): Promise<boolean> {
  if (isNativeApp() || !webPushSupported()) return false;
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return false;
  if ((await refreshWebPushSubLive()) === true) return true;
  try {
    await webSubscribe();
    usePush.setState({ state: "on" });
    return true;
  } catch {
    return false;
  }
}

let nativeListeners = false;
async function wireLocalListeners(LN: any) {
  if (nativeListeners) return;
  nativeListeners = true;
  await LN.addListener("localNotificationActionPerformed", (a: { notification?: { extra?: { conversation_id?: string; kind?: string } } }) => {
    if (a.notification?.extra?.kind === "badge-sync") return;
    const c = a.notification?.extra?.conversation_id;
    if (c) openChat(c);
  });
}

async function nativeRegister() {
  const plugins = cap()?.Plugins!;
  if (plugins.PushNotifications && nativePushCapable()) {
    const P = plugins.PushNotifications;
    const kind = isIosNative() ? "apns" : "fcm";
    if (!nativeListeners) {
      nativeListeners = true;
      await P.addListener("registration", (t: { value: string }) => {
        // 1.63.0: only trust APNs delivery once the token is actually saved
        // server-side. Before, the flag flipped on the registration event
        // and save errors were swallowed — so on iPhone the local banner
        // was suppressed in favour of an APNs push that could never send.
        void save(kind, t.value, null, null)
          .then(() => {
            if (kind === "apns") apnsRegistered = true;
          })
          .catch((e) => console.warn("push token save failed — local banners stay on", e));
      });
      await P.addListener("registrationError", (e: unknown) => console.warn("push registration failed", e));
      await P.addListener("pushNotificationActionPerformed", (a: { notification?: { data?: { conversation_id?: string; url?: string } } }) => {
        const d = a.notification?.data;
        if (d?.conversation_id) openChat(d.conversation_id);
        else if (d?.url && /^\/(wump|bump)\//.test(d.url)) window.location.href = d.url;
      });
    }
    await P.createChannel?.({ id: "messages", name: "Messages", importance: 5, visibility: 1, vibration: true }).catch(() => {});
    await P.createChannel?.({ id: "calls", name: "Calls", importance: 5, visibility: 1, vibration: true }).catch(() => {});
    await P.register();
    // also wire local notifications so iOS can show banners while the WebView is alive
    if (plugins.LocalNotifications) {
      await wireLocalListeners(plugins.LocalNotifications);
      await plugins.LocalNotifications.createChannel?.({ id: "messages", name: "Messages", importance: 5, vibration: true, sound: "default" }).catch(() => {});
    }
    return "native-push" as const;
  }
  if (plugins.LocalNotifications) {
    await wireLocalListeners(plugins.LocalNotifications);
    await plugins.LocalNotifications.createChannel?.({ id: "messages", name: "Messages", importance: 5, vibration: true, sound: "default" }).catch(() => {});
    // iOS IPA: request Badge permission so the home-screen count can update
    try {
      await plugins.Badge?.requestPermissions?.();
    } catch {
      /* optional plugin */
    }
    return "native-local" as const;
  }
  return "unsupported" as const;
}

/** ask permission + subscribe this device */
export async function enablePush() {
  usePush.setState({ busy: true });
  try {
    if (isNativeApp()) {
      const plugins = cap()?.Plugins;
      const api = plugins?.PushNotifications && nativePushCapable() ? plugins.PushNotifications : plugins?.LocalNotifications;
      if (!api) throw new Error("Notifications aren't available in this app build");
      const p = await api.requestPermissions();
      if ((p.receive ?? p.display) !== "granted") {
        usePush.setState({ state: "denied" });
        return;
      }
      usePush.setState({ state: await nativeRegister() });
    } else {
      if (isIOS() && !standalone()) {
        usePush.setState({ state: "ios-install" });
        return;
      }
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        usePush.setState({ state: perm === "denied" ? "denied" : "default" });
        return;
      }
      await webSubscribe();
      usePush.setState({ state: "on" });
      toast("Notifications are on for this device", "success");
    }
  } catch (e) {
    toast(`Couldn't turn on notifications: ${(e as Error).message}`, "error");
  } finally {
    usePush.setState({ busy: false });
  }
}

export async function disablePush() {
  try {
    if (webPushSupported()) {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await supabase.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
        await sub.unsubscribe();
      }
      webSubLive = false;
      webSubCheckedAt = Date.now();
    }
  } catch {
    /* ignore */
  }
  usePush.setState({ state: await detectPush() });
}

function openChat(convId: string) {
  const s = useApp.getState();
  const inChats = s.chatList.some((c) => c.id === convId);
  let spaceId: string | null = null;
  if (!inChats) for (const [sid, list] of Object.entries(s.channels)) if (list.some((c) => c.id === convId)) spaceId = sid;
  useApp.setState({ hub: null, mobileTab: spaceId ? "spaces" : "chats" });
  openConversation(convId, spaceId);
}

/** boot: refresh this device's subscription, open the chat a notification pointed at */
export async function startPush() {
  if (typeof window === "undefined") return;
  // opened from a notification (/?c=<conversation>)
  const c = new URLSearchParams(window.location.search).get("c");
  if (c) {
    openChat(c);
    window.history.replaceState(null, "", "/");
  }
  navigator.serviceWorker?.addEventListener("message", (e: MessageEvent) => {
    if (e.data?.type === "nexus:open" && e.data.conversation_id) openChat(e.data.conversation_id);
  });

  const state = await detectPush();
  usePush.setState({ state });
  try {
    if (state === "on") await webSubscribe(); // keeps keys + last_seen fresh
    else if (state === "default" && !isNativeApp() && (await ensureWebPush())) {
      // 1.63.0: permission granted but the subscription had silently died
      // (the classic iPhone PWA failure) — ensureWebPush just recreated it
      // and flipped the state to "on"; without this, push stayed dead until
      // the user happened to re-open Settings and re-tap the button.
    } else if (state === "native-push" || state === "native-local") {
      await nativeRegister();
      const { syncAppBadge } = await import("./badge");
      void syncAppBadge();
    }
  } catch {
    /* offline */
  }
}

/** native apps: OS banner for messages that arrive while the app is backgrounded (critical for iPhone IPA). */
export async function nativeLocalNotify(title: string, body: string, conversationId: string, badgeCount?: number) {
  if (!isNativeApp()) return false;
  const st = usePush.getState().state;
  // FCM/APNs handles closed-app delivery on Android FCM builds; still show a local banner
  // on iOS IPA (and non-FCM Android) while the WebView is alive in the background.
  if (st === "native-push" && (!isIosNative() || apnsRegistered)) return true;
  if (st !== "native-local" && st !== "native-push" && st !== "default") return false;
  const LN = cap()?.Plugins?.LocalNotifications;
  if (!LN) return false;
  try {
    const { totalUnread } = await import("./badge");
    const badge = typeof badgeCount === "number" ? badgeCount : totalUnread();
    // Stable id per conversation so new messages replace the previous banner for that chat
    let id = 0;
    for (let i = 0; i < conversationId.length; i++) id = (id * 31 + conversationId.charCodeAt(i)) >>> 0;
    id = (id % 1_000_000_000) + 1;
    await LN.cancel?.({ notifications: [{ id }] }).catch(() => {});
    await LN.schedule({
      notifications: [
        {
          id,
          title,
          body: body.slice(0, 180),
          channelId: "messages",
          sound: "default",
          badge,
          threadIdentifier: conversationId,
          summaryArgument: title,
          group: "nexus-messages",
          extra: { conversation_id: conversationId },
        },
      ],
    });
    return true;
  } catch {
    return false;
  }
}

/** keep server-side mutes in sync so muted chats don't buzz your phone */
export async function syncMute(convId: string, muted: boolean) {
  await supabase.rpc("set_conversation_muted", { p_conv: convId, p_muted: muted });
}

/* ── Settings → Notifications diagnostics + test (1.63.0) ───────────── */

export type PushDiagnostics = {
  /** This device can show system notifications at all. */
  supported: boolean;
  /** OS/browser permission: granted | denied | default (not asked yet) | n/a. */
  permission: string;
  /** A live subscription/token for this device was verified just now. */
  subscribed: boolean;
  /** The PushState the Settings card is showing. */
  state: PushState;
  /** One-line human summary of the weakest link, if any. */
  detail: string;
};

export async function getPushDiagnostics(): Promise<PushDiagnostics> {
  const state = await detectPush();
  usePush.setState({ state });
  if (isNativeApp()) {
    const plugins = cap()?.Plugins;
    const api = plugins?.PushNotifications && nativePushCapable() ? plugins.PushNotifications : plugins?.LocalNotifications;
    if (!api) return { supported: false, permission: "n/a", subscribed: false, state, detail: "This app build has no notification plugin." };
    const p = await api.checkPermissions().catch(() => null);
    const permission = String(p?.receive ?? p?.display ?? "default");
    const subscribed = state === "native-push" || state === "native-local";
    return {
      supported: true,
      permission,
      subscribed,
      state,
      detail:
        state === "native-push"
          ? "Closed-app push is registered with the server."
          : state === "native-local"
            ? "Banners show while Nexus is open or backgrounded; fully-closed delivery needs the push build."
            : permission === "denied"
              ? "Blocked in phone settings — allow notifications for Nexus."
              : "Tap “Turn on notifications” to register this phone.",
    };
  }
  if (isIOS() && !standalone()) {
    return { supported: false, permission: "n/a", subscribed: false, state, detail: "On iPhone, web push only works from the Home Screen app (Share → Add to Home Screen)." };
  }
  const supported = webPushSupported();
  const permission = supported ? Notification.permission : "n/a";
  const subscribed = (await refreshWebPushSubLive()) === true;
  return {
    supported,
    permission,
    subscribed,
    state,
    detail: !supported
      ? "This browser can't do web push."
      : permission === "denied"
        ? "Blocked — allow notifications for Nexus in browser / phone settings."
        : permission !== "granted"
          ? "Permission hasn't been granted yet — tap “Turn on notifications”."
          : subscribed
            ? "This device has a live push subscription."
            : "Permission is granted but the subscription is missing — Nexus re-creates it automatically; the test button forces it now.",
  };
}

/**
 * Exercise this device's notification display path end-to-end (the local
 * half — a closed-app push can only be proven by a real message). Returns
 * a human sentence describing what happened.
 */
export async function sendTestNotification(): Promise<string> {
  const title = "Nexus test notification";
  const body = "If you can see this banner, notifications display on this device. 🎉";
  if (isNativeApp()) {
    const LN = cap()?.Plugins?.LocalNotifications;
    if (!LN) return "This app build has no notification plugin, so no banner could be scheduled.";
    const p = await LN.checkPermissions().catch(() => ({ display: "denied" }));
    if (p.display !== "granted") return "Notification permission isn't granted on this phone yet — turn notifications on first.";
    await LN.schedule({ notifications: [{ id: 987_654, title, body, channelId: "messages", sound: "default" }] });
    return "Test banner scheduled — lock the phone or switch apps for a second if it doesn't pop over this screen.";
  }
  if (!webPushSupported()) return "This browser doesn't support notifications.";
  if (Notification.permission !== "granted") return "Notification permission isn't granted yet — turn notifications on first.";
  await ensureWebPush(); // heal a dead subscription while we're here
  const reg = await navigator.serviceWorker.getRegistration("/");
  if (reg) {
    await reg.showNotification(title, { body, icon: "/icon-1024.png", badge: "/icon-1024.png", tag: "nexus-test" });
    return "Test banner shown by the Nexus service worker. Server push uses this same display path.";
  }
  new Notification(title, { body, icon: "/icon-1024.png" });
  return "Test banner shown.";
}
