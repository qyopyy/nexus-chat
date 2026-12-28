// Is this page where Nexus put it (1.110.0)? 999 Studio and Nexus Snap run
// only at their own addresses. A copy of their files on somebody else's
// site shows where the real one is instead of asking people for their Nexus
// password. This stops lazy copies, not determined ones: what a browser runs,
// a person can take apart. The songs, accounts and rules on the server are
// what a copy doesn't get.
//
// Artists' own domains (link pages, releases) are not affected: they never
// show these two apps.

const HOME = "nexusproject.cc";

export function isHome(loc: { protocol: string; hostname: string }, extra = ""): boolean {
  if (!/^https?:$/.test(loc.protocol)) return true; // capacitor://, tauri://, file: a shell of ours
  const host = loc.hostname.toLowerCase().replace(/\.$/, "");
  if (host === HOME || host.endsWith(`.${HOME}`)) return true;
  if (/^nexus-chat[a-z0-9-]*\.vercel\.app$/.test(host)) return true; // previews of a pull request
  if (host === "localhost" || host.endsWith(".localhost") || host === "[::1]" || /^(127|10)\.\d+\.\d+\.\d+$/.test(host) || /^192\.168\.\d+\.\d+$/.test(host) || /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(host)) return true;
  return extra
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .some((h) => h !== "" && h === host);
}

/** Addresses can be added without a change here: NEXT_PUBLIC_NEXUS_HOSTS, separated by commas. */
export const atHome = (): boolean => (typeof window === "undefined" ? true : isHome(window.location, process.env.NEXT_PUBLIC_NEXUS_HOSTS));
export const homeLink = (path: string): string => `https://${HOME}${path}`;
