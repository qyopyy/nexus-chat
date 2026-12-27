"use client";

/** Home sidebar cards (v1.70.0): the first-week checklist and the
 *  followed-announcements digest. Both are self-contained, fail soft,
 *  and render nothing when there's nothing to show. */

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Check, Megaphone, Paperclip, PartyPopper, X } from "lucide-react";
import { openModal, useApp } from "@/store/app";
import { friendIds, openConversation } from "@/lib/data";
import {
  checklistCelebrated,
  checklistDismissed,
  checklistProgress,
  detectSignals,
  dismissChecklist,
  markChecklistCelebrated,
  type ChecklistSignals,
} from "@/lib/onboardingChecklist";
import { EMPTY_FOLLOWS, latestFollowedPosts, loadFollows, subscribeFollows, type FollowedPost } from "@/lib/announceFollow";
import { DEMO_TOUR_KEY, demoTourState, parseVisited, ringDash, tourState, type DemoStep, type FirstStep } from "@/lib/firstSteps";
import { SPOTLIGHT_RELEASE, spotlightCredit, spotlightDismissKey, spotlightVariant, spotlightVisible } from "@/lib/spotlight";
import { useIsDemoAccount } from "@/lib/useDemoGate";
import { cn } from "@/lib/utils";

/** Where each tour step's button takes you (1.106.0). */
const STEP_TABS: Record<FirstStep["target"], "me" | "spaces" | "chats" | "friends"> = {
  profile: "me",
  servers: "spaces",
  chats: "chats",
  friends: "friends",
};

export function ChecklistCard() {
  const isDemo = useIsDemoAccount();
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

  // The shared demo account gets the reviewer tour instead (1.110.0):
  // a guided path to chat, report/block and account deletion.
  if (isDemo && me) return <DemoTourCard />;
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

  // First Steps tour (1.106.0): the same checklist signals, presented
  // as a guided tour — a progress ring and one clear next step with a
  // button that takes you straight there.
  const tour = tourState(signals);
  const RING_R = 15.5;
  const ring = ringDash(tour.fraction, RING_R);
  const goStep = (target: FirstStep["target"]) => useApp.setState({ mobileTab: STEP_TABS[target], hub: null });

  return (
    <div className="mx-2 mb-2 rounded-2xl bg-side px-3 py-2.5 ring-1 ring-white/[.06]">
      <div className="mb-1.5 flex items-center gap-2.5">
        <span className="relative grid size-9 shrink-0 place-items-center" aria-hidden="true">
          <svg viewBox="0 0 36 36" className="size-9 -rotate-90">
            <circle cx="18" cy="18" r={RING_R} fill="none" strokeWidth="3.5" className="stroke-white/10" />
            <circle
              cx="18"
              cy="18"
              r={RING_R}
              fill="none"
              strokeWidth="3.5"
              strokeLinecap="round"
              className="stroke-accent transition-all"
              strokeDasharray={ring.circumference}
              strokeDashoffset={ring.offset}
            />
          </svg>
          <span className="absolute text-[10px] font-extrabold">
            {tour.done}/{tour.total}
          </span>
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-bold">First steps</div>
          <div className="truncate text-[11px] text-sub">Four quick wins to settle into Nexus.</div>
        </div>
        <button
          className="rounded-md p-0.5 hover:bg-hover"
          aria-label="Dismiss first steps"
          onClick={() => {
            dismissChecklist();
            setGone(true);
          }}
        >
          <X className="size-3.5" />
        </button>
      </div>
      {tour.current ? (
        <div className="mb-1.5 rounded-xl bg-accent/10 px-2.5 py-2 ring-1 ring-accent/25">
          <div className="text-[13px] font-bold">{tour.current.title}</div>
          <p className="mb-2 text-[12px] leading-snug text-sub">{tour.current.body}</p>
          <button
            type="button"
            className="rounded-lg bg-accent px-3 py-1.5 text-[12px] font-bold text-white transition hover:brightness-110"
            onClick={() => goStep(tour.current!.target)}
          >
            {tour.current.cta}
          </button>
        </div>
      ) : null}
      <ul className="space-y-0.5">
        {tour.steps.map(({ step, done }) => {
          if (tour.current?.id === step.id) return null;
          return (
            <li key={step.id} className={cn("flex items-center gap-2 rounded-lg px-1.5 py-1 text-[13px]", done && "opacity-55")}>
              <span className={cn("grid size-4.5 shrink-0 place-items-center rounded-full border", done ? "border-transparent bg-ok text-white" : "border-white/25")}>
                {done && <Check className="size-3" strokeWidth={3.5} />}
              </span>
              <span className={cn("min-w-0 flex-1 truncate", done && "line-through")}>{step.title}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const DEMO_DISMISS_KEY = "nexus.demoTour.dismissed.v1";

/**
 * Reviewer tour card (1.110.0): shown only to the shared demo account
 * (the one in the App Store review notes). Instead of the new-user
 * checklist it walks the four things a reviewer verifies — chat,
 * report & block, calls, and in-app account deletion. Progress is
 * visit-tracked on this device and labelled as an exploration guide;
 * nothing here pretends a step was "completed" server-side.
 */
function DemoTourCard() {
  const [gone, setGone] = useState(() => {
    try {
      return localStorage.getItem(DEMO_DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [visited, setVisited] = useState<string[]>(() => {
    try {
      return parseVisited(JSON.parse(localStorage.getItem(DEMO_TOUR_KEY) ?? "[]") as unknown);
    } catch {
      return [];
    }
  });
  if (gone) return null;
  const tour = demoTourState(visited);
  const RING_R = 15.5;
  const ring = ringDash(tour.fraction, RING_R);
  const go = (step: DemoStep) => {
    const next = [...new Set([...visited, step.id])];
    setVisited(next);
    try {
      localStorage.setItem(DEMO_TOUR_KEY, JSON.stringify(next));
    } catch {
      /* private mode */
    }
    if (step.target === "settings") openModal("settings");
    else useApp.setState({ mobileTab: STEP_TABS[step.target], hub: null });
  };
  return (
    <div className="mx-2 mb-2 rounded-2xl bg-side px-3 py-2.5 ring-1 ring-white/[.06]">
      <div className="mb-1.5 flex items-center gap-2.5">
        <span className="relative grid size-9 shrink-0 place-items-center" aria-hidden="true">
          <svg viewBox="0 0 36 36" className="size-9 -rotate-90">
            <circle cx="18" cy="18" r={RING_R} fill="none" strokeWidth="3.5" className="stroke-white/10" />
            <circle cx="18" cy="18" r={RING_R} fill="none" strokeWidth="3.5" strokeLinecap="round" className="stroke-accent transition-all" strokeDasharray={ring.circumference} strokeDashoffset={ring.offset} />
          </svg>
          <span className="absolute text-[10px] font-extrabold">
            {tour.done}/{tour.total}
          </span>
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-bold">Reviewer tour</div>
          <div className="truncate text-[11px] text-sub">You’re on the shared demo account — here’s what to try.</div>
        </div>
        <button
          className="rounded-md p-0.5 hover:bg-hover"
          aria-label="Dismiss reviewer tour"
          onClick={() => {
            try {
              localStorage.setItem(DEMO_DISMISS_KEY, "1");
            } catch {
              /* private mode */
            }
            setGone(true);
          }}
        >
          <X className="size-3.5" />
        </button>
      </div>
      {tour.current ? (
        <div className="mb-1.5 rounded-xl bg-accent/10 px-2.5 py-2 ring-1 ring-accent/25">
          <div className="text-[13px] font-bold">{tour.current.title}</div>
          <p className="mb-2 text-[12px] leading-snug text-sub">{tour.current.body}</p>
          <button type="button" className="rounded-lg bg-accent px-3 py-1.5 text-[12px] font-bold text-white transition hover:brightness-110" onClick={() => go(tour.current!)}>
            {tour.current.cta}
          </button>
        </div>
      ) : (
        <p className="mb-1.5 rounded-xl bg-accent/10 px-2.5 py-2 text-[12px] leading-snug ring-1 ring-accent/25">Tour complete — thanks for reviewing Nexus. Everything else in the app works the same on a personal account.</p>
      )}
      <ul className="space-y-0.5">
        {tour.steps.map(({ step, done }) => {
          if (tour.current?.id === step.id) return null;
          return (
            <li key={step.id} className={cn("flex items-center gap-2 rounded-lg px-1.5 py-1 text-[13px]", done && "opacity-55")}>
              <span className={cn("grid size-4.5 shrink-0 place-items-center rounded-full border", done ? "border-transparent bg-ok text-white" : "border-white/25")}>{done && <Check className="size-3" strokeWidth={3.5} />}</span>
              <span className={cn("min-w-0 flex-1 truncate", done && "line-through")}>{step.title}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const WELCOME_SERVER_KEY = "nexus.welcomeServer.dismissed.v1";

/**
 * Welcome-server card (1.106.0): while a signed-in user belongs to no
 * server at all, Home offers the two honest ways in — browse the
 * servers that exist, or start their own. Nexus ships no official
 * "HQ" server to auto-join, so nothing here pretends otherwise.
 * Dismissible, and it disappears for good once they join anything.
 */
export function WelcomeServerCard() {
  const me = useApp((s) => s.userId);
  const spaceMembers = useApp((s) => s.spaceMembers);
  const [gone, setGone] = useState(() => {
    try {
      return localStorage.getItem(WELCOME_SERVER_KEY) === "1";
    } catch {
      return false;
    }
  });
  const joinedAny = useMemo(
    () => (me ? Object.values(spaceMembers).some((arr) => arr.some((m) => m.user_id === me)) : true),
    [spaceMembers, me],
  );
  if (!me || gone || joinedAny) return null;
  return (
    <div className="mx-2 mb-2 rounded-2xl bg-side px-3 py-2.5 ring-1 ring-white/[.06]">
      <div className="mb-1 flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-bold">Servers are where Nexus hangs out</div>
          <p className="text-[12px] leading-snug text-sub">Channels, voice rooms and watch parties live in servers. You haven’t joined one yet — find your people, or start a server and invite them.</p>
        </div>
        <button
          className="rounded-md p-0.5 hover:bg-hover"
          aria-label="Dismiss welcome server card"
          onClick={() => {
            try {
              localStorage.setItem(WELCOME_SERVER_KEY, "1");
            } catch {
              /* private mode */
            }
            setGone(true);
          }}
        >
          <X className="size-3.5" />
        </button>
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          className="flex-1 rounded-lg bg-accent px-3 py-1.5 text-[12px] font-bold text-white transition hover:brightness-110"
          onClick={() => useApp.setState({ mobileTab: "spaces", hub: null })}
        >
          Browse servers
        </button>
        <button
          type="button"
          className="flex-1 rounded-lg bg-white/[.06] px-3 py-1.5 text-[12px] font-bold ring-1 ring-white/10 transition hover:bg-white/[.1]"
          onClick={() => openModal("createSpace")}
        >
          Create your own
        </button>
      </div>
    </div>
  );
}

/**
 * Release spotlight card (1.106.0): the featured release from
 * `spotlight.ts`, on Home while it's inside its window. Play goes to
 * the verified Spotify link; the lyrics button opens global search
 * for the track, where the Genius section carries the synced page.
 * Dismissing hides it for this release only.
 */
export function SpotlightCard() {
  const me = useApp((s) => s.userId);
  const [gone, setGone] = useState(() => {
    try {
      return localStorage.getItem(spotlightDismissKey()) === SPOTLIGHT_RELEASE.id;
    } catch {
      return false;
    }
  });
  const spot = SPOTLIGHT_RELEASE;
  if (!me || gone || !spotlightVisible(spot, null)) return null;
  // Week rotation (1.110.0): week 1 is the launch push; week 2 swaps
  // the copy and accent and adds the karaoke-clip prompt.
  const variant = spotlightVariant(spot);
  return (
    <div className="mx-2 mb-2 overflow-hidden rounded-2xl bg-gradient-to-br from-[#14532d]/50 via-side to-side px-3 py-2.5 ring-1 ring-[#22c55e]/30">
      <div className="mb-1 flex items-start gap-2">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#22c55e]/20 text-lg" aria-hidden="true">🎄</span>
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-extrabold tracking-widest uppercase" style={{ color: variant.accent }}>
            {variant.kicker}
          </div>
          <div className="truncate text-[14px] font-extrabold">
            {spot.title} <span className="font-semibold text-sub">— {spot.artists}</span>
          </div>
          <p className="text-[12px] leading-snug text-sub">
            {spotlightCredit(spot)} · {variant.line}
          </p>
        </div>
        <button
          className="rounded-md p-0.5 hover:bg-hover"
          aria-label="Dismiss spotlight"
          onClick={() => {
            try {
              localStorage.setItem(spotlightDismissKey(), spot.id);
            } catch {
              /* private mode */
            }
            setGone(true);
          }}
        >
          <X className="size-3.5" />
        </button>
      </div>
      <div className="flex gap-2">
        <a
          href={spot.spotifyUrl}
          target="_blank"
          rel="noreferrer"
          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#22c55e] px-3 py-1.5 text-[12px] font-extrabold text-black transition hover:brightness-110"
        >
          ▶ Play on Spotify
        </a>
        <button
          type="button"
          className="flex-1 rounded-lg bg-white/[.06] px-3 py-1.5 text-[12px] font-bold ring-1 ring-white/10 transition hover:bg-white/[.1]"
          onClick={() => window.dispatchEvent(new CustomEvent("nexus:global-search", { detail: { query: spot.geniusQuery } }))}
        >
          Synced lyrics
        </button>
      </div>
      {variant.clipPrompt && (
        <button
          type="button"
          className="mt-2 w-full rounded-lg bg-white/[.06] px-3 py-1.5 text-[12px] font-bold ring-1 ring-white/10 transition hover:bg-white/[.1]"
          onClick={() => window.dispatchEvent(new CustomEvent("nexus:global-search", { detail: { query: spot.geniusQuery } }))}
        >
          🎤 Week 2: clip your favourite 15 seconds — open the lyrics and tap Share clip
        </button>
      )}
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
