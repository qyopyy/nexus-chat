"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowUp, Bell, Bookmark, Clapperboard, Compass, Feather, Heart, House, Loader2, Megaphone, Play, Plus, RotateCw, Search, Shield, Sparkles, UserRound } from "lucide-react";
import { useApp } from "@/store/app";
import { myRank } from "@/lib/admin";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/store";
import {
  coverPath,
  feed,
  feedPageDone,
  fmt,
  getGenrePrefs,
  getPost,
  GRAM_GENRES,
  GRAM_MOODS,
  gramBack,
  gramGo,
  gramHome,
  mediaUrl,
  memoryLane,
  mergeUniqueById,
  myCreatorInsights,
  oldestCreatedAt,
  postsByGenre,
  postsByMood,
  postsByTag,
  savedFeed,
  scheduleStoryRepair,
  setFollow,
  toggleGenrePref,
  useGram,
  type GramGenre,
  type GramMood,
  type Post,
} from "@/lib/gram";
import { openPulse } from "@/lib/pulse";
import Avatar from "@/components/ui/Avatar";
import PostCard from "./PostCard";
import { FEED_KINDS, ofKind, type FeedKind } from "@/lib/feedKinds";
import Shorts from "./Shorts";
import Profile from "./Profile";
import Create from "./Create";
import GramAdmin from "./GramAdmin";
import { StoryTray, StoryViewer } from "./Stories";
import GramActivity from "./GramActivity";
import GramSuggest from "./GramSuggest";
import GramPlus from "./GramPlus";
import { CaughtUpCard, CreatorStudio, ExploreRails, FollowTagButton, QuietBanner, TrioSettingsPanel, WatchLaterSection } from "./GramTrio";
import { applyMutedWords, boostFollowedTags, loadFollowedTags, loadMutedWords, loadTrioSettings , gramHideLikeCounts} from "@/lib/gramTrio";
import { addSearchTerm, applyFeedTraining, loadCollections, loadGramSettings, loadNotInterested, loadSearchHistory, saveSearchHistory, trendingTags } from "@/lib/gramPlus";
import { searchGramPeople, type GramPerson } from "@/lib/gramSocial";

export default function NexusGram({ mobile }: { mobile?: boolean }) {
  const t = useT();
  const [trio] = useState(() => loadTrioSettings());
  const stack = useGram((s) => s.stack);
  const meId = useApp((s) => s.userId);
  const me = useApp((s) => (meId ? s.profiles[meId] : undefined));
  const staff = myRank() >= 2;
  const r = stack[stack.length - 1];
  const scroller = useRef<HTMLDivElement>(null);
  /** far enough down the feed for a way back to the top to be worth showing (1.108.0) */
  const [far, setFar] = useState(false);

  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [stack.length]);
  useEffect(() => {
    const top = () => scroller.current?.scrollTo({ top: 0, behavior: "smooth" });
    window.addEventListener("nexus:scrolltop", top);
    return () => window.removeEventListener("nexus:scrolltop", top);
  }, []);
  // Instantly recompress live stories that were uploaded before the HQ pipeline
  useEffect(() => {
    scheduleStoryRepair();
  }, []);

  // Pull-to-refresh (1.77.0): pulling down at the top of the Gram scroller
  // fires "nexus:gram-refresh"; the visible view reloads its data (Home does).
  const pullStart = useRef<number | null>(null);
  const [pullPx, setPullPx] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const onPullStart = (e: React.TouchEvent) => {
    pullStart.current = scroller.current && scroller.current.scrollTop <= 0 ? e.touches[0].clientY : null;
  };
  const onPullMove = (e: React.TouchEvent) => {
    if (pullStart.current === null || !scroller.current || scroller.current.scrollTop > 0) return;
    const dy = e.touches[0].clientY - pullStart.current;
    setPullPx(dy > 0 ? Math.min(dy * 0.5, 72) : 0);
  };
  const onPullEnd = () => {
    if (pullPx > 52) {
      setRefreshing(true);
      window.dispatchEvent(new Event("nexus:gram-refresh"));
      window.setTimeout(() => setRefreshing(false), 1500);
    }
    pullStart.current = null;
    setPullPx(0);
  };

  const nav: { id: string; label: string; icon: React.ReactNode; on: boolean; go: () => void }[] = [
    { id: "home", label: "Home", icon: <House className="size-[1.15rem]" />, on: r.view === "home", go: () => gramHome() },
    { id: "shorts", label: "Shorts", icon: <Clapperboard className="size-[1.15rem]" />, on: r.view === "shorts", go: () => gramHome({ view: "shorts" }) },
    { id: "explore", label: "Explore", icon: <Compass className="size-[1.15rem]" />, on: r.view === "explore", go: () => gramHome({ view: "explore" }) },
    { id: "saved", label: "Saved", icon: <Bookmark className="size-[1.15rem]" />, on: r.view === "saved", go: () => gramHome({ view: "saved" }) },
    { id: "insights", label: "Stats", icon: <Sparkles className="size-[1.15rem]" />, on: r.view === "insights" || r.view === "memories", go: () => gramHome({ view: "insights" }) },
    {
      id: "me",
      label: "You",
      icon: meId ? <Avatar userId={meId} size={20} plain /> : <UserRound className="size-[1.15rem]" />,
      on: r.view === "profile" && r.username === me?.username,
      go: () => me && gramHome({ view: "profile", username: me.username }),
    },
  ];

  return (
    <div data-gram-theme="og" className={cn("gram-scope nx-hub nx-gram relative flex h-full min-h-0 flex-col text-[#f3efff]", trio.contrast && "gram-contrast", trio.reduceMotion && "gram-calm")} style={trio.bigText ? { zoom: 1.12 } : undefined}>
      {(trio.contrast || trio.reduceMotion) && (
        <style>{`
          .gram-contrast [class*="text-[#a794c9]"] { color: #d9ccff !important; }
          .gram-contrast [class*="text-[#7e6fa3]"] { color: #b7a6e8 !important; }
          .gram-calm *, .gram-calm *::before, .gram-calm *::after { animation-duration: .01ms !important; transition-duration: .01ms !important; }
        `}</style>
      )}
      <header className={cn("nx-bar !z-20 shrink-0", mobile ? "pt-safe" : "")}>
        <div className={cn("flex items-center gap-1.5", mobile ? "min-h-12 px-2.5 py-1.5" : "h-14 px-3")}>
          {stack.length > 1 ? (
            <button onClick={gramBack} className="tap-target grid place-items-center rounded-full hover:bg-[#1e0f33]" aria-label="Back">
              <ArrowLeft className="size-5" />
            </button>
          ) : null}
          <button onClick={() => gramHome()} className="flex min-w-0 items-center gap-2">
            <span className="nx-mark text-sm">N</span>
            <span className={cn("nx-title truncate text-[17px]", mobile && "max-[380px]:hidden")}>NexusGram</span>
          </button>
          {!mobile && (
            <nav className="ml-2 flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto">
              {nav.map((n) => (
                <button key={n.id} onClick={n.go} className={cn("flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-sm", n.on ? "bg-[#25123f] font-bold text-[#f3efff]" : "font-medium text-[#a794c9] hover:bg-[#1e0f33] hover:text-[#f3efff]")} aria-label={t(n.label)} title={t(n.label)}>
                  {n.icon}
                  <span className="hidden lg:inline">{t(n.label)}</span>
                </button>
              ))}
            </nav>
          )}
          <div className={cn("flex shrink-0 items-center gap-0.5", mobile ? "ml-auto" : "ml-auto")}>
            {staff && (
              <button onClick={() => gramHome({ view: "admin" })} className={cn("tap-target grid place-items-center rounded-full", r.view === "admin" ? "bg-[#25123f] text-[#f3efff]" : "text-[#a794c9] hover:bg-[#1e0f33]")} aria-label={t("Admin")} title={t("Admin")}>
                <Shield className="size-5" />
              </button>
            )}
            <button onClick={() => gramHome({ view: "activity" })} className={cn("tap-target grid place-items-center rounded-full", r.view === "activity" ? "bg-[#25123f] text-[#f3efff]" : "text-[#a794c9] hover:bg-[#1e0f33] hover:text-[#f3efff]")} aria-label={t("Activity")} title={t("Activity")}>
              <Bell className="size-5" />
            </button>
            <button onClick={() => openPulse()} className="tap-target grid place-items-center rounded-full text-[#a794c9] hover:bg-[#1e0f33] hover:text-[#f3efff]" aria-label={t("Pulse feed")} title={t("Pulse")}>
              <Megaphone className="size-5" />
            </button>
            {!mobile && (
              <button onClick={() => useGram.setState({ create: r.view === "shorts" ? "short" : "post", remixOf: null })} className="ml-1 shrink-0 rounded-full bg-[#1d9bf0] px-5 py-2 text-[15px] font-bold text-white shadow-sm transition hover:bg-[#1a8cd8]" aria-label={t("Create")} title={t("Create")}>
                {t("Post")}
              </button>
            )}
          </div>
        </div>
        {mobile && (
          <nav className="no-scrollbar flex items-stretch gap-0.5 overflow-x-auto px-1.5 pb-1.5">
            {nav.map((n) => (
              <button
                key={n.id}
                onClick={n.go}
                className={cn(
                  "flex min-h-11 min-w-[3.1rem] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 text-[10px] font-semibold leading-none tracking-wide",
                  n.on ? "nx-navon" : "text-[#a794c9] active:bg-[#1e0f33]",
                )}
                aria-label={t(n.label)}
                title={t(n.label)}
              >
                {n.icon}
                <span>{t(n.label)}</span>
              </button>
            ))}
          </nav>
        )}
      </header>

      {r.view === "shorts" ? (
        <div className="min-h-0 flex-1">
          <Shorts key={r.start ?? "all"} start={r.start} mobile={mobile} />
        </div>
      ) : (
        <div className="relative min-h-0 flex-1">
          {(pullPx > 0 || refreshing) && (
            <div className="pointer-events-none absolute inset-x-0 top-2 z-30 flex justify-center" style={{ opacity: refreshing ? 1 : Math.min(1, pullPx / 52) }}>
              <span className="grid size-9 place-items-center rounded-full border border-[#37215c] bg-[#25123f] text-[#1d9bf0] shadow-md">
                <Loader2 className={cn("size-5", refreshing && "animate-spin")} style={refreshing ? undefined : { transform: `rotate(${pullPx * 3}deg)` }} />
              </span>
            </div>
          )}
          <div
            ref={scroller}
            onTouchStart={onPullStart}
            onTouchMove={onPullMove}
            onTouchEnd={onPullEnd}
            onScroll={(e) => {
              const f = e.currentTarget.scrollTop > 900;
              setFar((was) => (was === f ? was : f));
            }}
            className="h-full overflow-y-auto overscroll-contain"
          >
            <div className="mx-auto w-full max-w-[640px] pb-6">
              {r.view === "home" && <Home mobile={mobile} />}
              {r.view === "explore" && <Explore tag={r.tag} mood={r.mood} genre={r.genre} />}
              {r.view === "saved" && (
                <>
                  <WatchLaterSection />
                  <Saved />
                </>
              )}
              {r.view === "insights" && (
                <>
                  <Insights />
                  <GramPlus />
                  <TrioSettingsPanel />
                </>
              )}
              {r.view === "memories" && <Memories />}
              {r.view === "admin" && <GramAdmin />}
              {r.view === "activity" && <GramActivity />}
              {r.view === "profile" && <Profile key={r.username} username={r.username} />}
              {r.view === "post" && <OnePost key={r.id} id={r.id} />}
            </div>
          </div>
        </div>
      )}

      {far && r.view !== "shorts" && (
        <button
          type="button"
          onClick={() => scroller.current?.scrollTo({ top: 0, behavior: "smooth" })}
          className={cn("nx-press absolute right-5 z-30 grid size-11 place-items-center rounded-full border border-white/15 bg-[#1e0f33]/90 text-[#f3efff] shadow-lg backdrop-blur", mobile ? "bottom-[5.5rem]" : "bottom-5")}
          aria-label={t("Back to the top")}
          title={t("Back to the top")}
          data-feed-top
        >
          <ArrowUp className="size-5" />
        </button>
      )}
      {mobile && r.view !== "shorts" && (
        <button
          onClick={() => useGram.setState({ create: "post", remixOf: null })}
          className="nx-fab absolute right-4 bottom-4 z-30 grid size-14 place-items-center rounded-full"
          aria-label={t("Create")}
          title={t("Create")}
        >
          <span className="relative">
            <Feather className="size-6" />
            <Plus className="absolute -top-1.5 -left-1.5 size-3.5" strokeWidth={3} />
          </span>
        </button>
      )}

      <Create />
      <StoryViewer />
    </div>
  );
}

function useFeed(scope: "following" | "discover", kind: "post" | "short" | null) {
  const [rows, setRows] = useState<Post[] | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const cursor = useRef<string | null>(null);
  const gen = useRef(0);
  const limit = scope === "discover" ? 24 : 15;
  const load = useCallback(
    async (reset: boolean) => {
      if (busy.current && !reset) return;
      busy.current = true;
      const my = reset ? ++gen.current : gen.current;
      try {
        const next = await feed(scope, kind, reset ? null : cursor.current);
        if (my !== gen.current) return;
        cursor.current = oldestCreatedAt(next) ?? cursor.current;
        setRows((r) => (reset ? next : mergeUniqueById(r ?? [], next)));
        setDone(feedPageDone(next.length, limit));
        setError(null);
      } catch (e) {
        if (my !== gen.current) return;
        setError((e as Error).message || "Couldn't load NexusGram");
        if (reset) setRows([]);
      } finally {
        if (my === gen.current) busy.current = false;
      }
    },
    [scope, kind, limit],
  );
  useEffect(() => {
    setRows(null);
    setDone(false);
    setError(null);
    cursor.current = null;
    busy.current = false;
    void load(true);
  }, [load]);
  return { rows, setRows, done, error, more: () => void load(false), reload: () => void load(true) };
}

function Sentinel({ onHit }: { onHit: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef(onHit);
  cb.current = onHit;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && cb.current(), { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <div ref={ref} className="h-10" />;
}

function Home({ mobile }: { mobile?: boolean }) {
  const t = useT();
  const [scope, setScope] = useState<"discover" | "following">("discover");
  const { rows: rawRows, setRows, done, error, more, reload } = useFeed(scope, null);
  const [training] = useState(() => loadNotInterested());
  const [density] = useState(() => loadGramSettings().density);
  const [mutedWords] = useState(() => loadMutedWords());
  const [followedTags] = useState(() => loadFollowedTags());
  const trained = rawRows && scope === "discover" ? applyFeedTraining(rawRows, training) : rawRows;
  // Trio: muted words never reach the feed; followed hashtags float up.
  const cleaned = trained ? applyMutedWords(trained, mutedWords) : trained;
  const allRows = cleaned && scope === "discover" ? boostFollowedTags(cleaned, followedTags) : cleaned;
  const [kind, setKind] = useState<FeedKind>("all");
  const rows = allRows ? ofKind(allRows, kind) : allRows;
  // Pull-to-refresh from the Gram shell (mobile gesture) reloads this feed.
  useEffect(() => {
    const h = () => reload();
    window.addEventListener("nexus:gram-refresh", h);
    return () => window.removeEventListener("nexus:gram-refresh", h);
  }, [reload]);
  return (
    <div className={cn("pb-10", density === "compact" && "gram-compact")}>
      {density === "compact" && (
        <style>{`.gram-compact article img,.gram-compact article video{max-height:52dvh}`}</style>
      )}
      <div className="flex items-stretch border-b border-[#37215c]">
        {(
          [
            ["discover", "For you"],
            ["following", "Following"],
          ] as const
        ).map(([k, l]) => (
          <button key={k} onClick={() => setScope(k)} className="relative flex-1 py-3.5 text-[15px] transition hover:bg-[#1e0f33]" aria-pressed={scope === k}>
            <span className={scope === k ? "font-bold text-[#f3efff]" : "font-medium text-[#a794c9]"}>{t(l)}</span>
            {scope === k && <span className="nx-underline absolute inset-x-0 bottom-0 mx-auto h-[3px] w-14 rounded-full" />}
          </button>
        ))}
        {!mobile && (
          <button onClick={reload} className="grid w-11 shrink-0 place-items-center text-[#a794c9] transition hover:bg-[#1e0f33] hover:text-[#1d9bf0]" aria-label={t("Refresh")} title={t("Refresh")}>
            <RotateCw className="size-4.5" />
          </button>
        )}
      </div>
      <QuietBanner />
      <StoryTray />
      <GramSuggest />
      {/* the feed narrowed to one kind of post (1.108.0) */}
      <div className="no-scrollbar flex gap-2 overflow-x-auto px-3 pt-1 pb-2.5" role="group" aria-label={t("Show")} data-feed-kinds>
        {FEED_KINDS.map((k) => (
          <button key={k.id} type="button" className={cn("nx-chip", kind === k.id && "is-on")} aria-pressed={kind === k.id} onClick={() => setKind(k.id)}>
            {t(k.label)}
          </button>
        ))}
      </div>
      {error && !rows?.length ? (
        <div className="px-6 py-16 text-center">
          <p className="font-bold">{t("Couldn't load the feed")}</p>
          <p className="mt-1 text-sm text-[#a794c9]">{error}</p>
          <button onClick={reload} className="mt-4 rounded-full bg-[#1d9bf0] px-5 py-2 font-bold text-white transition hover:bg-[#1a8cd8]">
            {t("Try again")}
          </button>
        </div>
      ) : rows === null ? (
        <div className="divide-y divide-[#25123f]">
          {[0, 1].map((k) => (
            <div key={k} className="flex gap-3 px-4 py-3">
              <div className="size-10 shrink-0 animate-pulse rounded-full bg-[#25123f]" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="h-3.5 w-2/5 animate-pulse rounded bg-[#25123f]" />
                <div className="h-3.5 w-full animate-pulse rounded bg-[#25123f]" />
                <div className="h-44 w-full animate-pulse rounded-2xl bg-[#25123f]" />
              </div>
            </div>
          ))}
        </div>
      ) : rows.length === 0 && kind !== "all" && (allRows?.length ?? 0) > 0 ? (
        <div className="px-6 py-12 text-center" data-feed-none>
          <p className="text-sm text-[#a794c9]">{t("None of what has loaded so far is that kind of post.")}</p>
          <button type="button" onClick={() => setKind("all")} className="nx-chip mt-3">
            {t("Show everything")}
          </button>
          {!done && <Sentinel onHit={more} />}
        </div>
      ) : rows.length === 0 ? (
        <Empty following={scope === "following"} />
      ) : (
        <div>
          {rows.map((p) =>
            p.kind === "short" ? (
              <ShortTeaser key={p.id} p={p} />
            ) : (
              <PostCard key={p.id} post={p} onRemoved={() => setRows((r) => (r ?? []).filter((x) => x.id !== p.id))} />
            ),
          )}
          {!done && <Sentinel onHit={more} />}
          {done && <CaughtUpCard rows={rows} />}
        </div>
      )}
    </div>
  );
}

function Saved() {
  const t = useT();
  const [rows, setRows] = useState<Post[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [collections] = useState(() => loadCollections());
  const [colFilter, setColFilter] = useState<string | null>(null);
  const load = () => {
    setError(null);
    void savedFeed()
      .then(setRows)
      .catch((e) => {
        setRows([]);
        setError((e as Error).message || "Couldn't load saved posts");
      });
  };
  useEffect(() => {
    load();
  }, []);
  if (rows === null) return <div className="grid h-48 place-items-center text-sm text-[#a794c9]">{t("Loading saved…")}</div>;
  if (error)
    return (
      <div className="px-6 py-16 text-center">
        <p className="font-bold">{t("Couldn't load saved posts")}</p>
        <button onClick={load} className="mt-4 rounded-full bg-[#1d9bf0] px-5 py-2 font-bold text-white transition hover:bg-[#1a8cd8]">
          {t("Try again")}
        </button>
      </div>
    );
  if (!rows.length)
    return (
      <div className="px-6 py-16 text-center">
        <Bookmark className="mx-auto size-10 text-[#463070]" />
        <p className="mt-3 font-bold">{t("No saved posts yet")}</p>
        <p className="mt-1 text-sm text-[#a794c9]">{t("Tap the bookmark on any post to keep it here.")}</p>
      </div>
    );
  const shownRows = colFilter ? rows.filter((p) => collections.find((c) => c.id === colFilter)?.postIds.includes(p.id)) : rows;
  return (
    <div className="pb-10">
      <div className="px-4 pt-4">
        <h2 className="text-xl font-extrabold">{t("Saved")}</h2>
        <p className="text-sm text-[#a794c9]">{shownRows.length} {t("posts")}</p>
      </div>
      {collections.length > 0 && (
        <div className="flex flex-wrap gap-1.5 px-4 pt-2">
          <button onClick={() => setColFilter(null)} className={cn("rounded-full px-3 py-1 text-xs font-bold", !colFilter ? "bg-[#f3efff] text-[#170b2a]" : "border border-[#463070] bg-[#1a0c2c] text-[#f3efff]")}>
            All saved
          </button>
          {collections.map((c) => (
            <button key={c.id} onClick={() => setColFilter(c.id)} className={cn("rounded-full px-3 py-1 text-xs font-bold", colFilter === c.id ? "bg-[#f3efff] text-[#170b2a]" : "border border-[#463070] bg-[#1a0c2c] text-[#f3efff]")}>
              {c.name} ({c.postIds.length})
            </button>
          ))}
        </div>
      )}
      <div className="mt-2">
        {shownRows.map((p) => (
          <PostCard key={p.id} post={p} onRemoved={() => setRows((r) => (r ?? []).filter((x) => x.id !== p.id))} />
        ))}
      </div>
    </div>
  );
}

function Empty({ following }: { following: boolean }) {
  const t = useT();
  return (
    <div className="mx-auto max-w-sm px-6 py-16">
      <p className="text-[26px] leading-tight font-extrabold">{following ? t("Nothing from people you follow yet") : t("No posts yet")}</p>
      <p className="mt-2 text-[15px] text-[#a794c9]">{following ? t("Follow people from Explore or Shorts to fill your feed.") : t("Share a photo, Short, or story to get started.")}</p>
      <button onClick={() => useGram.setState({ create: "post", remixOf: null })} className="mt-5 rounded-full bg-[#1d9bf0] px-5 py-2.5 font-bold text-white transition hover:bg-[#1a8cd8]">
        {t("Create a post")}
      </button>
    </div>
  );
}

/** a Short inside the home feed: tap to open the Shorts player */
function ShortTeaser({ p }: { p: Post }) {
  const t = useT();
  const author = useApp((s) => s.profiles[p.author_id]);
  const m = p.media[0];
  if (!m) return null;
  return (
    <button onClick={() => gramGo({ view: "shorts", start: p.id })} className="relative mx-auto my-3 block aspect-[9/14] w-full max-w-[380px] overflow-hidden rounded-2xl border border-[#37215c] bg-black">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={mediaUrl(coverPath(m))} alt="" loading="lazy" className="h-full w-full object-cover" />
      <span className="absolute top-3 left-3 flex items-center gap-1 rounded-md bg-black/55 px-2.5 py-1 text-xs font-semibold text-white">
        <Clapperboard className="size-3.5" /> {t("Short")}
      </span>
      <span className="absolute inset-0 grid place-items-center">
        <span className="grid size-14 place-items-center rounded-full bg-black/45 backdrop-blur">
          <Play className="size-7 fill-white text-white" />
        </span>
      </span>
      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-3 pt-12 text-left text-white">
        <span className="block text-sm font-semibold">@{author?.username}</span>
        {p.caption && <span className="line-clamp-2 text-sm text-white/85">{p.caption}</span>}
        <span className="mt-1 flex items-center gap-3 text-xs text-white/70">
          <span className="flex items-center gap-1">
            <Heart className="size-3.5" /> {gramHideLikeCounts() ? "" : fmt(p.like_count)}
          </span>
          <span className="flex items-center gap-1">
            <Play className="size-3.5" /> {fmt(p.view_count)}
          </span>
        </span>
      </span>
    </button>
  );
}

function Explore({ tag, mood, genre }: { tag?: string; mood?: GramMood; genre?: GramGenre }) {
  const t = useT();
  const discover = useFeed("discover", null);
  const [filterRows, setFilterRows] = useState<Post[] | null>(null);
  const [filterDone, setFilterDone] = useState(true);
  const [q, setQ] = useState(tag ?? "");
  const [prefs, setPrefs] = useState<GramGenre[]>([]);
  const [people, setPeople] = useState<GramPerson[]>([]);
  const filterBusy = useRef(false);
  useEffect(() => {
    setQ(tag ?? "");
  }, [tag]);
  useEffect(() => {
    setPrefs(getGenrePrefs());
  }, []);
  const loadFilter = useCallback(
    async (reset: boolean) => {
      if (!tag && !mood && !genre) return;
      if (filterBusy.current && !reset) return;
      filterBusy.current = true;
      const before = reset ? null : oldestCreatedAt(filterRows ?? []);
      const next = await (genre ? postsByGenre(genre, before) : mood ? postsByMood(mood, before) : postsByTag(tag!, before));
      setFilterRows((r) => (reset ? next : mergeUniqueById(r ?? [], next)));
      setFilterDone(next.length < (genre ? 40 : 30));
      filterBusy.current = false;
    },
    [tag, mood, genre, filterRows],
  );
  useEffect(() => {
    const needle = q.replace(/^[@#]/, "").trim();
    if (needle.length < 2 || tag || mood || genre) {
      setPeople([]);
      return;
    }
    const t = setTimeout(() => void searchGramPeople(needle).then(setPeople), 220);
    return () => clearTimeout(t);
  }, [q, tag, mood, genre]);
  useEffect(() => {
    if (!tag && !mood && !genre) {
      setFilterRows(null);
      setFilterDone(true);
      return;
    }
    setFilterRows(null);
    setFilterDone(false);
    filterBusy.current = false;
    void loadFilter(true);
  }, [tag, mood, genre]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = tag || mood || genre ? filterRows : discover.rows;
  const realTrending = trendingTags(discover.rows ?? []);
  // Counts from trendingTags are feed-sample counts, not global totals, so
  // the trending list shows rank + tag only — no invented global numbers.
  const trending: { tag: string }[] = realTrending.length >= 3 ? realTrending : ["hiphop", "trap", "phonk", "electronic", "pop", "nexus", "shorts", "music", "live"].map((tag) => ({ tag }));
  const [history] = useState(() => loadSearchHistory());

  return (
    <div className="pb-10">
      <div className="space-y-3 px-3 pt-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const raw = q.trim();
            if (!raw) {
              gramHome({ view: "explore" });
              return;
            }
            saveSearchHistory(addSearchTerm(loadSearchHistory(), raw));
            if (!raw.startsWith("#") && people.length === 1) {
              gramGo({ view: "profile", username: people[0].username });
              return;
            }
            if (!raw.startsWith("#") && people.length > 1) return;
            const tagName = raw.replace(/^#/, "").trim().toLowerCase();
            if (tagName) gramHome({ view: "explore", tag: tagName });
          }}
          className="flex"
        >
          <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-full border border-transparent bg-[#25123f] px-4 transition focus-within:border-[#1d9bf0] focus-within:bg-[#1e0f33]">
            <Search className="size-4.5 shrink-0 text-[#a794c9]" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("Search NexusGram")}
              className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-[#a794c9]"
            />
          </label>
        </form>
        {history.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold tracking-wide text-[#7e6fa3] uppercase">{t("Recent")}</span>
            {history.slice(0, 8).map((h) => (
              <button
                key={h}
                onClick={() => (h.startsWith("#") || !h.includes(" ") ? gramHome({ view: "explore", tag: h.replace(/^#/, "").toLowerCase() }) : setQ(h))}
                className="rounded-full border border-[#463070] bg-[#1a0c2c] px-2.5 py-1 text-xs font-semibold text-[#f3efff] hover:bg-[#1e0f33]"
              >
                {h}
              </button>
            ))}
          </div>
        )}
        {people.length > 0 && (
          <div className="space-y-1">
            {people.map((p) => (
              <div key={p.id} className="flex items-center gap-2 rounded-xl px-2 py-2 transition hover:bg-[#1e0f33]">
                <button onClick={() => gramGo({ view: "profile", username: p.username })} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                  <Avatar userId={p.id} size={40} plain />
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-bold">{p.display_name || p.username}</span>
                    <span className="block truncate text-sm text-[#a794c9]">@{p.username}</span>
                  </span>
                </button>
                <button
                  onClick={() => void setFollow(p.id, true).then((ok) => ok && setPeople((rows) => rows.filter((x) => x.id !== p.id)))}
                  className="rounded-full bg-[#f3efff] px-4 py-1.5 text-sm font-bold text-[#170b2a] transition hover:bg-[#ddd3f5]"
                >
                  {t("Follow")}
                </button>
              </div>
            ))}
          </div>
        )}
        <div>
          <p className="mb-1.5 text-[11px] font-semibold tracking-wide text-[#7e6fa3] uppercase">{t("Music genres")}</p>
          <div className="flex flex-wrap gap-1.5">
            {GRAM_GENRES.map((g) => (
              <button
                key={g.id}
                onClick={() => gramHome({ view: "explore", genre: g.id })}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setPrefs(toggleGenrePref(g.id));
                }}
                onPointerDown={(e) => {
                  if (e.pointerType === "mouse") return;
                  const hold = window.setTimeout(() => setPrefs(toggleGenrePref(g.id)), 480);
                  const clear = () => window.clearTimeout(hold);
                  e.currentTarget.addEventListener("pointerup", clear, { once: true });
                  e.currentTarget.addEventListener("pointerleave", clear, { once: true });
                }}
                className={cn("rounded-full px-3 py-1 text-xs font-semibold", genre === g.id ? "text-black" : prefs.includes(g.id) ? "bg-[#0f2c40] text-[#f3efff] ring-1 ring-[#1d9bf0]" : "border border-[#463070] bg-[#1a0c2c] text-[#a794c9] hover:bg-[#1e0f33]")}
                style={genre === g.id ? { background: g.hue } : undefined}
                title={`Browse ${g.label} · hold or right-click to pin for For you`}
              >
                {g.label}
              </button>
            ))}
          </div>
          {prefs.length > 0 && <p className="mt-1.5 text-[11px] text-[#7e6fa3]">Pinned for For you: {prefs.map((id) => GRAM_GENRES.find((g) => g.id === id)?.label).filter(Boolean).join(" · ")}</p>}
        </div>
        <div className="overflow-hidden rounded-2xl bg-[#1e0f33]">
          <h3 className="px-4 pt-3 pb-1 text-lg font-extrabold">{t("What's happening")}</h3>
          {trending.map((row, idx) => (
            <button key={row.tag} onClick={() => gramHome({ view: "explore", tag: row.tag })} className={cn("block w-full px-4 py-2.5 text-left transition hover:bg-[#25123f]", tag === row.tag && "bg-[#0f2c40]")}>
              <span className="block text-[13px] text-[#a794c9]">{idx + 1} · {t("Trending in NexusGram")}</span>
              <span className="block text-[15px] font-bold">#{row.tag}</span>
            </button>
          ))}
          <div className="px-4 py-2.5 text-[13px] text-[#a794c9]">{t("Ranked from hashtags in recent posts")}</div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {GRAM_MOODS.map((m) => (
            <button
              key={m.id}
              onClick={() => gramHome({ view: "explore", mood: m.id })}
              className={cn("rounded-full px-3 py-1 text-xs font-semibold", mood === m.id ? "text-black" : "border border-[#463070] bg-[#1a0c2c] text-[#a794c9] hover:bg-[#1e0f33]")}
              style={mood === m.id ? { background: m.hue } : undefined}
            >
              {m.label}
            </button>
          ))}
        </div>
        {(tag || mood || genre) && (
          <div className="flex items-center justify-between gap-2 text-sm">
            <p className="font-bold">
              {genre
                ? `Genre · ${GRAM_GENRES.find((x) => x.id === genre)?.label}`
                : mood
                  ? `Mood · ${GRAM_MOODS.find((x) => x.id === mood)?.label}`
                  : `#${tag}`}
            </p>
            <span className="flex items-center gap-3">
              {tag && <FollowTagButton tag={tag} />}
              <button onClick={() => gramHome({ view: "explore" })} className="font-medium text-[#1d9bf0] hover:underline">
                {t("Clear")}
              </button>
            </span>
          </div>
        )}
      </div>
      {!tag && !mood && !genre && <ExploreRails rows={discover.rows ?? []} />}
      {rows === null ? (
        <div className="mt-3 grid grid-cols-3 gap-0.5">{Array.from({ length: 12 }, (_, k) => <div key={k} className="aspect-square animate-pulse bg-[#25123f]" />)}</div>
      ) : !rows.length ? (
        <Empty following={false} />
      ) : (
        <>
          <div className="mt-3 grid grid-cols-3 gap-0.5">
            {rows.map((p, k) => {
              const m = p.media[0];
              if (!m) return null;
              const tall = p.kind === "short" && k % 5 === 2;
              return (
                <button key={p.id} onClick={() => gramGo(p.kind === "short" ? { view: "shorts", start: p.id } : { view: "post", id: p.id })} className={cn("group relative overflow-hidden bg-[#1e0f33]", tall ? "row-span-2 min-h-full" : "aspect-square")}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={mediaUrl(coverPath(m))} alt={m.alt || p.caption || ""} loading="lazy" className="h-full w-full object-cover transition group-hover:scale-105" />
                  {p.kind === "short" && <Clapperboard className="absolute top-1.5 right-1.5 size-4 text-white drop-shadow" />}
                  {p.kind === "post" && p.media.length > 1 && <span className="absolute top-1.5 right-1.5 rounded bg-black/50 px-1 text-[10px] font-bold text-white">{p.media.length}</span>}
                  <span className="absolute inset-0 hidden items-center justify-center gap-1 bg-black/40 text-sm font-bold text-white group-hover:flex">
                    <Heart className="size-4 fill-white" /> {gramHideLikeCounts() ? "" : fmt(p.like_count)}
                  </span>
                </button>
              );
            })}
          </div>
          {!tag && !mood && !genre && !discover.done && <Sentinel onHit={discover.more} />}
          {(tag || mood || genre) && !filterDone && <Sentinel onHit={() => void loadFilter(false)} />}
        </>
      )}
    </div>
  );
}

function Insights() {
  const t = useT();
  const [data, setData] = useState<Awaited<ReturnType<typeof myCreatorInsights>> | null>(null);
  useEffect(() => {
    void myCreatorInsights().then(setData);
  }, []);
  if (!data) return <div className="grid h-48 place-items-center text-sm text-[#a794c9]">{t("Loading your pulse…")}</div>;
  const { totals, top, posts, saves } = data;
  return (
    <div className="space-y-5 px-4 py-5 pb-12">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold">{t("Creator Pulse")}</h2>
          <p className="text-sm text-[#a794c9]">{t("How your posts are landing")}</p>
        </div>
        <button onClick={() => gramHome({ view: "memories" })} className="rounded-full border border-[#463070] px-3 py-1.5 text-xs font-bold hover:bg-[#1e0f33]">
          {t("On this day")}
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ["Views", totals.views],
          ["Likes", totals.likes],
          ["Comments", totals.comments],
          ["Saves", saves],
        ].map(([l, n]) => (
          <div key={l as string} className="rounded-2xl bg-[#1e0f33] px-3 py-3">
            <div className="text-xl font-extrabold tabular-nums">{fmt(n as number)}</div>
            <div className="text-xs text-[#a794c9]">{t(l as string)}</div>
          </div>
        ))}
      </div>
      <div>
        <h3 className="mb-2 text-sm font-bold text-[#f3efff]">{t("Top posts")}</h3>
        {!top.length ? (
          <p className="text-sm text-[#a794c9]">Share something to see insights here.</p>
        ) : (
          <div className="space-y-2">
            {top.map((p) => {
              const m = p.media[0];
              return (
                <button key={p.id} onClick={() => gramGo(p.kind === "short" ? { view: "shorts", start: p.id } : { view: "post", id: p.id })} className="flex w-full items-center gap-3 rounded-xl p-2 text-left transition hover:bg-[#1e0f33]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={mediaUrl(coverPath(m))} alt="" className="size-14 rounded-lg object-cover" />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-1 text-sm font-medium">{p.caption || (p.kind === "short" ? "Short" : "Post")}</span>
                    <span className="mt-0.5 block text-xs text-[#a794c9]">
                      {gramHideLikeCounts() ? "" : `${fmt(p.like_count)} likes · `}{fmt(p.view_count)} views
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      <p className="text-center text-xs text-[#7e6fa3]">{posts.length} recent posts analyzed</p>
      <CreatorStudio posts={posts} />
    </div>
  );
}

function Memories() {
  const [rows, setRows] = useState<Post[] | null>(null);
  useEffect(() => {
    void memoryLane().then(setRows);
  }, []);
  if (rows === null) return <div className="grid h-48 place-items-center text-sm text-[#a794c9]">Looking back…</div>;
  return (
    <div className="pb-12">
      <div className="px-4 pt-5">
        <button onClick={() => gramHome({ view: "insights" })} className="mb-2 text-xs font-semibold text-[#1d9bf0] hover:underline">
          ← Creator Pulse
        </button>
        <h2 className="text-xl font-extrabold">On this day</h2>
        <p className="text-sm text-[#a794c9]">Posts you shared on this calendar day in past years</p>
      </div>
      {!rows.length ? (
        <p className="px-6 py-16 text-center text-sm text-[#a794c9]">No memories for today yet — check back next year.</p>
      ) : (
        <div className="mt-4">
          {rows.map((p) => (
            <PostCard key={p.id} post={p} />
          ))}
        </div>
      )}
    </div>
  );
}

function OnePost({ id }: { id: string }) {
  const t = useT();
  const [p, setP] = useState<Post | null | undefined>(undefined);
  useEffect(() => void getPost(id).then(setP), [id]);
  if (p === undefined) return <div className="m-3 h-[420px] animate-pulse rounded-2xl bg-[#25123f]" />;
  if (p === null) return <p className="py-16 text-center text-[#a794c9]">{t("This post was deleted.")}</p>;
  return (
    <div>
      <PostCard post={p} onRemoved={gramBack} />
    </div>
  );
}
