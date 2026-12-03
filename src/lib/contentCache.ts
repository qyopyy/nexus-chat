/** Public pages and the Supabase reads behind them are reused for two hours, then fetched again. */
export const CONTENT_CACHE_SEC = 2 * 60 * 60;
export const CONTENT_CACHE_MS = CONTENT_CACHE_SEC * 1000;

/** Browser and the Vercel CDN both keep the public page for two hours. */
export const contentCacheControl = `public, max-age=${CONTENT_CACHE_SEC}, s-maxage=${CONTENT_CACHE_SEC}, stale-while-revalidate=${CONTENT_CACHE_SEC}`;

/** A Supabase REST read that Vercel may reuse for two hours. Private routes must not use this. */
export function supabasePublic(headers: HeadersInit, body?: string): RequestInit {
  return {
    method: body === undefined ? "GET" : "POST",
    headers,
    body,
    next: { revalidate: CONTENT_CACHE_SEC },
  };
}
