"use client";

/** Home sidebar cards (v1.70.0): the first-week checklist and the
 *  followed-announcements digest. Both are self-contained, fail soft,
 *  and render nothing when there's nothing to show. */

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Check, Megaphone, Paperclip, PartyPopper, X } from "lucide-react";
import { useApp } from "@/store/app";
import { friendIds, openConversation } from "@/lib/data";
import {
  CHECKLIST_ITEMS,
  checklistCelebrated,
  checklistDismissed,
  checklistProgress,
  detectSignals,
  dismissChecklist,
  markChecklistCelebrated,
  type ChecklistSignals,
} from "@/lib/onboardingChecklist";
import { EMPTY_FOLLOWS, latestFollowedPosts, loadFollows, subscribeFollows, type FollowedPost } from "@/lib/announceFollow";
import { cn } from "@/lib/utils";

export function ChecklistCard() {
  const me = useApp((s) => s.userId);
  const myProfile = useApp((s) => (s.userId ? s.profiles[s.userId] : undefined));
  const spaceMembers = useApp((s) => s.spaceMembers);
  const friendships = useApp((s) => s.friendships);
  const [signals, setSignals] = useState<ChecklistSignals | null>(null);
  const [gone, setGone] = useState(() => checklistDismissed());

  const joinedServer = useMemo(
    () => (me ? Object.values(spaceMembers).some((arr) => arr.some((m) => m.user_id === me)) : false),
    [spaceMembers, me],
  );

  useEffect(() => {
    if (!me || gone) return;
    let alive = true;
    void detectSignals(me, {
      hasAvatar: !!myProfile?.avatar_url,
      joinedServer,
      hasFriend: friendIds().length > 0,
    }).then((s) => {
      if (alive) setSignals(s);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, gone, joinedServer, friendships.length, myProfile?.avatar_url]);

  if (!me || gone || !signals) return null;
  const progress = checklistProgress(signals);

  if (progress.complete) {
    if (checklistCelebrated()) return null;
    return (
      <div className="mx-2 mb-2 flex items-center gap-2 rounded-2xl bg-accent/15 px-3 py-2.5 ring-1 ring-accent/30">
        <PartyPopper className="size-5 shrink-0 text-accent" />
        <div className="min-w-0 flex-1 text-[13px]">
          <span className="font-bold">First week complete!</span> <span className="text-sub">You earned the “Settled in” badge 🏅</span>
        </div>
        <button
          className="rounded-md p-1 hover:bg-hover"
          aria-label="Dismiss"
          onClick={() => {
            markChecklistCelebrated();
            setGone(true);
          }}
        >
          <X className="size-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="mx-2 mb-2 rounded-2xl bg-side px-3 py-2.5 ring-1 ring-white/[.06]">
      <div className="mb-1.5 flex items-center gap-2">
        <span className="text-[13px] font-bold">Getting started</span>
        <span className="text-[11px] font-semibold text-sub">
          {progress.done}/{progress.total}
        </span>
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/40">
          <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
        </div>
        <button
          className="rounded-md p-0.5 hover:bg-hover"
          aria-label="Dismiss checklist"
          onClick={() => {
            dismissChecklist();
            setGone(true);
          }}
        >
          <X className="size-3.5" />
        </button>
      </div>
      <ul className="space-y-0.5">
        {CHECKLIST_ITEMS.map((item) => {
          const done = signals[item.id];
          return (
            <li key={item.id} className={cn("flex items-center gap-2 rounded-lg px-1.5 py-1 text-[13px]", done && "opacity-55")}>
              <span className={cn("grid size-4.5 shrink-0 place-items-center rounded-full border", done ? "border-transparent bg-ok text-white" : "border-white/25")}>
                {done && <Check className="size-3" strokeWidth={3.5} />}
              </span>
              <span className={cn("min-w-0 flex-1 truncate", done && "line-through")}>{item.label}</span>
              {!done && <span className="shrink-0 text-[11px] text-sub">{item.hint}</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function FollowingCard() {
  // getServerSnapshot must also be a stable reference (EMPTY_FOLLOWS) —
  // a fresh [] per call is the same #185 trap as an uncached getter.
  const follows = useSyncExternalStore(subscribeFollows, loadFollows, () => EMPTY_FOLLOWS);
  const channels = useApp((s) => s.channels);
  const [posts, setPosts] = useState<FollowedPost[]>([]);

  useEffect(() => {
    if (!follows.length) {
      setPosts([]);
      return;
    }
    let alive = true;
    void latestFollowedPosts(follows).then((p) => {
      if (alive) setPosts(p);
    });
    return () => {
      alive = false;
    };
  }, [follows]);

  if (!follows.length || !posts.length) return null;

  const channelName = (convId: string) => {
    for (const chans of Object.values(channels)) {
      const c = chans.find((x) => x.id === convId);
      if (c) return c.name ?? "Announcements";
    }
    return "Announcements";
  };
  const spaceOf = (convId: string) => {
    for (const [sid, chans] of Object.entries(channels)) {
      if (chans.some((x) => x.id === convId)) return sid;
    }
    return null;
  };

  return (
    <div className="mx-2 mb-2 rounded-2xl bg-side px-3 py-2.5 ring-1 ring-white/[.06]">
      <div className="mb-1.5 flex items-center gap-1.5 text-[13px] font-bold">
        <Megaphone className="size-4 text-accent" /> From announcements you follow
      </div>
      <ul className="space-y-1">
        {posts.slice(0, 3).map((p) => (
          <li key={p.messageId}>
            <button onClick={() => openConversation(p.conversationId, spaceOf(p.conversationId))} className="w-full rounded-lg px-1.5 py-1 text-left hover:bg-hover">
              <div className="truncate text-[12px] font-bold text-accent">#{channelName(p.conversationId)}</div>
              <div className="truncate text-[13px]">{p.content || <span className="inline-flex items-center gap-1 text-sub"><Paperclip className="size-3.5" /> Attachment</span>}</div>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
