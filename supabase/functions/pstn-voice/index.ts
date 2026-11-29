// Twilio calls this when the app dials (TwiML App → Voice URL). Deploy with --no-verify-jwt: Twilio has no Supabase login.
// It trusts nothing it can't verify: Twilio's signature, then our one-time ticket, then the unused call row.
// Secrets: TWILIO_AUTH_TOKEN (signature), TWILIO_API_KEY_SECRET (ticket), TWILIO_CALLER_ID (a Twilio or verified number, E.164), PSTN_VOICE_URL
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2.119.0";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const AUTH = Deno.env.get("TWILIO_AUTH_TOKEN") ?? "";
const SECRET = Deno.env.get("TWILIO_API_KEY_SECRET") ?? "";
const CALLER = Deno.env.get("TWILIO_CALLER_ID") ?? "";
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });

const enc = new TextEncoder();
const xml = (body: string, status = 200) => new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`, { status, headers: { "Content-Type": "text/xml", "Cache-Control": "no-store" } });
const reject = (why: string) => xml(`<Say>${why}</Say><Hangup/>`);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);

function b64(bytes: ArrayBuffer) {
  let s = "";
  for (const c of new Uint8Array(bytes)) s += String.fromCharCode(c);
  return btoa(s);
}
const b64urlOf = (bytes: ArrayBuffer) => b64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
/** Twilio signature: base64(HMAC-SHA1(authToken, fullUrl + sorted POST params as key+value)). */
async function twilioSignatureOk(req: Request, params: URLSearchParams) {
  const sig = req.headers.get("x-twilio-signature") ?? "";
  if (!AUTH || !sig || !BASE) return false;
  const keys = [...new Set([...params.keys()])].sort();
  let data = publicUrl(req);
  for (const k of keys) for (const v of params.getAll(k)) data += k + v;
  const k = await crypto.subtle.importKey("raw", enc.encode(AUTH), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  return safeEqual(b64(await crypto.subtle.sign("HMAC", k, enc.encode(data))), sig);
}
// The exact public URL entered in the TwiML App (secret PSTN_VOICE_URL, e.g. https://<project>.supabase.co/functions/v1/pstn-voice).
// Twilio signs that URL plus the query string, so we rebuild it from the secret, never from the request.
const BASE = (Deno.env.get("PSTN_VOICE_URL") ?? "").replace(/\?.*$/, "");
function publicUrl(req: Request) {
  return BASE + new globalThis.URL(req.url).search;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const params = new URLSearchParams(await req.text());
  if (!(await twilioSignatureOk(req, params))) return new Response("Forbidden", { status: 403 });

  const url = new globalThis.URL(req.url);

  // status callback: record how long the call lasted (counts toward the daily limit)
  if (url.searchParams.get("status")) {
    const id = url.searchParams.get("id") ?? "";
    if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("ok");
    const st = params.get("CallStatus") ?? "";
    const map: Record<string, string> = { completed: "completed", busy: "busy", "no-answer": "no-answer", failed: "failed", canceled: "canceled" };
    if (map[st]) await admin.from("pstn_calls").update({ status: map[st], duration_s: Math.max(0, parseInt(params.get("CallDuration") ?? "0", 10) || 0) }).eq("id", id);
    return new Response("ok");
  }

  // the dial request from the app
  const to = params.get("To") ?? "";
  const ticket = params.get("ticket") ?? "";
  const [t, mac] = ticket.split(".");
  if (!t || !mac || !SECRET || !CALLER) return reject("This call is not set up.");
  const k = await crypto.subtle.importKey("raw", enc.encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expect = b64urlOf(await crypto.subtle.sign("HMAC", k, enc.encode("ticket." + t)));
  if (!safeEqual(expect, mac)) return reject("Not allowed.");
  let c: { i: string; u: string; to: string; e: number };
  try {
    c = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (ch) => ch.charCodeAt(0))));
  } catch {
    return reject("Not allowed.");
  }
  if (c.e < Math.floor(Date.now() / 1000) || c.to !== to || !/^\+[1-9][0-9]{7,14}$/.test(to)) return reject("Not allowed.");
  if (params.get("From") !== `client:${c.u}`) return reject("Not allowed.");

  // single use: only a row still in 'created' state can start
  const { data: row } = await admin.from("pstn_calls").update({ status: "connecting", call_sid: params.get("CallSid") }).eq("id", c.i).eq("user_id", c.u).eq("to_number", to).eq("status", "created").select("id").maybeSingle();
  if (!row) return reject("That call was already used.");
  const { data: s } = await admin.from("pstn_settings").select("max_call_minutes").eq("id", true).maybeSingle();
  const limit = Math.max(1, (s?.max_call_minutes ?? 60)) * 60;
  const cb = `${BASE}?status=1&id=${c.i}`;
  return xml(`<Dial callerId="${esc(CALLER)}" timeLimit="${limit}" answerOnBridge="true"><Number statusCallback="${esc(cb)}" statusCallbackEvent="completed">${esc(to)}</Number></Dial>`);
});
