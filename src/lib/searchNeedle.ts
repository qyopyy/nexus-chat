/**
 * Build safe PostgREST `ilike` filters for server-side message search.
 * Escapes LIKE wildcards in the user's text and strips the characters that
 * would break the `.or(...)` filter grammar (commas, parentheses).
 */

export function escapeIlike(raw: string): string {
  return raw.replace(/[\\%_]/g, (c) => `\\${c}`).replace(/[,()]/g, " ").trim();
}

/** `%needle%` pattern for an ilike filter, or null when nothing searchable remains. */
export function ilikePattern(raw: string): string | null {
  const clean = escapeIlike(raw);
  return clean.length >= 2 ? `%${clean}%` : null;
}

/** `.or()` filter matching content or attachment name. */
export function messageSearchOrFilter(raw: string): string | null {
  const pat = ilikePattern(raw);
  return pat ? `content.ilike.${pat},attachment_name.ilike.${pat}` : null;
}
