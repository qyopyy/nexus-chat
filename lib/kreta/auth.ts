// Signing in to e-KRÉTA without Nexus ever seeing a password.
// The student logs in on KRÉTA's own page (the same OpenID login the official student app uses) and pastes the address they land on.
// Nexus swaps the one-time code in that address for tokens. This file holds the pure parts: PKCE, the login address, reading the pasted address.
export type KretaConfig = { authorizeUrl: string; clientId: string; redirectUri: string; scope: string };

export const DEFAULT_CONFIG: KretaConfig = {
  authorizeUrl: "https://idp.e-kreta.hu/connect/authorize",
  clientId: "kreta-ellenorzo-student-mobile-ios",
  redirectUri: "https://mobil.e-kreta.hu/ellenorzo-student/prod/oauthredirect",
  scope: "openid email offline_access kreta-ellenorzo-webapi.public kreta-eugyintezes-webapi.public kreta-fileservice-webapi.public kreta-mobile-global-webapi.public kreta-dkt-webapi.public kreta-ier-webapi.public",
};
export const STATE = "kreten_student_mobile";

const b64url = (bytes: Uint8Array): string => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
export type Pkce = { verifier: string; challenge: string };
export async function makePkce(c: Crypto = globalThis.crypto): Promise<Pkce> {
  const raw = new Uint8Array(48);
  c.getRandomValues(raw);
  const verifier = b64url(raw);
  const digest = await c.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return { verifier, challenge: b64url(new Uint8Array(digest)) };
}

export function loginUrl(cfg: KretaConfig, challenge: string, state = STATE): string {
  const u = new URL(cfg.authorizeUrl);
  u.searchParams.set("prompt", "login");
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", cfg.clientId);
  u.searchParams.set("redirect_uri", cfg.redirectUri);
  u.searchParams.set("scope", cfg.scope);
  u.searchParams.set("state", state);
  u.searchParams.set("code_challenge", challenge);
  u.searchParams.set("code_challenge_method", "S256");
  return u.toString();
}

/** Accepts the whole address KRÉTA ended on, just "code=…&…", or the bare code. Returns the one-time code. */
export function codeFromPasted(input: string): string | null {
  const s = input.trim();
  if (!s || s.length > 4000) return null;
  const m = /[?&#]code=([^&#\s]+)/.exec(s) ?? /^code=([^&#\s]+)/.exec(s);
  const code = m ? decodeURIComponent(m[1]) : /^[A-Za-z0-9._~-]{16,200}$/.test(s) ? s : "";
  return /^[A-Za-z0-9._~-]{8,300}$/.test(code) ? code : null;
}

/** Reads the claims of a JWT without checking it (we only use them to find the school's address; KRÉTA checks the token itself). */
export function jwtClaims(token: string): Record<string, unknown> {
  try {
    const p = token.split(".")[1];
    if (!p) return {};
    const json = atob(p.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(p.length / 4) * 4, "="));
    const bytes = Uint8Array.from(json, (c) => c.charCodeAt(0));
    const v = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
    return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
/** School code such as "klik035345001": letters and digits only, so it can never point anywhere but {code}.e-kreta.hu. */
export const cleanInstitute = (v: unknown): string | null => (typeof v === "string" && /^[a-z0-9]{3,24}$/i.test(v.trim()) ? v.trim().toLowerCase() : null);
export function instituteFromToken(token: string): string | null {
  const c = jwtClaims(token);
  return cleanInstitute(c["kreta:institute_code"]) ?? cleanInstitute(c["institute_code"]);
}
export function expiresAt(token: string, fallbackSecs: number, now = Date.now()): number {
  const exp = jwtClaims(token).exp;
  return typeof exp === "number" ? exp * 1000 : now + fallbackSecs * 1000;
}
