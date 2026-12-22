"use client";

import { useApp } from "@/store/app";
import { useCall } from "@/lib/call";
import { showPersistentCallBar } from "@/lib/callPersistence";
import MobileCallBar from "@/components/mobile/MobileCallBar";

/**
 * Desktop stand-in for the call stage while you browse other views
 * (1.43.0). The call engine lives above the view router, so the call
 * itself never drops when you switch to Dashboard, Studio or Apps — this
 * floating bar is how you mute / leave / jump back. Mobile already had
 * the same bar via MobileShell; this mounts it on desktop too.
 */
export default function PersistentCallBar() {
  const status = useCall((s) => s.status);
  const callConversationId = useCall((s) => s.conversationId);
  const viewConversationId = useApp((s) => s.conversationId);
  const hub = useApp((s) => s.hub);
  if (!showPersistentCallBar({ status, callConversationId, viewConversationId, hub })) return null;
  return <MobileCallBar className="fixed inset-x-0 bottom-3 z-50" />;
}
