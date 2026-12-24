"use client";

/** Role icon beside a username (v1.70.0) — resolves the conversation's
 *  space, loads its role icons (cached), and renders the member's top
 *  role icon. Renders nothing outside servers or before the icon column
 *  exists in the database. */

import { useEffect, useSyncExternalStore } from "react";
import { useApp } from "@/store/app";
import { cachedRoleIcon, loadRoleIcons, subscribeRoleIcons } from "@/lib/roleIcons";

const EMPTY_CHANNELS: Record<string, never[]> = {};

export default function RoleIconBadge({ conversationId, userId }: { conversationId: string; userId: string }) {
  const spaceId = useApp((s) => {
    for (const [sid, chans] of Object.entries(s.channels ?? EMPTY_CHANNELS)) {
      if ((chans as { id: string }[]).some((c) => c.id === conversationId)) return sid;
    }
    return null;
  });
  const icon = useSyncExternalStore(
    subscribeRoleIcons,
    () => cachedRoleIcon(spaceId, userId),
    () => null,
  );
  useEffect(() => {
    if (spaceId) void loadRoleIcons(spaceId);
  }, [spaceId]);
  if (!icon) return null;
  return (
    <span className="ml-1 inline-block align-[-1px] text-[13px] leading-none" title="Server role" aria-label="Server role icon">
      {icon}
    </span>
  );
}
