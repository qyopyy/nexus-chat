"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bookmark, Download, Heart, MessageCircle, PlaySquare, Plus, Share2, Volume2, VolumeX } from "lucide-react";
import { inQuietHours, loadTrioSettings, loadWatchLater, nextSpeed, saveTrioSettings, saveWatchLater, toggleId } from "@/lib/gramTrio";
import { useApp, toast } from "@/store/app";
import { myRank } from "@/lib/admin";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { countView, coverPath, feed, feedPageDone, fmt, getPost, gramGo, mediaUrl, mergeUniqueById, oldestCreatedAt, publicContentUrl, setFollow, setLike, shareLink, useGram, type Post } from "@/lib/gram";
import Avatar from "@/components/ui/Avatar";
import { CommentsSheet } from "./PostCard";
import { addWatchEntry, loadGramSettings, loadWatchHistory, saveGramSettings, saveWatchHistory } from "@/lib/gramPlus";
import YouTubeShorts from "./YouTubeShorts";

/** vertical, full-height, swipe-up Shorts feed (autoplay the one on screen) */
export default function Shorts({ start, mobile }: { start?: string; mobile?: boolean }) {
  const [source, setSource] = useState<"nexus" | "youtube">("nexus");
  const [rows, setRows] = useState<Post[] | null>(null);
  const [muted, setMuted] = useState(true);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loading = useRef(false);
  const cursor = useRef<string | null>(null);

  const more = useCallback(async (reset = false) => {
    if (loading.current && !reset) return;
    loading.current = true;
    try {
      const next = await feed("discover", "short", reset ? null : cursor.current);
      if (reset && start) {
        const first = await getPost(start);
        if (first?.kind === "short") next.unshift(first);
      }
      cursor.current = oldestCreatedAt(next.filter((p) => p.id !== start)) ?? cursor.current;
      setRows((r) => {
        const all = reset ? next : mergeUniqueById(r ?? [], next);
        const seen = new Set<string>();
        return all.filter((p) => !seen.has(p.id) && seen.add(p.id));
      });
      setDone(feedPageDone(next.filter((p) => p.id !== start).length, 24));
      setError(null);
    } catch (e) {
      setError((e as Error).message || "Couldn't load Shorts");
      if (reset) setRows([]);
    } finally {
      loading.current = false;
    }
  }, [start]);
  useEffect(() => {
    cursor.current = null;
    setRows(null);
    setDone(false);
    void more(true);
  }, [more]);

  return (
    <div className="relative flex h-full flex-col bg-black">
      <div className="absolute top-2 left-1/2 z-20 flex -translate-x-1/2 gap-1 rounded-full bg-black/55 p-1 backdrop-blur-md">
        <button
          type="button"
          onClick={() => setSource("nexus")}
          className={cn("rounded-full px-3 py-1 text-xs font-bold", source === "nexus" ? "bg-white text-black" : "text-white/75")}
        >
          Nexus
        </button>
        <button
          type="button"
          onClick={() => setSource("youtube")}
          className={cn("inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold", source === "youtube" ? "bg-[#ff0033] text-white" : "text-white/75")}
        >
          <PlaySquare className="size-3.5" /> YouTube
        </button>
      </div>
      {source === "youtube" ? (
        <YouTubeShorts mobile={mobile} />
      ) : rows === null ? (
        <div className="grid h-full place-items-center text-white/70">Loading Shorts…</div>
      ) : error && !rows.length ? (
        <div className="grid h-full place-items-center p-6 text-center text-white">
          <div>
            <p className="font-semibold">Couldn't load Shorts</p>
            <p className="mt-1 text-sm text-white/60">{error}</p>
            <button onClick={() => void more(true)} className="mt-3 rounded-full bg-white px-5 py-2 font-bold text-black">
              Try again
            </button>
          </div>
        </div>
      ) : !rows.length ? (
        <div className="grid h-full place-items-center p-6 text-center text-white">
          <div>
            <div className="text-5xl">🎬</div>
            <p className="mt-2 font-semibold">No Shorts yet</p>
            <button onClick={() => useGram.setState({ create: "short" })} className="mt-3 rounded-full bg-white px-5 py-2 font-bold text-black">
              Post the first one
            </button>
            <button type="button" onClick={() => setSource("youtube")} className="mt-3 block w-full text-sm font-semibold text-[#ff0033]">
              Or watch from YouTube →
            </button>
          </div>
        </div>
      ) : (
        <div
          className="h-full snap-y snap-mandatory overflow-y-scroll overscroll-contain [scrollbar-width:none]"
          onScroll={(e) => {
            const el = e.currentTarget;
            if (!done && el.scrollTop + el.clientHeight * 3 > el.scrollHeight) void more();
          }}
        >
          {rows.map((p) => (
            <Short key={p.id} p={p} muted={muted} setMuted={setMuted} mobile={mobile} />
          ))}
        </div>
      )}
    </div>
  );
}

function Short({ p, muted, setMuted, mobile }: { p: Post; muted: boolean; setMuted: (m: boolean) => void; mobile?: boolean }) {
  const meId = useApp((s) => s.userId);
  const author = useApp((s) => s.profiles[p.author_id]);
  const ref = useRef<HTMLDivElement>(null);
  const vid = useRef<HTMLVideoElement>(null);
  const [liked, setLiked] = useState(!!p.liked);
  const [likes, setLikes] = useState(p.like_count);
  const [following, setFollowing] = useState(!!p.following);
  const [paused, setPaused] = useState(false);
  const [gramSettings] = useState(() => loadGramSettings());
  const [speed, setSpeed] = useState(() => loadTrioSettings().speed);
  const [later, setLater] = useState(() => loadWatchLater().includes(p.id));
  const watched = useRef(false);
  const [comments, setComments] = useState(false);
  const [burst, setBurst] = useState(0);
  const [progress, setProgress] = useState(0);
  const counted = useRef(false);
  const lastTap = useRef(0);
  const m = p.media[0];
  const [commentCount, setCommentCount] = useState(p.comment_count);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        const v = vid.current;
        if (e.isIntersecting && e.intersectionRatio > 0.6) {
          if (v) {
            // Trio quiet hours: no autoplay — the viewer taps to play.
            if (inQuietHours(loadTrioSettings())) {
              v.pause();
              setPaused(true);
            } else {
              v.currentTime = 0;
              void v.play().catch(() => {});
              setPaused(false);
            }
          }
          if (!counted.current) {
            counted.current = true;
            countView(p.id);
          }
          if (!watched.current) {
            watched.current = true;
            saveWatchHistory(addWatchEntry(loadWatchHistory(), { id: p.id, caption: p.caption ?? "", author: author?.username ?? "", at: Date.now() }));
          }
        } else v?.pause();
      },
      { threshold: [0, 0.6, 1] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [p.id]);

  const like = (on = !liked) => {
    if (on === liked) return;
    haptic.light();
    setLiked(on);
    setLikes((n) => n + (on ? 1 : -1));
    void setLike(p.id, on).then((ok) => {
      if (ok) return;
      setLiked(!on);
      setLikes((n) => n + (on ? -1 : 1));
    });
  };

  // Remembered Shorts volume: applied whenever the video (un)mutes.
  useEffect(() => {
    const v = vid.current;
    if (v) v.volume = gramSettings.shortsVolume;
  }, [muted, gramSettings.shortsVolume]);

  // Trio: playback speed, applied to the live element and remembered.
  useEffect(() => {
    const v = vid.current;
    if (v) v.playbackRate = speed;
  }, [speed, p.id]);

  if (!m) {
    return (
      <div ref={ref} className="relative flex h-full w-full snap-start snap-always items-center justify-center bg-black text-white/60">
        This Short is missing its video
      </div>
    );
  }

  return (
    <div ref={ref} className="relative flex h-full w-full snap-start snap-always items-center justify-center overflow-hidden bg-black">
      {m.type === "video" ? (
        <video
          ref={vid}
          src={mediaUrl(m.path)}
          poster={mediaUrl(coverPath(m))}
          muted={muted}
          loop={gramSettings.loopShorts}
          playsInline
          preload="metadata"
          onTimeUpdate={(e) => setProgress(e.currentTarget.currentTime / Math.max(0.1, e.currentTarget.duration))}
          className="h-full w-full object-contain sm:max-w-[480px]"
          onClick={() => {
            const now = Date.now();
            if (now - lastTap.current < 280) {
              like(true);
              setBurst(now);
              return;
            }
            lastTap.current = now;
            setTimeout(() => {
              if (Date.now() - lastTap.current < 280) return;
              const v = vid.current;
              if (!v) return;
              if (v.paused) {
                void v.play();
                setPaused(false);
              } else {
                v.pause();
                setPaused(true);
              }
            }, 290);
          }}
        />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={mediaUrl(m.path)} alt="" className="h-full w-full object-contain sm:max-w-[480px]" onDoubleClick={() => (like(true), setBurst(Date.now()))} />
      )}
      {paused && <div className="pointer-events-none absolute grid size-20 place-items-center rounded-full bg-black/40 text-4xl text-white">▶</div>}
      {burst > 0 && (
        <div key={burst} className="pointer-events-none absolute inset-0 grid place-items-center">
          <Heart className="size-28 animate-[gramheart_.8s_ease-out_forwards] fill-[#ff3040] text-[#ff3040]" />
        </div>
      )}

      {/* bottom info */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent px-3 pt-20 pb-safe-4 text-white sm:mx-auto sm:max-w-[480px] sm:px-4 sm:pb-5">
        <div className="pointer-events-auto flex max-w-[calc(100%-4.5rem)] items-center gap-2">
          <button onClick={() => author && gramGo({ view: "profile", username: author.username })} className="flex min-w-0 items-center gap-2">
            <Avatar userId={p.author_id} size={36} plain className="shrink-0 rounded-full ring-2 ring-white" />
            <span className="truncate font-bold">@{author?.username}</span>
          </button>
          {p.author_id !== meId && !following && (
            <button
              onClick={async () => {
                if (await setFollow(p.author_id, true)) setFollowing(true);
              }}
              className="shrink-0 rounded-lg border border-white/80 px-3 py-1.5 text-sm font-bold"
            >
              Follow
            </button>
          )}
        </div>
        {p.caption && <p className="mt-2 line-clamp-3 max-w-[calc(100%-4.5rem)] text-sm">{p.caption}</p>}
      </div>
      {m.type === "video" && (
        <button
          type="button"
          aria-label="Seek"
          className="absolute inset-x-0 bottom-0 h-3 bg-transparent sm:mx-auto sm:max-w-[480px]"
          onClick={(e) => {
            const v = vid.current;
            if (!v || !Number.isFinite(v.duration) || v.duration <= 0) return;
            const rect = e.currentTarget.getBoundingClientRect();
            v.currentTime = ((e.clientX - rect.left) / rect.width) * v.duration;
          }}
        >
          <span className="absolute inset-x-0 bottom-0 block h-0.5 bg-white/20">
            <span className="block h-full bg-white" style={{ width: `${progress * 100}%` }} />
          </span>
        </button>
      )}

      {/* right rail */}
      <div className={cn("absolute right-2 bottom-28 flex flex-col items-center gap-3.5 text-white sm:right-[calc(50%-290px)] sm:bottom-24 sm:gap-5", mobile && "bottom-24")}>
        <ActionBtn label={fmt(likes)} onClick={() => like()}>
          <Heart className={cn("size-7 drop-shadow sm:size-8", liked && "fill-[#ff3040] text-[#ff3040]")} />
        </ActionBtn>
        <ActionBtn label={fmt(commentCount)} onClick={() => setComments(true)}>
          <MessageCircle className="size-7 -scale-x-100 drop-shadow sm:size-8" />
        </ActionBtn>
        <ActionBtn
          label="Share"
          onClick={() => {
            void shareLink(publicContentUrl(p.id), p.caption || "NexusGram Short").then((how) => {
              if (how === "copied") toast("Share link copied", "success");
            });
          }}
        >
          <Share2 className="size-6 drop-shadow sm:size-7" />
        </ActionBtn>
        {m.type === "video" && myRank() >= 1 && (
          <a
            href={mediaUrl(m.path)}
            download={`short-${p.id.slice(0, 8)}.mp4`}
            className="tap-target flex flex-col items-center justify-center gap-0.5 active:scale-90"
            title="Download (VIP+)"
          >
            <Download className="size-6 drop-shadow sm:size-7" />
            <span className="max-w-[3.5rem] truncate text-[11px] font-semibold drop-shadow sm:text-xs">Save</span>
          </a>
        )}
        {m.type === "video" && (
          <ActionBtn label={muted ? "Sound" : "Mute"} onClick={() => setMuted(!muted)}>
            {muted ? <VolumeX className="size-6 drop-shadow sm:size-7" /> : <Volume2 className="size-6 drop-shadow sm:size-7" />}
          </ActionBtn>
        )}
        {m.type === "video" && (
          <ActionBtn
            label={`${speed}×`}
            onClick={() => {
              const next = nextSpeed(speed);
              setSpeed(next);
              const s = loadTrioSettings();
              saveTrioSettings({ ...s, speed: next });
            }}
          >
            <span className="grid size-7 place-items-center rounded-full bg-white/20 text-[11px] font-black drop-shadow sm:size-8">{speed}×</span>
          </ActionBtn>
        )}
        <ActionBtn
          label={later ? "Later ✓" : "Later"}
          onClick={() => {
            const next = toggleId(loadWatchLater(), p.id);
            saveWatchLater(next);
            setLater(next.includes(p.id));
            toast(next.includes(p.id) ? "Saved to Watch Later (Saved tab)" : "Removed from Watch Later", "success");
          }}
        >
          <Bookmark className={cn("size-6 drop-shadow sm:size-7", later && "fill-white")} />
        </ActionBtn>
        <ActionBtn label="Create" onClick={() => useGram.setState({ create: "short", remixOf: null })}>
          <Plus className="size-6 rounded-lg bg-white/20 p-0.5 sm:size-7" />
        </ActionBtn>
      </div>
      {comments && <CommentsSheet post={p} onCount={setCommentCount} onClose={() => setComments(false)} />}
    </div>
  );
}

function ActionBtn({ children, label, onClick }: { children: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="tap-target flex flex-col items-center justify-center gap-0.5 active:scale-90">
      {children}
      <span className="max-w-[3.5rem] truncate text-[11px] font-semibold drop-shadow sm:text-xs">{label}</span>
    </button>
  );
}
