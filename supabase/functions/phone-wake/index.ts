// Phone Link wake-up: when a computer sends a command to a phone whose Nexus app is asleep,
// notify the account's devices so the owner can tap it and the phone runs the waiting command.
// Called by a DB trigger (pg_net) with x-push-secret. Web Push, FCM and APNs (when configured).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2.119.0";
import webpush from "npm:web-push@3.6.7";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });

let cfgCache: { at: number; cfg: any } | null = null;
async function config() {
  if (cfgCache && Date.now() - cfgCache.at < 60_000) return cfgCache.cfg;
  const { data } = await admin.from("push_config").select("*").eq("id", 1).maybeSingle();
  cfgCache = { at: Date.now(), cfg: data };
  return data;
}

// ---------------------------------------------------------------- FCM (HTTP v1) with a service account
let fcmToken: { value: string; exp: number } | null = null;
const b64url = (b: ArrayBuffer | Uint8Array | string) =>
  btoa(typeof b === "string" ? b : String.fromCharCode(...new Uint8Array(b as ArrayBuffer)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

async function fcmAccessToken(sa: any) {
  if (fcmToken && fcmToken.exp > Date.now() + 60_000) return fcmToken.value;
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(
    JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }),
  );
  const pem = String(sa.private_key).replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${header}.${claim}`));
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${header}.${claim}.${b64url(sig)}` }),
  });
  const j = await res.json();
  if (!res.ok) throw new Error(`FCM auth: ${j.error_description ?? j.error}`);
  fcmToken = { value: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  return fcmToken.value;
}

// ---------------------------------------------------------------- APNs (token auth, ES256 JWT, HTTP/2)
let apnsJwt: { value: string; at: number; kid: string } | null = null;
async function apnsToken(cfg: any) {
  if (apnsJwt && apnsJwt.kid === cfg.apns_key_id && Date.now() - apnsJwt.at < 45 * 60_000) return apnsJwt.value;
  const pem = String(cfg.apns_key_p8).replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const header = b64url(JSON.stringify({ alg: "ES256", kid: cfg.apns_key_id }));
  const claim = b64url(JSON.stringify({ iss: cfg.apns_team_id, iat: Math.floor(Date.now() / 1000) }));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(`${header}.${claim}`));
  apnsJwt = { value: `${header}.${claim}.${b64url(sig)}`, at: Date.now(), kid: cfg.apns_key_id };
  return apnsJwt.value;
}
async function sendApns(cfg: any, s: any, msg: { title: string; body: string; thread: string; data: Record<string, unknown>; isCall: boolean }) {
  const host = cfg.apns_sandbox ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com";
  const res = await fetch(`${host}/3/device/${encodeURIComponent(s.endpoint)}`, {
    method: "POST",
    headers: {
      authorization: `bearer ${await apnsToken(cfg)}`,
      "apns-topic": s.app || cfg.apns_default_topic || "hu.qyopy.nexus.B44X8B76QR",
      "apns-push-type": "alert",
      "apns-priority": "10",
      "apns-expiration": String(Math.floor(Date.now() / 1000) + (msg.isCall ? 60 : 86400)),
      "apns-collapse-id": msg.thread.slice(0, 64),
      "content-type": "application/json",
    },
    body: JSON.stringify({
      aps: { alert: { title: msg.title, body: msg.body }, sound: "default", "thread-id": msg.thread, "mutable-content": 1, ...(msg.isCall ? { "interruption-level": "time-sensitive" } : {}) },
      ...msg.data,
    }),
  });
  if (res.ok) return "ok" as const;
  const j = await res.json().catch(() => ({}));
  if (res.status === 410 || (res.status === 400 && /BadDeviceToken|DeviceTokenNotForTopic/.test(String(j.reason)))) return "dead" as const;
  console.warn("apns", res.status, j.reason);
  return "fail" as const;
}


const WORDS: Record<string, string> = {
  ring: "ring this phone",
  vibrate: "vibrate this phone",
  torch: "turn on this phone's flashlight",
  find_stop: "stop the ringing",
  ping: "reach this phone",
};

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const cfg = await config();
  if (!cfg?.secret || req.headers.get("x-push-secret") !== cfg.secret) return json({ error: "Forbidden" }, 403);
  const { command_id } = await req.json().catch(() => ({}));
  if (!command_id) return json({ error: "command_id required" }, 400);

  const { data: cmd } = await admin.from("nexus_handset_commands").select("id, user_id, device_id, kind, status").eq("id", command_id).maybeSingle();
  if (!cmd || cmd.status !== "pending") return json({ skipped: "not pending" });
  const { data: phone } = await admin.from("nexus_handsets").select("label").eq("user_id", cmd.user_id).eq("device_id", cmd.device_id).maybeSingle();
  const label = String(phone?.label ?? "your phone").slice(0, 40);

  const title = "📱 Nexus Phone Link";
  const what = WORDS[cmd.kind] ?? "send a command to this phone";
  const body = `Your computer wants to ${what} (${label}). Tap to let Nexus run it.`;
  const url = "/phone";
  const tag = `phonelink-${cmd.device_id}`.slice(0, 64);
  const payload = { title, body, tag, url, icon: "/icon-512.png" };

  const { data: subs } = await admin.from("push_subscriptions").select("*").eq("user_id", cmd.user_id);
  let sent = 0;
  const dead: string[] = [];
  if (cfg.vapid_public && cfg.vapid_private) webpush.setVapidDetails("mailto:qyopy@wrld.su", cfg.vapid_public, cfg.vapid_private);
  let sa: any = null;
  try {
    sa = cfg.fcm_service_account ? JSON.parse(cfg.fcm_service_account) : Deno.env.get("FCM_SERVICE_ACCOUNT") ? JSON.parse(Deno.env.get("FCM_SERVICE_ACCOUNT")!) : null;
  } catch {
    sa = null;
  }

  await Promise.all(
    (subs ?? []).map(async (s: any) => {
      try {
        if (s.kind === "web") {
          if (!cfg.vapid_private) return;
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 600, urgency: "high", topic: tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) });
          sent++;
        } else if (s.kind === "apns") {
          if (!cfg.apns_key_p8 || !cfg.apns_key_id || !cfg.apns_team_id) return;
          const r = await sendApns(cfg, s, { title, body, thread: tag, isCall: false, data: { url } });
          if (r === "ok") sent++;
          else if (r === "dead") dead.push(s.id);
        } else if (s.kind === "fcm" && sa) {
          const token = await fcmAccessToken(sa);
          const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              message: {
                token: s.endpoint,
                notification: { title, body },
                data: { url, call: "0" },
                android: { priority: "high", ttl: "600s", notification: { tag, channel_id: "messages", sound: "default" } },
                apns: { payload: { aps: { sound: "default", "thread-id": tag } } },
              },
            }),
          });
          if (res.ok) sent++;
          else {
            const j = await res.json().catch(() => ({}));
            if (res.status === 404 || /UNREGISTERED|INVALID_ARGUMENT/.test(JSON.stringify(j))) dead.push(s.id);
          }
        }
      } catch (e: any) {
        if (e?.statusCode === 404 || e?.statusCode === 410) dead.push(s.id);
      }
    }),
  );
  if (dead.length) await admin.from("push_subscriptions").delete().in("id", dead);
  return json({ sent, removed: dead.length });
});
