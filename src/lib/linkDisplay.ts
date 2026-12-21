/**
 * Pretty, screen-safe link labels for chat.
 *
 * A raw URL is one unbroken string: inside a flex bubble it can't wrap
 * nicely and on narrow (iPhone) screens it pushes the bubble off-screen.
 * The display label keeps the domain and the meaningful tail of the path
 * (file name / last segment, extension included) and middle-ellipsizes the
 * rest. The href is never touched — only what the reader sees shrinks.
 */

const ELLIPSIS = "…";

/** Middle-ellipsis any string to at most `max` chars, keeping head and tail. */
export function shortenMiddle(text: string, max = 44): string {
  if (max < 8) max = 8;
  if (text.length <= max) return text;
  const tail = Math.max(4, Math.floor((max - 1) * 0.4));
  const head = max - 1 - tail;
  return text.slice(0, head) + ELLIPSIS + text.slice(text.length - tail);
}

/** Keep a file extension (".wav", ".pdf") visible when ellipsizing a segment. */
function shortenSegment(segment: string, max: number): string {
  if (segment.length <= max) return segment;
  const dot = segment.lastIndexOf(".");
  const ext = dot > 0 && segment.length - dot <= 6 ? segment.slice(dot) : "";
  if (ext && max > ext.length + 5) {
    const body = segment.slice(0, dot);
    const keep = max - ext.length - 1;
    const head = Math.ceil(keep * 0.6);
    return body.slice(0, head) + ELLIPSIS + body.slice(body.length - (keep - head)) + ext;
  }
  return shortenMiddle(segment, max);
}

/**
 * Display label for a URL: "drive.google.com/…/view?usp=sharing" style —
 * scheme dropped, domain kept, long middle path segments ellipsized.
 * Falls back to a plain middle-ellipsis for non-URL strings.
 */
export function shortenUrlForDisplay(url: string, max = 48): string {
  if (max < 16) max = 16;
  let parsed: URL | null = null;
  try {
    parsed = new URL(url);
  } catch {
    parsed = null;
  }
  if (!parsed) return shortenMiddle(url, max);

  const host = parsed.host;
  const segments = parsed.pathname.split("/").filter(Boolean).map((s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  });
  const suffix = parsed.search && parsed.search.length <= 14 ? parsed.search : "";
  const plain = host + (segments.length ? "/" + segments.join("/") : "") + suffix;
  if (plain.length <= max) return plain;

  // Budget: host + "/" + tail. Spend what remains on the last segment(s).
  const budget = max - host.length - 2; // "/" + "…"
  if (budget < 8) return shortenMiddle(plain, max);

  let tail = "";
  for (let i = segments.length - 1; i >= 0; i--) {
    const seg = segments[i];
    const candidate = tail ? seg + "/" + tail : seg;
    if (candidate.length + suffix.length <= budget) {
      tail = candidate;
      continue;
    }
    if (!tail) {
      // Even the last segment alone is too long — ellipsize inside it,
      // keeping its extension, and let the query go.
      return host + "/" + ELLIPSIS + "/" + shortenSegment(seg, budget - 1);
    }
    break;
  }
  const withSuffix = tail + suffix;
  return host + "/" + ELLIPSIS + "/" + (withSuffix.length <= budget ? withSuffix : shortenSegment(tail, budget));
}
