import { supabase } from "./supabase";
import { useApp } from "@/store/app";
import type { QueuedTrack } from "./musicBot";

/**
 * Music Bot — network actions (the pure parsing/badge helpers live in
 * musicBot.ts so they stay unit-testable without the store or supabase).
 */

/** The space a conversation belongs to, or null for DMs/groups. */
export function spaceIdForConversation(conversationId: string): string | null {
  const channels = useApp.getState().channels;
  for (const [spaceId, list] of Object.entries(channels)) {
    if (list.some((c) => c.id === conversationId)) return spaceId;
  }
  return null;
}

/**
 * Ask the server to resolve a link and queue it in the space's Listen
 * Together. Throws with the server's honest error message on failure
 * (extractor off, SoundCloud not connected, downloads disabled, …).
 */
export async function queueMusicLink(spaceId: string, url: string): Promise<{ track: QueuedTrack; started: boolean }> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Sign in first.");
  const res = await fetch("/api/music/bot-queue", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ spaceId, url }),
  });
  const j = (await res.json().catch(() => null)) as { track?: QueuedTrack; started?: boolean; error?: string } | null;
  if (!res.ok || !j?.track) throw new Error(j?.error || "Music Bot couldn't queue that link.");
  return { track: j.track, started: !!j.started };
}
