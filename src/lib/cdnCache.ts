/** CDN-friendly cache headers for public, read-only responses. Private data must stay no-store. */

export const PRIVATE_NO_STORE = "private, no-store";

export function publicCacheControl(sMaxAge: number, swr = sMaxAge * 4) {
  const age = Math.max(0, Math.round(sMaxAge));
  const stale = Math.max(age, Math.round(swr));
  return `public, s-maxage=${age}, stale-while-revalidate=${stale}`;
}

export function cdnCacheHeaders(sMaxAge: number, swr = sMaxAge * 4): Record<string, string> {
  const value = publicCacheControl(sMaxAge, swr);
  return {
    "Cache-Control": value,
    "CDN-Cache-Control": value,
    "Vercel-CDN-Cache-Control": value,
  };
}

export function privateNoStoreHeaders(): Record<string, string> {
  return {
    "Cache-Control": PRIVATE_NO_STORE,
    "CDN-Cache-Control": "no-store",
    "Vercel-CDN-Cache-Control": "no-store",
  };
}
