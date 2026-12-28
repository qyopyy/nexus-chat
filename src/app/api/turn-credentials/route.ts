import { rateLimit } from "@/lib/apiGuard";
import { TURN_TTL_SECONDS, turnExpiry, turnUsername } from "@/lib/turnCreds";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/turn-credentials → ephemeral TURN credentials (nightly 2026-12-28).
 *
 * The durable fix for the long-lived TURN credential that ships to
 * every client under NEXT_PUBLIC_TURN_CREDENTIAL: coturn's
 * use_auth_secret scheme. When the server-only TURN_SECRET is set (and
 * coturn is configured with the same secret), this route mints a
 * credential that lives for TURN_TTL_SECONDS — username is the expiry
 * timestamp, credential is base64(HMAC-SHA1(secret, username)). The
 * secret itself never leaves the server.
 *
 * Until TURN_SECRET exists, the route answers { configured: false }
 * and clients keep using the static configuration — no behaviour
 * change, and nothing here invents or stores a secret.
 *
 * TURN_URLS (server-side, comma-separated) can override which relay
 * URLs the minted credential is for; otherwise the public
 * NEXT_PUBLIC_TURN_URL is reused (URLs are not secret).
 */

function relayUrls(): string[] {
  const raw = process.env.TURN_URLS || process.env.NEXT_PUBLIC_TURN_URL || "";
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

async function hmacSha1Base64(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  let bin = "";
  for (const b of new Uint8Array(sig)) bin += String.fromCharCode(b);
  return btoa(bin);
}

export async function GET(req: Request) {
  const limited = rateLimit(req, "turn-credentials", 30, 60_000);
  if (limited) return limited;
  const secret = process.env.TURN_SECRET;
  const urls = relayUrls();
  if (!secret || !urls.length) {
    return Response.json({ configured: false }, { headers: { "Cache-Control": "no-store" } });
  }
  const username = turnUsername(turnExpiry(Date.now()));
  const credential = await hmacSha1Base64(secret, username);
  return Response.json(
    { configured: true, urls, username, credential, ttlSeconds: TURN_TTL_SECONDS },
    { headers: { "Cache-Control": "no-store" } },
  );
}
