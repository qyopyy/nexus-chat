"use client";

/**
 * Staff-notice inbox UI (slate 2026-12-23) — the member-facing half of the
 * staff_notices system: warnings and staff messages actually ARRIVE now
 * (before, a Warn was audit-log only). Opened from the user menu; the
 * unread count rides a tiny module store so the menu badge stays live.
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Inbox, ShieldAlert, X } from "lucide-react";
import { useApp } from "@/store/app";
import { cn } from "@/lib/utils";
import { NOTICE_KIND_META, loadNoticeInbox, markNoticeRead, type StaffNotice } from "@/lib/staffNotices";

/* tiny shared store for the unread count */
let unreadCache = 0;
const listeners = new Set<() => void>();
function setUnread(n: number) {
  if (n === unreadCache) return;
  unreadCache = n;
  listeners.forEach((l) => l());
}
export function useNoticesUnread(): number {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => unreadCache,
    () => 0,
  );
}

export const OPEN_NOTICES_EVENT = "nexus:open-staff-notices";

export function StaffNoticesMenuItem({ onNavigate }: { onNavigate: () => void }) {
  const unread = useNoticesUnread();
  return (
    <button
      onClick={() => {
        onNavigate();
        window.dispatchEvent(new CustomEvent(OPEN_NOTICES_EVENT));
      }}
      className="flex w-full items-center gap-3 rounded px-2 py-1.5 hover:bg-accent hover:text-white"
    >
      <Inbox className="size-4" /> Staff notices
      {unread > 0 && <span className="ml-auto rounded-full bg-dnd px-1.5 py-0.5 text-[10px] font-black text-white">{unread}</span>}
    </button>
  );
}

export function StaffNoticesHost() {
  const userId = useApp((s) => s.userId);
  const [open, setOpen] = useState(false);
  const [notices, setNotices] = useState<StaffNotice[]>([]);
  const [pending, setPending] = useState(true);

  const refresh = useCallback(async () => {
    if (!userId) return;
    const inbox = await loadNoticeInbox();
    setNotices(inbox.notices);
    setUnread(inbox.unread);
    setPending(false);
  }, [userId]);

  useEffect(() => {
    void refresh();
    const t = setInterval(() => void refresh(), 60_000);
    const onOpen = () => {
      setOpen(true);
      void refresh();
    };
    window.addEventListener(OPEN_NOTICES_EVENT, onOpen);
    return () => {
      clearInterval(t);
      window.removeEventListener(OPEN_NOTICES_EVENT, onOpen);
    };
  }, [refresh]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-6" onClick={() => setOpen(false)}>
      <div
        className="flex max-h-[86dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-menu shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Staff notices"
      >
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <ShieldAlert className="size-5 text-[#faa61a]" />
          <div className="font-bold">Staff notices</div>
          <span className="text-xs text-sub">Official messages from the Nexus team</span>
          <button onClick={() => setOpen(false)} className="ml-auto rounded-md p-1.5 hover:bg-hover" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
          {pending && <p className="py-8 text-center text-sm text-sub">Loading…</p>}
          {!pending && notices.length === 0 && (
            <p className="py-8 text-center text-sm text-sub">
              Nothing here — no warnings or staff messages. 🎉
              <span className="mt-1 block text-xs">If the team ever needs to reach you officially, it lands here (and only here — staff will never ask for your password anywhere).</span>
            </p>
          )}
          {notices.map((n) => {
            const meta = NOTICE_KIND_META[n.kind] ?? NOTICE_KIND_META.notice;
            return (
              <div key={n.id} className={cn("rounded-xl border p-3", n.read_at ? "border-line/60 bg-side/60" : "border-[#faa61a]/50 bg-side")}>
                <div className="flex items-center gap-2">
                  <span className="text-base">{meta.emoji}</span>
                  <span className="text-sm font-bold">{n.title}</span>
                  <span className="rounded-full bg-[#faa61a]/15 px-1.5 py-0.5 text-[10px] font-black text-[#faa61a]">{meta.label}</span>
                  {!n.read_at && <span className="rounded-full bg-dnd px-1.5 py-0.5 text-[10px] font-black text-white">NEW</span>}
                  <span className="ml-auto text-[11px] text-sub">{new Date(n.created_at).toLocaleString()}</span>
                </div>
                <p className="mt-1.5 text-sm whitespace-pre-wrap">{n.body}</p>
                <div className="mt-1.5 flex items-center gap-2 text-[11px] text-sub">
                  <span>From {n.from_name ?? "the Nexus staff team"}{n.from_username ? ` (@${n.from_username})` : ""}</span>
                  {!n.read_at && (
                    <button
                      onClick={async () => {
                        await markNoticeRead(n.id);
                        void refresh();
                      }}
                      className="ml-auto rounded-lg bg-accent px-2 py-1 font-semibold text-white"
                    >
                      Mark read
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
