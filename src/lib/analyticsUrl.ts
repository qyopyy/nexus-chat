// What page counting is told about an address (1.110.0). A Nexus link can be a
// secret in itself: whoever has it is on the song, in the room or in the file.
// Those parts are taken out before anything is sent to the page counter
// (Vercel Web Analytics); the page is still counted.

/** Pages whose address ends in a secret: everything after the prefix is left out. */
const SECRET_PATHS = ["/s", "/t", "/i", "/gift", "/team", "/release", "/bump", "/locator/s", "/acetate/s", "/acetate/room", "/wump/g", "/wump/go", "/wump/live", "/wump/route", "/wump"];

/** Pages of their own under a prefix above: not a secret, kept as they are. */
const PLAIN = new Set(["/wump/app", "/wump/map", "/wump/live", "/wump/g", "/wump/go", "/wump/route"]);

/** Campaign tags are the only part of a query that is about the visit and not about a person or a thing they opened. */
const KEEP = /^(utm_(source|medium|campaign|term|content)|ref)$/;

export function analyticsUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw, "https://nexusproject.cc");
  } catch {
    return "https://nexusproject.cc/";
  }
  let path = url.pathname;
  if (!PLAIN.has(path)) {
    for (const p of SECRET_PATHS) {
      if (path.startsWith(`${p}/`) && path.length > p.length + 1) {
        path = `${p}/-`;
        break;
      }
    }
  }
  const query = new URLSearchParams();
  for (const [k, v] of url.searchParams) if (KEEP.test(k)) query.append(k, v.slice(0, 100));
  const q = query.toString();
  return `${url.origin}${path}${q ? `?${q}` : ""}`;
}
