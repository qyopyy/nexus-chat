import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { cacheGet, cacheSet } from "@/lib/serverCache";
import { STARTER_GIFS, type GifItem } from "@/lib/gifs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GIF search (1.46.0). Providers are OPTIONAL and configured purely by
 * server env — no key is ever hardcoded or exposed to the client:
 *   GIPHY_API_KEY               → Giphy search/trending (rating=g, SFW)
 *   GOOGLE_API_KEY + GOOGLE_CSE_ID → Google Programmable Search image
 *                                    search (filetype:gif, safe=active)
 * With neither configured the route returns { provider: "none" } plus
 * the built-in starter pack, and the picker keeps working offline-style.
 */

const CACHE = "gifs";
const CACHE_TTL_MS = 10 * 60_000;
const TIMEOUT_MS = 8000;

type Body = { provider: "giphy" | "google" | "none"; results: GifItem[] };

async function fetchJson(url: string): Promise<unknown> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { accept: "application/json" } });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

async function giphy(q: string, key: string): Promise<GifItem[] | null> {
  const base = q
    ? `https://api.giphy.com/v1/gifs/search?api_key=${encodeURIComponent(key)}&q=${encodeURIComponent(q)}&limit=24&rating=g&lang=en`
    : `https://api.giphy.com/v1/gifs/trending?api_key=${encodeURIComponent(key)}&limit=24&rating=g`;
  const j = (await fetchJson(base)) as { data?: Record<string, unknown>[] } | null;
  if (!j?.data) return null;
  const out: GifItem[] = [];
  for (const d of j.data) {
    const images = (d.images ?? {}) as Record<string, { url?: string; width?: string; height?: string }>;
    const full = images.original?.url ?? images.fixed_width?.url;
    if (!full?.startsWith("https://")) continue;
    out.push({
      id: `giphy-${String(d.id ?? full)}`,
      url: full,
      preview: images.fixed_width_small_still?.url ?? images.fixed_width_still?.url ?? full,
      title: String(d.title ?? "GIF").slice(0, 120),
      source: "giphy",
      width: Number(images.original?.width) || undefined,
      height: Number(images.original?.height) || undefined,
    });
  }
  return out;
}

async function google(q: string, key: string, cx: string): Promise<GifItem[] | null> {
  if (!q) return []; // CSE has no "trending"; the picker uses the starter pack
  const url =
    `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(key)}&cx=${encodeURIComponent(cx)}` +
    `&q=${encodeURIComponent(q)}&searchType=image&fileType=gif&safe=active&num=20`;
  const j = (await fetchJson(url)) as { items?: Record<string, unknown>[] } | null;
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
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 80);

  const giphyKey = process.env.GIPHY_API_KEY?.trim();
  const googleKey = process.env.GOOGLE_API_KEY?.trim();
  const googleCx = process.env.GOOGLE_CSE_ID?.trim();

  if (!giphyKey && !(googleKey && googleCx)) {
    return NextResponse.json({ provider: "none", results: q ? [] : STARTER_GIFS } satisfies Body, {
      headers: { "Cache-Control": "public, max-age=300" },
    });
  }

  const cacheKey = `${giphyKey ? "g" : "w"}:${q.toLowerCase()}`;
  const hit = cacheGet<Body>(CACHE, cacheKey, CACHE_TTL_MS);
  if (hit) return NextResponse.json(hit, { headers: { "Cache-Control": "public, max-age=300" } });

  let body: Body | null = null;
  if (giphyKey) {
    const results = await giphy(q, giphyKey);
    if (results) body = { provider: "giphy", results };
  }
  if (!body && googleKey && googleCx) {
    const results = await google(q, googleKey, googleCx);
    if (results) body = { provider: "google", results };
  }
  if (!body) body = { provider: "none", results: q ? [] : STARTER_GIFS };
  cacheSet(CACHE, cacheKey, body);
  return NextResponse.json(body, { headers: { "Cache-Control": "public, max-age=300" } });
}
