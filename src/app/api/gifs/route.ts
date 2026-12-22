import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { cacheGet, cacheSet } from "@/lib/serverCache";
import { STARTER_GIFS, type GifItem } from "@/lib/gifs";
import { GIF_PAGE_SIZE, GifQuotaWindow, gifCacheKey, gifCacheTtlMs, gifCdnCacheControl, normalizeGifQuery } from "@/lib/gifQuota";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GIF search (1.46.0, quota-optimized 1.48.0). Providers are OPTIONAL and
 * configured purely by server env — no key is ever hardcoded or exposed:
 *   GIPHY_API_KEY               → Giphy search/trending (rating=g, SFW)
 *   GOOGLE_API_KEY + GOOGLE_CSE_ID → Google Programmable Search image
 *                                    search (fileType=gif, safe=active)
 * With neither configured the route returns { provider: "none" } plus
 * the built-in starter pack, and the picker keeps working offline-style.
 *
 * Quota economy (the GIPHY plan allows 100 calls/hour TOTAL, shared by
 * every user): trending is cached 60 min, each search page 30 min, both
 * in the shared server cache AND at the CDN edge (s-maxage + SWR), so
 * repeat views cost zero provider calls. A rolling-hour quota guard
 * (gifQuota.ts) serves cache/starter only past 80% of the budget, and a
 * provider 429 parks calls for the rest of the window. Worst case is
 * therefore ≤100 provider calls/hour; a warm cache costs ~1/hour.
 */

const CACHE = "gifs";
const TIMEOUT_MS = 8000;

/** One quota window per server instance; calls are precious, share them. */
const quota = new GifQuotaWindow();

type Body = {
  provider: "giphy" | "google" | "none";
  results: GifItem[];
  /** True when the quota guard is serving cache/starter to save calls. */
  savingQuota?: boolean;
};

async function fetchJson(url: string): Promise<{ status: number; json: unknown }> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { accept: "application/json" } });
    if (!r.ok) return { status: r.status, json: null };
    return { status: r.status, json: await r.json() };
  } catch {
    return { status: 0, json: null };
  } finally {
    clearTimeout(t);
  }
}

async function giphy(q: string, offset: number, key: string): Promise<{ items: GifItem[] | null; status: number }> {
  // Grid-economy renditions: fixed_width (≤200px) as the shipped URL and
  // the small still as preview — the heavy original is never sent out.
  const base = q
    ? `https://api.giphy.com/v1/gifs/search?api_key=<redacted>&q=${encodeURIComponent(q)}&limit=${GIF_PAGE_SIZE}&offset=${offset}&rating=g&lang=en`
    : `https://api.giphy.com/v1/gifs/trending?api_key=<redacted>&limit=${GIF_PAGE_SIZE}&offset=${offset}&rating=g`;
  const { status, json } = await fetchJson(base);
  const j = json as { data?: Record<string, unknown>[] } | null;
  if (!j?.data) return { items: null, status };
  const out: GifItem[] = [];
  for (const d of j.data) {
    const images = (d.images ?? {}) as Record<string, { url?: string; width?: string; height?: string }>;
    const full = images.fixed_width?.url ?? images.fixed_height_small?.url ?? images.original?.url;
    if (!full?.startsWith("https://")) continue;
    out.push({
      id: `giphy-${String(d.id ?? full)}`,
      url: full,
      preview: images.fixed_width_small_still?.url ?? images.fixed_width_still?.url ?? full,
      title: String(d.title ?? "GIF").slice(0, 120),
      source: "giphy",
      width: Number(images.fixed_width?.width) || undefined,
      height: Number(images.fixed_width?.height) || undefined,
    });
  }
  return { items: out, status };
}

async function google(q: string, key: string, cx: string): Promise<GifItem[] | null> {
  if (!q) return []; // CSE has no "trending"; the picker uses the starter pack
  const url =
    `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(key)}&cx=${encodeURIComponent(cx)}` +
    `&q=${encodeURIComponent(q)}&searchType=image&fileType=gif&safe=active&num=20`;
  const { json } = await fetchJson(url);
  const j = json as { items?: Record<string, unknown>[] } | null;
  if (!j) return null;
  const out: GifItem[] = [];
  for (const it of j.items ?? []) {
    const link = String(it.link ?? "");
    if (!link.startsWith("https://")) continue;
    const image = (it.image ?? {}) as { thumbnailLink?: string; width?: number; height?: number };
    out.push({
      id: `google-${link}`,
      url: link,
      preview: image.thumbnailLink ?? link,
      title: String(it.title ?? "GIF").slice(0, 120),
      source: "google",
      width: image.width || undefined,
      height: image.height || undefined,
    });
  }
  return out;
}

export async function GET(req: NextRequest) {
  const limited = rateLimit(req, "gifs", 60, 60_000);
  if (limited) return limited;
  const q = normalizeGifQuery(req.nextUrl.searchParams.get("q"));
  const offsetRaw = Number(req.nextUrl.searchParams.get("offset") ?? 0);
  const offset = Number.isFinite(offsetRaw) && offsetRaw > 0 ? Math.min(500, Math.floor(offsetRaw)) : 0;
  const headers = { "Cache-Control": gifCdnCacheControl(q) };
  const starter: Body = { provider: "none", results: q || offset ? [] : STARTER_GIFS };

  const giphyKey = process.env.GIPHY_API_KEY?.trim();
  const googleKey = process.env.GOOGLE_API_KEY?.trim();
  const googleCx = process.env.GOOGLE_CSE_ID?.trim();

  if (!giphyKey && !(googleKey && googleCx)) {
    return NextResponse.json(starter, { headers });
  }

  // Shared server cache first — a hit costs no provider call at all.
  const key = gifCacheKey(q, offset);
  const hit = cacheGet<Body>(CACHE, key, gifCacheTtlMs(q));
  if (hit) {
    return NextResponse.json(quota.savingQuota(Date.now()) ? { ...hit, savingQuota: true } : hit, { headers });
  }

  // Quota guard: past the soft cap (or parked after a 429) → cache/starter
  // only. The picker never errors; it just shows what we already have.
  const now = Date.now();
  if (quota.decide(now).action === "cache-only") {
    return NextResponse.json({ ...starter, savingQuota: true } satisfies Body, { headers });
  }

  let body: Body | null = null;
  if (giphyKey) {
    quota.record(now);
    const { items, status } = await giphy(q, offset, giphyKey);
    if (status === 429) quota.backOff(Date.now());
    if (items) body = { provider: "giphy", results: items };
  }
  if (!body && googleKey && googleCx) {
    const results = await google(q, googleKey, googleCx);
    if (results) body = { provider: "google", results };
  }
  if (!body) body = { ...starter, savingQuota: quota.savingQuota(Date.now()) };
  else cacheSet(CACHE, key, body);
  return NextResponse.json(body, { headers });
}
