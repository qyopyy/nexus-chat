import type { Profile } from "./types";

/** Realtime profile rows can arrive without every column. Keep fields the chat already loaded, especially site_role. */
export function mergeProfileRow(previous: Profile | undefined, incoming: Partial<Profile> & { id?: string }): Profile | null {
  if (!incoming?.id) return previous ?? null;
  const next = { ...(previous ?? {}), ...incoming, id: incoming.id } as Profile;
  if (previous?.site_role && !incoming.site_role) next.site_role = previous.site_role;
  return next;
}

export function profileNeedsReload(profile: Partial<Profile> | undefined) {
  return !profile?.id || !profile.username || !profile.site_role;
}
