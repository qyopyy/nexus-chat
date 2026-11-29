// Nexus Call → real phone numbers. Signed-in Nexus users only; pstn_begin() decides who may call and how much.
// Returns a short-lived Twilio access token (outgoing only) plus a one-time ticket the voice webhook checks.
// Secrets (supabase secrets set …): TWILIO_ACCOUNT_SID, TWILIO_API_KEY_SID, TWILIO_API_KEY_SECRET, TWILIO_TWIML_APP_SID
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2.119.0";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SID = Deno.env.get("TWILIO_ACCOUNT_SID") ?? "";
const KEY = Deno.env.get("TWILIO_API_KEY_SID") ?? "";
const SECRET = Deno.env.get("TWILIO_API_KEY_SECRET") ?? "";
const APP = Deno.env.get("TWILIO_TWIML_APP_SID") ?? "";
const configured = !!(SID && KEY && SECRET && APP);

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "authorization,apikey,content-type,x-client-info", "Cache-Control": "no-store" };
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { ...cors, "Content-Type": "application/json" } });
const enc = new TextEncoder();
const b64url = (b: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof b === "string" ? enc.encode(b) : b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = "";
  for (const c of bytes) s += String.fromCharCode(c);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
async function hmac(secret: string, data: string) {
  const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", k, enc.encode(data)));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const jwt = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!jwt) return json({ error: "Sign in first" }, 401);
  const sb = createClient(URL_, ANON, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${jwt}` } } });
  const { data: u, error: ue } = await sb.auth.getUser(jwt);
  if (ue || !u.user) return json({ error: "Sign in first" }, 401);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid request" }, 400);
  }

  if (body.action === "status") {
    const { data, error } = await sb.rpc("pstn_status");
    if (error) return json({ error: "Could not check" }, 500);
    return json({ ...(data as object), configured });
  }

  if (body.action === "begin") {
    if (!configured) return json({ allowed: false, reason: "Real-number calling isn't set up yet (Twilio keys missing)", configured: false });
    const to = String(body.to ?? "");
    const { data, error } = await sb.rpc("pstn_begin", { p_to: to });
    if (error) return json({ error: "Could not start" }, 500);
    const d = data as { allowed: boolean; id?: string; max_seconds?: number; reason?: string };
    if (!d.allowed) return json(d);

    const now = Math.floor(Date.now() / 1000);
    // Twilio access token: outgoing to our TwiML app only, no incoming, valid 10 minutes
    const header = b64url(JSON.stringify({ typ: "JWT", alg: "HS256", cty: "twilio-fpa;v=1" }));
    const payload = b64url(
      JSON.stringify({
        jti: `${KEY}-${now}`,
        iss: KEY,
        sub: SID,
        iat: now,
        exp: now + 600,
        grants: { identity: u.user.id, voice: { outgoing: { application_sid: APP }, incoming: { allow: false } } },
      }),
    );
    const token = `${header}.${payload}.${await hmac(SECRET, `${header}.${payload}`)}`;
    // one-time ticket the voice webhook verifies (call row id + number + expiry)
    const t = b64url(JSON.stringify({ i: d.id, u: u.user.id, to, e: now + 120 }));
    const ticket = `${t}.${await hmac(SECRET, "ticket." + t)}`;
    return json({ allowed: true, token, ticket, id: d.id, max_seconds: d.max_seconds });
  }

  return json({ error: "Unknown action" }, 400);
});
