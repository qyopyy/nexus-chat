"use client";

import { useCall } from "@/lib/call";
import { CALL_LINK_LABEL, getCallLink } from "@/lib/callLink";
import { cn } from "@/lib/utils";

const TONE: Record<string, string> = {
  connecting: "bg-idle/25 text-idle",
  waiting: "bg-idle/20 text-idle",
  connected: "bg-ok/20 text-ok",
  disconnecting: "bg-dnd/25 text-dnd",
  "high-ping": "bg-dnd/30 text-dnd",
};

/** Status strip for the live call: phase plus the server round-trip in milliseconds. */
export default function CallLinkBar({ className }: { className?: string }) {
  const status = useCall((s) => s.status);
  const participants = useCall((s) => s.participants);
  const callPingMs = useCall((s) => s.callPingMs);
  const peers = Object.keys(participants).length;
  const phase = status === "idle" ? null : getCallLink();
  if (!phase) return null;
  const ping = callPingMs != null ? `${callPingMs} ms` : "Ping …";
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`${CALL_LINK_LABEL[phase]}. ${ping}. ${peers} other ${peers === 1 ? "person" : "people"} in the call.`}
      className={cn("flex items-center gap-2 px-3 py-1.5 text-sm font-semibold", TONE[phase], className)}
    >
      <span className="size-2 shrink-0 rounded-full bg-current" />
      <span>{CALL_LINK_LABEL[phase]}</span>
      {phase === "high-ping" && <span className="text-xs font-medium">The call may sound delayed.</span>}
      <span className="ml-auto tabular-nums text-xs font-medium" title="Round trip to the call server">
        {ping}
      </span>
    </div>
  );
}
