// The e-KRÉTA web sign-in, done by the Nexus server on the student's behalf (pure helpers; the network part lives in server.ts).
// Flow: open the login page (cookies + anti-forgery token) → post username, password and school → follow the redirect to the one-time code → swap it for tokens.
import type { KretaConfig } from "./auth";

export const LOGIN_PAGE = "/Account/Login";
export const LOGIN_POST = "/account/login";
export const CALLBACK = "/connect/authorize/callback";

/** The address the login page sends the browser back to after signing in. Relative to the identity server. */
export function returnUrl(cfg: KretaConfig, challenge: string, nonce: string, state: string): string {
  const q = new URLSearchParams({
    prompt: "login",
    nonce,
    response_type: "code",
    code_challenge_method: "S256",
    scope: cfg.scope,
    code_challenge: challenge,
    redirect_uri: cfg.redirectUri,
    client_id: cfg.clientId,
    state,
    suppressed_prompt: "login",
  });
  return `${CALLBACK}?${q.toString()}`;
}

/** The hidden anti-forgery field of the login form. */
export function extractRvt(html: string): string | null {
  const tag = /<input\b[^>]*name=["']__RequestVerificationToken["'][^>]*>/i.exec(html)?.[0];
  if (!tag) return null;
  const v = /\bvalue=["']([^"']+)["']/i.exec(tag)?.[1];
  return v && v.length <= 4000 ? v : null;
}

export type Jar = Map<string, string>;
/** Remember the name=value part of each Set-Cookie line. */
export function takeCookies(jar: Jar, setCookies: string[]): void {
  for (const line of setCookies) {
    const pair = line.split(";")[0];
    const i = pair.indexOf("=");
    if (i < 1) continue;
    const name = pair.slice(0, i).trim();
    const value = pair.slice(i + 1).trim();
    if (!value || /expires=Thu, 01 Jan 1970/i.test(line) || /max-age=0/i.test(line)) jar.delete(name);
    else jar.set(name, value);
  }
}
export const cookieHeader = (jar: Jar): string => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");

export function loginForm(o: { returnUrl: string; username: string; password: string; institute: string; rvt: string }): string {
  return new URLSearchParams({
    ReturnUrl: o.returnUrl,
    IsTemporaryLogin: "False",
    UserName: o.username,
    Password: o.password,
    InstituteCode: o.institute,
    loginType: "InstituteLogin",
    __RequestVerificationToken: o.rvt,
  }).toString();
}

/** The one-time code in a redirect address, but only if the redirect really goes where we expect. */
export function codeFromLocation(location: string, cfg: KretaConfig): string | null {
  let u: URL;
  try {
    u = new URL(location, "https://idp.e-kreta.hu");
  } catch {
    return null;
  }
  const want = new URL(cfg.redirectUri);
  if (u.origin !== want.origin || u.pathname !== want.pathname) return null;
  const code = u.searchParams.get("code");
  return code && /^[A-Za-z0-9._~-]{8,300}$/.test(code) ? code : null;
}

/** Only addresses on the identity server may be followed (and never the app's own redirect address). */
export const isIdpLocation = (location: string): boolean => {
  try {
    return new URL(location, "https://idp.e-kreta.hu").origin === "https://idp.e-kreta.hu";
  } catch {
    return false;
  }
};

export const cleanUsername = (v: unknown): string | null => (typeof v === "string" && /^[^\u0000-\u001f]{2,80}$/.test(v.trim()) ? v.trim() : null);
export const cleanPassword = (v: unknown): string | null => (typeof v === "string" && v.length >= 1 && v.length <= 200 && !/[\u0000-\u001f]/.test(v) ? v : null);

export type School = { code: string; name: string };
const decode = (s: string) =>
  s
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
/** Schools from the KRÉTA school finder page (a list of links carrying the school code in data-val). */
export function parseSchools(html: string): School[] {
  const out: School[] = [];
  const seen = new Set<string>();
  for (const m of html.matchAll(/<a\b([^>]*)>([^<]{2,200})<\/a>/gi)) {
    const code = /\bdata-val=["']([^"']+)["']/i.exec(m[1])?.[1];
    if (!code || !/^[a-z0-9]{3,24}$/i.test(code) || seen.has(code.toLowerCase())) continue;
    seen.add(code.toLowerCase());
    out.push({ code: code.toLowerCase(), name: decode(m[2]).replace(/\s+/g, " ").trim().slice(0, 140) });
    if (out.length >= 15) break;
  }
  return out;
}
