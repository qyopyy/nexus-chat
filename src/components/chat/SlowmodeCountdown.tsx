"use client";

import { useEffect, useState } from "react";
import { loadSlowmodeLast, slowmodeRemaining } from "@/lib/megaServer";

/**
 * Live slowmode countdown for this channel, based on the last message this
 * device sent here. The server enforces slowmode; this is the member-facing
 * timer so nobody has to guess when they can post again.
 */
export default function SlowmodeCountdown({ conversationId, slow }: { conversationId: string; slow: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (slow <= 0) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [slow, conversationId]);
  if (slow <= 0) return null;
  const left = slowmodeRemaining(loadSlowmodeLast(conversationId), slow, now);
  if (left <= 0) return null;
  return <span className="font-bold text-idle">· you can post again in {left}s</span>;
}
