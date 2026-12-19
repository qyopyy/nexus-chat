import { NextResponse, type NextRequest } from "next/server";

// Custom domains: a verified domain (e.g. martin.com) opens that member's public profile, or a pre-save campaign page.
// Requests on nexusproject.cc / *.vercel.app / localhost pass straight through untouched.
const MAIN = /(^|\.)nexusproject\.cc$|\.vercel\.app$|^localhost$|^127\.0\.0\.1$|^\[::1\]$/;
const SITE_HOST = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://nexusproject.cc").hostname.replace(/^www\./, "");
  } catch {
    return "nexusproject.cc";
  }
})();
const cache = new Map<string, { value: string | null; at: number }>();
const TTL = 60_000;
let shieldCache = { at: 0, on: false };
const apiHits = new Map<string, { n: number; t: number }>();

function clientIp(req: NextRequest) {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || req.headers.get("x-real-ip") || "unknown";
}

/** Always-on burst cap so one address cannot hammer /api between shield checks. */
function apiTooFast(ip: string) {
  const now = Date.now();
  let row = apiHits.get(ip);
  if (!row || now - row.t > 10_000) row = { n: 0, t: now };
  row.n += 1;
  apiHits.set(ip, row);
  if (apiHits.size > 4000) apiHits.clear();
  return row.n > 80;
}

/** Admins can pause /api while the traffic shield is on. Fail open if the check itself cannot run. */
async function shieldOn(): Promise<boolean> {
  const now = Date.now();
  if (now - shieldCache.at < 15_000) return shieldCache.on;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!base || !anon) return false;
  try {
    const r = await fetch(`${base.replace(/\/$/, "")}/rest/v1/rpc/shield_active`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: anon, Authorization: `Bearer ${anon}` },
      body: "{}",
      cache: "no-store",
    });
    const on = r.ok && (await r.json()) === true;
    shieldCache = { at: now, on };
    return on;
  } catch {
    return shieldCache.on;
  }
}

/** Ask the database which row a custom host belongs to (one RPC per kind, cached for a minute). */
async function lookup(kind: "profile" | "presave", host: string): Promise<string | null> {
  const key = `${kind}:${host}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.value;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let value: string | null = null;
  if (base && anon) {
    try {
      const r = await fetch(`${base.replace(/\/$/, "")}/rest/v1/rpc/${kind === "profile" ? "profile_by_domain" : "presave_slug_by_domain"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: anon, Authorization: `Bearer ${anon}` },
        body: JSON.stringify({ p_domain: host }),
        cache: "no-store",
      });
      if (r.ok) value = ((await r.json()) as string | null) || null;
    } catch {
      return hit?.value ?? null;
    }
  }
  if (cache.size > 500) cache.clear();
  cache.set(key, { value, at: Date.now() });
  return value;
}

// The Nexus Browser App Store app is a web browser only — keep its WebView on /browser/app (+ legal pages).
const BROWSER_APP_UA = /NexusBrowser/;
const BROWSER_APP_ALLOWED = /^\/(browser\/app|privacy|terms|contact)(\/|$)/;

export async function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;
  if (path.startsWith("/api/") && apiTooFast(clientIp(req))) {
    return NextResponse.json(
      { error: "rate_limited", message: "Too many requests. Try again shortly." },
      { status: 429, headers: { "Retry-After": "10", "Cache-Control": "no-store" } },
    );
  }
  const shielded = path.startsWith("/api/") || /^\/(bio|b|p|u)(\/|$)/.test(path);
  if (shielded && (await shieldOn())) {
    const headers = { "Retry-After": "60", "Cache-Control": "no-store" };
    if (path.startsWith("/api/")) {
      return NextResponse.json({ error: "shield", message: "Nexus is in protection mode. Try again shortly." }, { status: 503, headers });
    }
    return new NextResponse("Nexus is in protection mode. Try again shortly.", {
      status: 503,
      headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  if (path.startsWith("/api/")) return NextResponse.next();
  if (BROWSER_APP_UA.test(req.headers.get("user-agent") ?? "") && !BROWSER_APP_ALLOWED.test(req.nextUrl.pathname)) {
    const url = req.nextUrl.clone();
    url.pathname = "/browser/app";
    url.search = "";
    return NextResponse.redirect(url, 307);
  }
  const host = (req.headers.get("host") ?? "").split(":")[0].toLowerCase().replace(/^www\./, "");
  if (!host || host === SITE_HOST || MAIN.test(host)) return NextResponse.next();
  const [username, presaveSlug] = await Promise.all([lookup("profile", host), lookup("presave", host)]);
  // not a profile or pre-save domain (e.g. another domain of this site): serve the site as usual
  if (!username && !presaveSlug) return NextResponse.next();
  const main = new URL(req.nextUrl.pathname + req.nextUrl.search, `https://${SITE_HOST}`);
  const atRoot = req.nextUrl.pathname === "/" || req.nextUrl.pathname === "";
  if (username) {
    if (atRoot) {
      const url = req.nextUrl.clone();
      url.pathname = `/u/${username}`;
      return NextResponse.rewrite(url);
    }
    // everything else lives on the main site
    return NextResponse.redirect(main, 307);
  }
  // A creator's own domain for a pre-save campaign: the page opens at "/". Spotify sends fans back
  // to /presave/index.html?slug=… (a file, so it never reaches this function).
  if (atRoot) {
    const url = req.nextUrl.clone();
    url.pathname = "/presave/index.html";
    url.search = "";
    return NextResponse.rewrite(url);
  }
  return NextResponse.redirect(new URL(`/p/${presaveSlug}`, `https://${SITE_HOST}`), 307);
}

export const config = {
  // pages and /api — skip Next internals and files with an extension (images, icons, …)
  matcher: ["/((?!_next/static|_next/image|_next/webpack-hmr|favicon.ico|robots.txt|sitemap.xml|\\.well-known/|.*\\.[A-Za-z0-9]+$).*)"],
};
