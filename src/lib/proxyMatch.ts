/** Paths the edge proxy can skip: Next internals, fonts, icons, manifests, and files with an extension. */
export function proxyShouldSkip(pathname: string) {
  if (!pathname) return false;
  if (pathname.startsWith("/_next/")) return true;
  if (pathname === "/favicon.ico" || pathname === "/robots.txt" || pathname === "/sitemap.xml") return true;
  if (pathname.startsWith("/.well-known/")) return true;
  return /\.[A-Za-z0-9]+$/.test(pathname);
}
