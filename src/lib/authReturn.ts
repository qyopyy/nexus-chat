/** Where an OAuth provider should send the browser back, including nexusproject.cc. */

export function projectAuthOrigin(hostname: string, pageOrigin: string): string {
  const host = hostname.trim().toLowerCase();
  if (host === "nexusproject.cc" || host.endsWith(".nexusproject.cc")) return `https://${host}`;
  return pageOrigin.replace(/\/$/, "");
}

export function authReturnPath(pathname: string): string {
  if (pathname.startsWith("/bump") || pathname.startsWith("/wump")) return "/wump/app";
  if (pathname.startsWith("/distro")) return "/distro/app";
  if (pathname.startsWith("/untitled/app")) return "/untitled/app";
  if (pathname.startsWith("/acetate")) return "/acetate/app";
  if (pathname.startsWith("/bio")) return "/bio/app";
  if (pathname.startsWith("/snap")) return "/snap/app";
  if (pathname.startsWith("/browser")) return "/browser/app";
  if (pathname.startsWith("/call")) return "/call/app";
  if (pathname.startsWith("/map")) return "/map";
  if (pathname.startsWith("/weather")) return "/weather/app";
  return "/";
}

export function authRedirectTo(loc?: { hostname: string; origin: string; pathname: string }): string {
  const here = loc ?? (typeof window !== "undefined" ? { hostname: window.location.hostname, origin: window.location.origin, pathname: window.location.pathname } : null);
  if (!here) return "https://nexusproject.cc/";
  return `${projectAuthOrigin(here.hostname, here.origin)}${authReturnPath(here.pathname)}`;
}
