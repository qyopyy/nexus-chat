// Advanced search filters for chat search (pure — no imports beyond types).
//
// Query syntax, anywhere in the string:
//   from:@name / from:name   only messages by that username
//   has:link|image|video|file|audio|gif
//   before:YYYY-MM-DD        messages before that day
//   after:YYYY-MM-DD         messages on/after that day
//   on:YYYY-MM-DD            messages on exactly that day (v1.87.0)
// Anything else (including malformed filter tokens) stays in the text.

export type HasKind = "link" | "image" | "video" | "file" | "audio" | "gif";

export type SearchFilters = {
  text: string;
  from?: string;
  has?: HasKind[];
  before?: string;
  after?: string;
  on?: string;
};

const HAS_KINDS: readonly string[] = ["link", "image", "video", "file", "audio", "gif"];

function isValidDay(v: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

export function parseSearchQuery(raw: string): SearchFilters {
  const out: SearchFilters = { text: "" };
  const words: string[] = [];
  const has: HasKind[] = [];
  for (const token of (raw ?? "").split(/\s+/).filter(Boolean)) {
    const from = /^from:@?(.+)$/i.exec(token);
    if (from && !/[:@]/.test(from[1])) {
      out.from = from[1];
      continue;
    }
    const hasM = /^has:(.+)$/i.exec(token);
    if (hasM && HAS_KINDS.includes(hasM[1].toLowerCase())) {
      const kind = hasM[1].toLowerCase() as HasKind;
      if (!has.includes(kind)) has.push(kind);
      continue;
    }
    const before = /^before:(.+)$/i.exec(token);
    if (before && isValidDay(before[1])) {
      out.before = before[1];
      continue;
    }
    const after = /^after:(.+)$/i.exec(token);
    if (after && isValidDay(after[1])) {
      out.after = after[1];
      continue;
    }
    const on = /^on:(.+)$/i.exec(token);
    if (on && isValidDay(on[1])) {
      out.on = on[1];
      continue;
    }
    words.push(token);
  }
  if (has.length) out.has = has;
  out.text = words.join(" ");
  return out;
}

/** True when the parsed query carries any structured filter. */
export function hasActiveFilters(f: SearchFilters): boolean {
  return !!(f.from || f.has?.length || f.before || f.after || f.on);
}

export type FilterableMessage = {
  author_id?: string;
  content?: string | null;
  created_at?: string;
  attachment_url?: string | null;
  attachment_name?: string | null;
  attachment_type?: string | null;
};

/** Which `has:` kinds a single message satisfies. */
export function hasKindForMessage(m: FilterableMessage): HasKind[] {
  const kinds: HasKind[] = [];
  const type = (m.attachment_type ?? "").toLowerCase();
  const content = m.content ?? "";
  if (type.startsWith("image/")) kinds.push("image");
  if (type.startsWith("video/")) kinds.push("video");
  if (type.startsWith("audio/")) kinds.push("audio");
  if (type === "image/gif") kinds.push("gif");
  if (content.includes("[gif:")) {
    if (!kinds.includes("gif")) kinds.push("gif");
    if (!kinds.includes("image")) kinds.push("image");
  }
  if (m.attachment_url) kinds.push("file");
  if (/https?:\/\/\S+/i.test(content)) kinds.push("link");
  return kinds;
}

/**
 * Client-side filter check. `authorIdByUsername` maps a lowercased username
 * to a user id; an unresolvable `from:` matches nothing.
 */
export function messageMatchesFilters(
  m: FilterableMessage,
  filters: SearchFilters,
  authorIdByUsername?: Record<string, string> | Map<string, string>,
): boolean {
  if (filters.text) {
    if (!((m.content ?? "") + " " + (m.attachment_name ?? "")).toLowerCase().includes(filters.text.toLowerCase())) return false;
  }
  if (filters.from) {
    const want = filters.from.toLowerCase();
    const id = authorIdByUsername instanceof Map ? authorIdByUsername.get(want) : authorIdByUsername?.[want];
    if (!id || m.author_id !== id) return false;
  }
  if (filters.has?.length) {
    const kinds = hasKindForMessage(m);
    for (const k of filters.has) if (!kinds.includes(k)) return false;
  }
  const day = (m.created_at ?? "").slice(0, 10);
  if (filters.on && day !== filters.on) return false;
  if (filters.before && (!day || day >= filters.before)) return false;
  if (filters.after && (!day || day < filters.after)) return false;
  return true;
}
