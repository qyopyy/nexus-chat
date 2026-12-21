/**
 * Profile / dashboard cleanup helpers (1.28.0). Pure logic so the
 * profile card, Me tab and FX-sound toggle share one tested source.
 */

/** FX sounds are ON for everyone by default; only an explicit off wins. */
export function effectiveFxSounds(choice: boolean | null | undefined): boolean {
  return choice !== false;
}

export type NamedBadge = { id: string; name: string };

/**
 * Drop duplicate badges and a badge that just repeats the site-role
 * label (e.g. Founder role + Founder badge shown twice).
 */
export function dedupeBadges<T extends NamedBadge>(badges: T[], roleLabel?: string | null): T[] {
  const seen = new Set<string>();
  const role = roleLabel?.trim().toLowerCase();
  return badges.filter((b) => {
    const key = b.name.trim().toLowerCase();
    if (!key || seen.has(key) || (role && key === role)) return false;
    seen.add(key);
    return true;
  });
}

/** First `limit` items unless expanded; reports how many are hidden. */
export function collapseList<T>(items: T[], limit: number, expanded: boolean): { visible: T[]; hidden: number } {
  if (expanded || items.length <= limit) return { visible: items, hidden: 0 };
  return { visible: items.slice(0, Math.max(0, limit)), hidden: items.length - limit };
}

export type CompletenessInput = {
  avatarUrl?: string | null;
  bannerUrl?: string | null;
  bio?: string | null;
  customStatus?: string | null;
  links?: unknown[] | null;
  profileSong?: string | null;
  decoration?: string | null;
  nameStyle?: unknown;
};

export type Completeness = { percent: number; done: string[]; missing: string[] };

/** How filled-in a profile is, with the next steps named. */
export function profileCompleteness(p: CompletenessInput): Completeness {
  const checks: [string, boolean][] = [
    ["Profile photo", !!p.avatarUrl],
    ["Profile background", !!p.bannerUrl],
    ["About me", !!p.bio?.trim()],
    ["Custom status", !!p.customStatus?.trim()],
    ["Links", (p.links?.length ?? 0) > 0],
    ["Profile song", !!p.profileSong],
    ["Avatar decoration", !!p.decoration && p.decoration !== "none"],
    ["Username style", !!p.nameStyle],
  ];
  const done = checks.filter(([, ok]) => ok).map(([label]) => label);
  const missing = checks.filter(([, ok]) => !ok).map(([label]) => label);
  return { percent: Math.round((done.length / checks.length) * 100), done, missing };
}

/**
 * Keep the desktop profile popout fully inside the viewport so it
 * never merges with / runs under other elements at the edges.
 */
export function clampCardPosition(
  x: number,
  y: number,
  cardW: number,
  cardH: number,
  viewW: number,
  viewH: number,
  margin = 8,
): { left: number; top: number; maxHeight: number } {
  const maxHeight = Math.max(240, viewH - margin * 2);
  const h = Math.min(cardH, maxHeight);
  const left = Math.min(Math.max(margin, x + 12), Math.max(margin, viewW - cardW - margin));
  const top = Math.min(Math.max(margin, y - 60), Math.max(margin, viewH - h - margin));
  return { left, top, maxHeight };
}

/** Compact alias line: first two, then "+N more" (full list in title). */
export function aliasSummary(aliases: string[], max = 2): string {
  if (!aliases.length) return "";
  const shown = aliases.slice(0, max).map((a) => `@${a}`).join(" ");
  const rest = aliases.length - max;
  return rest > 0 ? `${shown} +${rest} more` : shown;
}

/**
 * Once-per-page-load guard: first claim wins, every later claim in the
 * same page load loses (remounts, navigation, reconnects, tab focus).
 * A manual refresh creates a fresh module, so it may play once again.
 */
export function createOnceGuard(): { claim: () => boolean; claimed: () => boolean } {
  let done = false;
  return {
    claim: () => {
      if (done) return false;
      done = true;
      return true;
    },
    claimed: () => done,
  };
}

/**
 * Draft persistence guard: only persist when the draft in state was
 * loaded for this conversation. Without it, switching chats writes the
 * previous chat's draft into the new chat's storage key.
 */
export function shouldPersistDraft(loadedFor: string | null, conversationId: string): boolean {
  return loadedFor === conversationId;
}
