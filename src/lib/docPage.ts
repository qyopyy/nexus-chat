// Which routes are full-screen "apps" (own layout, no page scroll) and which are normal pages that must scroll with the finger.
// The site sets overflow:hidden on <body> for the app shell, so every normal page needs the page scroll switched back on.

const APP_PREFIXES = ["/playgta", "/live", "/map", "/call"];

export function isAppRoute(path: string | null | undefined): boolean {
  const p = (path ?? "/").split("?")[0].split("#")[0] || "/";
  if (p === "/") return true;
  if (/\/app(\/|$)/.test(p)) return true; // /acetate/app, /distro/app, /snap/app, /wump/app …
  return APP_PREFIXES.some((x) => p === x || p.startsWith(x + "/"));
}

export const isDocRoute = (path: string | null | undefined) => !isAppRoute(path);
