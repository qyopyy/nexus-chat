"use client";

import { useEffect, useRef, useState } from "react";
import { BarChart3, Bookmark, ChevronLeft, ChevronRight, Download, EyeOff, Flag, HardDrive, Heart, Link2, MessageCircle, Ellipsis, Pencil, Pin, Repeat2, Rocket, Send, Share2, Sparkles, Trash2, X } from "lucide-react";
import SaveToDriveSheet from "@/components/chat/SaveToDriveSheet";
import { useApp, toast } from "@/store/app";
import { myRank } from "@/lib/admin";
import { REPORT_REASONS } from "@/lib/adminTools";
import { unblockUser, useIsBlocked } from "@/lib/blocks";
import { boostGramPost, can, isBoosted } from "@/lib/privileges";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { addComment, ago, comments, countView, coverPath, extractHashtags, fmt, GRAM_GENRES, GRAM_MOODS, gramGo, mediaUrl, publicContentUrl, publicProfileUrl, removeComment, removePost, reportPost, resolvePostGenre, setLike, setSave, shareLink, useGram, type Comment, type Post } from "@/lib/gram";
import { WhyPost } from "./GramTrio";
import { editGramCaption, hideGramPost } from "@/lib/gramSocial";
import { threadComments } from "@/lib/gramSocialCore";
import { gramHideLikeCounts } from "@/lib/gramTrio";
import { collectionsWithPost, loadCollections, loadCommentOverlay, loadGramSettings, loadNotInterested, saveCollections, saveCommentOverlay, saveNotInterested, toggleInCollection, type Collection } from "@/lib/gramPlus";
import Avatar from "@/components/ui/Avatar";
import NameTag from "@/components/ui/NameTag";
import GramShare from "./GramShare";

export function Author({ userId, sub, size = 34 }: { userId: string; sub?: string; size?: number }) {
  const p = useApp((s) => s.profiles[userId]);
  return (
    <button onClick={() => p && gramGo({ view: "profile", username: p.username })} className="flex min-w-0 items-center gap-2.5 text-left">
      <Avatar userId={userId} size={size} plain />
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold">
          <NameTag userId={userId} badges={false} />
        </span>
        {sub && <span className="block truncate text-xs text-sub">{sub}</span>}
      </span>
    </button>
  );
}

/** big heart that pops on double-tap */
function Burst({ show }: { show: number }) {
  if (!show) return null;
  return (
    <div key={show} className="pointer-events-none absolute inset-0 grid place-items-center">
      <Heart className="size-28 animate-[gramheart_.8s_ease-out_forwards] fill-white text-white drop-shadow-[0_6px_20px_rgba(0,0,0,.45)]" />
    </div>
  );
}

export default function PostCard({ post, onRemoved }: { post: Post; onRemoved?: () => void }) {
  const meId = useApp((s) => s.userId);
  const author = useApp((s) => s.profiles[post.author_id]);
  const [liked, setLiked] = useState(!!post.liked);
  // Hide-like-counts display pref (1.93.0, device-local): read at mount.
  const [hideLikes] = useState(() => gramHideLikeCounts());
  const [likes, setLikes] = useState(post.like_count);
  const [i, setI] = useState(0);
  const [burst, setBurst] = useState(0);
  const [showComments, setShowComments] = useState(false);
  const [menu, setMenu] = useState(false);
  const [reportPick, setReportPick] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [more, setMore] = useState(false);
  const [saved, setSaved] = useState(!!post.saved);
  const [boosted, setBoosted] = useState(false);
  const [caption, setCaption] = useState(post.caption);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(post.caption);
  const [share, setShare] = useState(false);
  const [colPick, setColPick] = useState(false);
  const [whyOpen, setWhyOpen] = useState(false);
  const [altOpen, setAltOpen] = useState(false);
  const [collections, setCollections] = useState<Collection[]>(() => loadCollections());
  const [commentCount, setCommentCount] = useState(post.comment_count);
  const lastTap = useRef(0);
  const swipeX = useRef<number | null>(null);
  const mediaBox = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const viewed = useRef(false);
  const m = post.media[i];
  const mine = post.author_id === meId;
  const authorBlocked = useIsBlocked(post.author_id);

  useEffect(() => {
    setLiked(!!post.liked);
    setLikes(post.like_count);
    setSaved(!!post.saved);
    setCommentCount(post.comment_count);
    setCaption(post.caption);
    setI(0);
  }, [post.id, post.liked, post.like_count, post.saved, post.comment_count, post.caption]);
  useEffect(() => {
    setBoosted(isBoosted(post.id));
  }, [post.id]);
  useEffect(() => {
    const el = mediaBox.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        const v = videoRef.current;
        if (e.isIntersecting && e.intersectionRatio > 0.45) {
          if (!viewed.current) {
            viewed.current = true;
            countView(post.id);
          }
          // Gram Plus autoplay rule: "never" keeps videos manual; "wifi"
          // autoplays muted; "always" tries with sound, falls back to muted.
          if (v) {
            const rule = loadGramSettings().autoplay;
            if (rule === "wifi") {
              v.muted = true;
              void v.play().catch(() => {});
            } else if (rule === "always") {
              v.muted = false;
              void v.play().catch(() => {
                v.muted = true;
                void v.play().catch(() => {});
              });
            }
          }
        } else v?.pause();
      },
      { threshold: [0, 0.45, 1] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [post.id]);

  const toggle = (force?: boolean) => {
    const on = force ?? !liked;
    if (on === liked) return;
    haptic.light();
    setLiked(on);
    setLikes((n) => n + (on ? 1 : -1));
    void setLike(post.id, on).then((ok) => {
      if (ok) return;
      setLiked(!on);
      setLikes((n) => n + (on ? -1 : 1));
    });
  };
  const [viewer, setViewer] = useState<number | null>(null);
  const tapTimer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (tapTimer.current) window.clearTimeout(tapTimer.current);
    },
    [],
  );
  const tap = () => {
    const now = Date.now();
    if (now - lastTap.current < 300) {
      if (tapTimer.current) {
        window.clearTimeout(tapTimer.current);
        tapTimer.current = null;
      }
      toggle(true);
      setBurst(now);
    } else if (m?.type === "image") {
      // A single tap on a photo opens the photo viewer; a second tap inside
      // the window cancels it and becomes a double-tap like instead.
      tapTimer.current = window.setTimeout(() => setViewer(i), 320);
    }
    lastTap.current = now;
  };

  if (authorBlocked && !mine)
    return (
      <article className="border-b border-[#37215c] bg-[#150a24] px-4 py-3 text-sm text-sub">
        Post hidden — you blocked this person.{" "}
        <button className="font-semibold text-txt underline" onClick={() => void unblockUser(post.author_id)}>
          Unblock
        </button>
      </article>
    );

  return (
    <article className="border-b border-[#37215c] bg-[#150a24] px-4 pt-3 pb-2">
      <header className="flex items-center gap-2.5">
        <button onClick={() => author && gramGo({ view: "profile", username: author.username })} className="shrink-0 self-start" aria-label={author ? `@${author.username}` : "Author"}>
          <Avatar userId={post.author_id} size={40} plain />
        </button>
        <div className="flex min-w-0 flex-1 items-center gap-1 text-[15px]">
          <button onClick={() => author && gramGo({ view: "profile", username: author.username })} className="min-w-0 truncate font-bold hover:underline">
            <NameTag userId={post.author_id} badges={false} />
          </button>
          <span className="truncate text-[#a794c9]">
            @{author?.username} · {ago(post.created_at)}
          </span>
        </div>
        <div className="relative">
          <button onClick={() => setMenu(!menu)} className="tap-target grid place-items-center rounded-full hover:bg-hover" aria-label="More">
            <Ellipsis className="size-5" />
          </button>
          {menu && (
            <div className="absolute top-9 right-0 z-20 w-52 rounded-xl bg-menu p-1 shadow-2xl" onMouseLeave={() => setMenu(false)}>
              <button
                onClick={() => {
                  void navigator.clipboard.writeText(publicContentUrl(post.id));
                  toast("Share link copied (/n/…)", "success");
                  setMenu(false);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-hover"
              >
                <Link2 className="size-4" /> Copy /n/ link
              </button>
              {author && (
                <button
                  onClick={() => {
                    void navigator.clipboard.writeText(publicProfileUrl(author.username));
                    toast("Profile link copied", "success");
                    setMenu(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-hover"
                >
                  <Share2 className="size-4" /> Copy profile link
                </button>
              )}
              <button
                onClick={() => {
                  setMenu(false);
                  useGram.setState({ create: post.kind === "short" ? "short" : "post", remixOf: post.id });
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-hover"
              >
                <Repeat2 className="size-4" /> Remix
              </button>
              <button
                onClick={() => {
                  setMenu(false);
                  setShare(true);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-hover"
              >
                <Send className="size-4" /> Send to chat
              </button>
              <button
                onClick={() => setColPick((v) => !v)}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-hover"
              >
                <Bookmark className="size-4" /> Save to collection
              </button>
              <button
                onClick={() => setWhyOpen((v) => !v)}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-hover"
                aria-expanded={whyOpen}
              >
                <Sparkles className="size-4" /> Why am I seeing this?
              </button>
              {whyOpen && <WhyPost post={post} />}
              {colPick && (
                <div className="border-t border-[#37215c] px-1 py-1">
                  {collections.length === 0 && <p className="px-2 py-1 text-xs text-sub">No collections yet — create one in Gram → Stats → Gram Plus.</p>}
                  {collections.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => {
                        const next = toggleInCollection(collections, c.id, post.id);
                        saveCollections(next);
                        setCollections(next);
                        if (!saved) {
                          setSaved(true);
                          void setSave(post.id, true);
                        }
                        toast(collectionsWithPost(next, post.id).includes(c.id) ? `Saved to ${c.name}` : `Removed from ${c.name}`, "success");
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-hover"
                    >
                      <span>{c.name}</span>
                      <span>{collectionsWithPost(collections, post.id).includes(c.id) ? "✓" : ""}</span>
                    </button>
                  ))}
                </div>
              )}
              {caption && (
                <button
                  onClick={() => {
                    setMenu(false);
                    void navigator.clipboard?.writeText(caption).then(() => toast("Caption copied", "success")).catch(() => {});
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-hover"
                >
                  <Link2 className="size-4" /> Copy caption
                </button>
              )}
              {!mine && (
                <button
                  onClick={() => {
                    setMenu(false);
                    const ni = loadNotInterested();
                    const next = { ...ni, authors: [...new Set([...ni.authors, post.author_id])] };
                    saveNotInterested(next);
                    toast("You'll see less from this author in For you", "success");
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-hover"
                >
                  <EyeOff className="size-4" /> See less from @{author?.username ?? "author"}
                </button>
              )}
              {!mine && extractHashtags(caption).length > 0 && (
                <button
                  onClick={() => {
                    setMenu(false);
                    const ni = loadNotInterested();
                    const next = { ...ni, tags: [...new Set([...ni.tags, ...extractHashtags(caption).map((t) => t.toLowerCase())])] };
                    saveNotInterested(next);
                    toast("You'll see less with these hashtags", "success");
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-hover"
                >
                  <EyeOff className="size-4" /> See less like this (hashtags)
                </button>
              )}
              {mine && (
                <button
                  onClick={() => {
                    setMenu(false);
                    setDraft(caption);
                    setEditing(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-hover"
                >
                  <Pencil className="size-4" /> Edit caption
                </button>
              )}
              {!mine && (
                <button
                  onClick={() => {
                    setMenu(false);
                    void hideGramPost(post.id).then((ok) => ok && onRemoved?.());
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-hover"
                >
                  <EyeOff className="size-4" /> Not interested
                </button>
              )}
              {mine && can.boostGram() && (
                <button
                  onClick={() => {
                    setMenu(false);
                    if (boostGramPost(post.id)) setBoosted(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-hover"
                  disabled={boosted}
                >
                  <Rocket className={cn("size-4", boosted && "text-[#eb459e]")} /> {boosted ? "Boosted (24h)" : "Boost (VIP)"}
                </button>
              )}
              {m && m.type !== "video" && (
                <button
                  onClick={() => {
                    setMenu(false);
                    setSaveOpen(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-hover"
                >
                  <HardDrive className="size-4" /> Save to Drive
                </button>
              )}
              {post.author_id !== meId && !reportPick && (
                <button
                  onClick={() => setReportPick(true)}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-hover"
                >
                  <Flag className="size-4" /> Report
                </button>
              )}
              {post.author_id !== meId && reportPick && (
                <div className="border-t border-[#37215c] px-1 py-1">
                  <p className="px-2 py-1 text-[11px] font-semibold tracking-wide text-[#a794c9] uppercase">Report — why?</p>
                  {REPORT_REASONS.map((r) => (
                    <button
                      key={r.id}
                      onClick={async () => {
                        setMenu(false);
                        setReportPick(false);
                        await reportPost(post.id, r.label);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-hover"
                    >
                      <Flag className="size-3.5" /> {r.label}
                    </button>
                  ))}
                </div>
              )}
              {(post.author_id === meId || (useApp.getState().profiles[meId ?? ""]?.site_role ?? "member") !== "member") && (
                <button
                  onClick={async () => {
                    setMenu(false);
                    if (confirm("Delete this post?") && (await removePost(post.id))) onRemoved?.();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-dnd hover:bg-dnd/10"
                >
                  <Trash2 className="size-4" /> Delete
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      <div className="pl-[50px]">
        {editing ? (
          <form
            className="mt-1 space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              void editGramCaption(post.id, draft).then((next) => {
                if (next == null) return;
                setCaption(next);
                setEditing(false);
              });
            }}
          >
            <textarea value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={2200} rows={3} className="w-full rounded-xl bg-[#25123f] px-3 py-2 text-[15px] outline-none" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(false)} className="rounded-full px-3 py-1 text-sm font-bold text-[#a794c9]">
                Cancel
              </button>
              <button className="rounded-full bg-[#1d9bf0] px-4 py-1.5 text-sm font-bold text-white">Save</button>
            </div>
          </form>
        ) : caption ? (
          <p className={cn("text-[15px] break-words whitespace-pre-wrap", !more && "line-clamp-4")} onClick={() => setMore(true)}>
            <CaptionText text={caption} />
          </p>
        ) : null}

      <div
        ref={mediaBox}
        className="relative mt-2 overflow-hidden rounded-2xl border border-[#37215c] bg-black select-none"
        tabIndex={post.media.length > 1 ? 0 : undefined}
        aria-label={post.media.length > 1 ? "Media carousel — use arrow keys to browse" : undefined}
        onKeyDown={(e) => {
          if (post.media.length < 2) return;
          if (e.key === "ArrowRight" && i < post.media.length - 1) setI(i + 1);
          if (e.key === "ArrowLeft" && i > 0) setI(i - 1);
        }}
        onClick={tap}
        onPointerDown={(e) => {
          swipeX.current = e.clientX;
        }}
        onPointerUp={(e) => {
          if (swipeX.current == null || post.media.length < 2) return;
          const dx = e.clientX - swipeX.current;
          swipeX.current = null;
          if (dx < -48 && i < post.media.length - 1) setI(i + 1);
          if (dx > 48 && i > 0) setI(i - 1);
        }}
      >
        {!m ? (
          <div className="grid h-64 place-items-center text-sm text-white/45">Media unavailable</div>
        ) : m.type === "video" ? (
          <video
            ref={videoRef}
            src={mediaUrl(m.path)}
            poster={mediaUrl(coverPath(m))}
            controls
            playsInline
            preload="metadata"
            loop
            controlsList={myRank() >= 1 ? undefined : "nodownload"}
            className="max-h-[78dvh] w-full object-contain"
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={mediaUrl(m.path)} alt={m.alt || post.caption || "NexusGram post"} loading="lazy" draggable={false} className="max-h-[78dvh] w-full object-contain" style={m.w && m.h ? { aspectRatio: `${m.w}/${m.h}` } : undefined} />
        )}
        <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
          {m?.alt && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setAltOpen((v) => !v);
              }}
              className="rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur"
              aria-expanded={altOpen}
              title="Alt text for this media"
            >
              ALT
            </button>
          )}
          {(() => {
            const g = resolvePostGenre(post);
            const meta = g ? GRAM_GENRES.find((x) => x.id === g) : null;
            return meta ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  gramGo({ view: "explore", genre: meta.id });
                }}
                className="rounded-full px-2.5 py-1 text-[11px] font-bold text-black shadow"
                style={{ background: meta.hue }}
              >
                {meta.label}
              </button>
            ) : null;
          })()}
          {post.mood && (
            <span className="rounded-full px-2.5 py-1 text-[11px] font-bold text-black shadow" style={{ background: GRAM_MOODS.find((x) => x.id === post.mood)?.hue || "#fff" }}>
              {GRAM_MOODS.find((x) => x.id === post.mood)?.label || post.mood}
            </span>
          )}
        </div>
        <div className="absolute top-3 right-3 flex items-center gap-1.5">
          {m?.type === "video" && myRank() >= 1 && (
            <a
              href={mediaUrl(m.path)}
              download={`nexusgram-${post.id.slice(0, 8)}.mp4`}
              onClick={(e) => e.stopPropagation()}
              className="flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur"
              title="Download video (VIP+)"
            >
              <Download className="size-3.5" /> Save
            </a>
          )}
          {post.remix_of && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                gramGo({ view: "post", id: post.remix_of! });
              }}
              className="flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur"
            >
              <Repeat2 className="size-3.5" /> Remix
            </button>
          )}
        </div>
        <Burst show={burst} />
        {post.media.length > 1 && (
          <>
            {i > 0 && (
              <button onClick={(e) => (e.stopPropagation(), setI(i - 1))} className="absolute top-1/2 left-2 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-black shadow" aria-label="Previous">
                <ChevronLeft className="size-5" />
              </button>
            )}
            {i < post.media.length - 1 && (
              <button onClick={(e) => (e.stopPropagation(), setI(i + 1))} className="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-black shadow" aria-label="Next">
                <ChevronRight className="size-5" />
              </button>
            )}
            <div className="absolute inset-x-0 bottom-2 flex justify-center gap-1">
              {post.media.map((_, k) => (
                <span key={k} className={cn("size-1.5 rounded-full", k === i ? "bg-white" : "bg-white/45")} />
              ))}
            </div>
          </>
        )}
      </div>

      <div className="pt-1">
        {altOpen && m?.alt && <p className="mb-1.5 rounded-lg bg-[#1e0f33] px-2.5 py-1.5 text-xs text-sub">Alt text: {m.alt}</p>}
        {/* OG action row: reply · like · views · share · save — every count
            is real Gram data (comments, likes, view_count); there is no
            repost counter in Gram, so no repost button is shown. */}
        <div className="flex max-w-[425px] items-center justify-between text-[#a794c9]">
          <button onClick={() => setShowComments(true)} className="group flex items-center gap-0.5 transition hover:text-[#1d9bf0]" aria-label="Comments">
            <span className="grid size-8 place-items-center rounded-full transition group-hover:bg-[#1d9bf0]/10">
              <MessageCircle className="size-[18px] -scale-x-100" />
            </span>
            <span className="text-[13px]">{commentCount > 0 ? fmt(commentCount) : ""}</span>
          </button>
          <button onClick={() => toggle()} className={cn("group flex items-center gap-0.5 transition hover:text-[#f91880]", liked && "text-[#f91880]")} aria-label={liked ? "Unlike" : "Like"}>
            <span className="grid size-8 place-items-center rounded-full transition group-hover:bg-[#f91880]/10">
              <Heart className={cn("size-[18px] transition", liked && "fill-[#f91880]")} />
            </span>
            <span className="text-[13px]">{!hideLikes && likes > 0 ? fmt(likes) : ""}</span>
          </button>
          <span className="flex items-center gap-0.5" title="Views" aria-label={`${fmt(post.view_count)} views`}>
            <span className="grid size-8 place-items-center">
              <BarChart3 className="size-[18px]" />
            </span>
            <span className="text-[13px]">{post.view_count > 0 ? fmt(post.view_count) : ""}</span>
          </span>
          <button
            onClick={() => {
              void shareLink(publicContentUrl(post.id), post.caption || "NexusGram").then((how) => {
                if (how === "copied") toast("Share link copied", "success");
              });
            }}
            className="group flex items-center transition hover:text-[#1d9bf0]"
            aria-label="Share"
          >
            <span className="grid size-8 place-items-center rounded-full transition group-hover:bg-[#1d9bf0]/10">
              <Share2 className="size-[18px]" />
            </span>
          </button>
          {mine && can.boostGram() && (
            <button
              onClick={() => {
                if (boostGramPost(post.id)) setBoosted(true);
              }}
              className={cn("group flex items-center transition hover:text-[#f91880]", boosted && "text-[#f91880]")}
              aria-label="Boost post"
              title={boosted ? "Boosted for 24h" : "Boost (VIP)"}
            >
              <span className="grid size-8 place-items-center rounded-full transition group-hover:bg-[#f91880]/10">
                <Rocket className={cn("size-[18px]", boosted && "fill-current")} />
              </span>
            </button>
          )}
          <button
            onClick={async () => {
              const on = !saved;
              setSaved(on);
              haptic.light();
              if (!(await setSave(post.id, on))) setSaved(!on);
            }}
            className="group flex items-center transition hover:text-[#1d9bf0]"
            aria-label={saved ? "Unsave" : "Save"}
          >
            <span className="grid size-8 place-items-center rounded-full transition group-hover:bg-[#1d9bf0]/10">
              <Bookmark className={cn("size-[18px]", saved && "fill-current text-[#1d9bf0]")} />
            </span>
          </button>
        </div>
        {commentCount > 0 && (
          <button onClick={() => setShowComments(true)} className="pt-0.5 text-sm text-[#a794c9] hover:underline">
            View all {commentCount} comments
          </button>
        )}
      </div>
      </div>
      {showComments && <CommentsSheet post={post} commentCount={commentCount} onCount={setCommentCount} onClose={() => setShowComments(false)} />}
      <GramShare postId={post.id} open={share} onClose={() => setShare(false)} />
      {saveOpen && m && (
        <SaveToDriveSheet open={saveOpen} onClose={() => setSaveOpen(false)} source={{ url: mediaUrl(m.path), name: m.path.split("/").pop() ?? "gram-photo.jpg" }} />
      )}
      {viewer !== null && post.media[viewer]?.type === "image" && (
        <div className="fixed inset-0 z-[92] flex flex-col bg-black/95" onClick={() => setViewer(null)} role="dialog" aria-label="Photo viewer">
          <div className="flex items-center justify-between px-3 py-2 text-white">
            <span className="text-sm font-semibold">
              {viewer + 1} / {post.media.length}
            </span>
            <button onClick={() => setViewer(null)} className="grid size-9 place-items-center rounded-full hover:bg-white/10" aria-label="Close viewer">
              <X className="size-5" />
            </button>
          </div>
          <div className="relative min-h-0 flex-1" onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mediaUrl(post.media[viewer].path)} alt={post.media[viewer].alt || post.caption || "NexusGram post"} className="absolute inset-0 h-full w-full object-contain" />
            {viewer > 0 && (
              <button onClick={() => setViewer(viewer - 1)} className="absolute top-1/2 left-2 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-black shadow" aria-label="Previous">
                <ChevronLeft className="size-5" />
              </button>
            )}
            {viewer < post.media.length - 1 && (
              <button onClick={() => setViewer(viewer + 1)} className="absolute top-1/2 right-2 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-black shadow" aria-label="Next">
                <ChevronRight className="size-5" />
              </button>
            )}
          </div>
          {caption && (
            <p className="px-5 pt-2 pb-safe-4 text-center text-sm text-white/85">
              <b className="mr-1.5">@{author?.username}</b>
              {caption}
            </p>
          )}
        </div>
      )}
    </article>
  );
}

function CaptionText({ text }: { text: string }) {
  const parts = text.split(/(#[\p{L}\p{N}_]+|@[a-z0-9_.]{1,32})/giu);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("#") ? (
          <button
            key={i}
            type="button"
            className="font-semibold text-[#1d9bf0]"
            onClick={(e) => {
              e.stopPropagation();
              gramGo({ view: "explore", tag: p.slice(1).toLowerCase() });
            }}
          >
            {p}
          </button>
        ) : p.startsWith("@") ? (
          <button
            key={i}
            type="button"
            className="font-semibold text-[#1d9bf0]"
            onClick={(e) => {
              e.stopPropagation();
              gramGo({ view: "profile", username: p.slice(1).toLowerCase() });
            }}
          >
            {p}
          </button>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

export function CommentsSheet({ post, onClose, onCount }: { post: Post; onClose: () => void; commentCount?: number; onCount?: (n: number) => void }) {
  const meId = useApp((s) => s.userId);
  const [rows, setRows] = useState<Comment[] | null>(null);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [overlay, setOverlay] = useState(() => loadCommentOverlay());
  useEffect(() => void comments(post.id).then(setRows), [post.id]);
  const pinnedId = overlay.pinned[post.id] ?? null;
  const threadedRaw = threadComments(rows ?? []);
  const threaded = pinnedId ? [...threadedRaw].sort((a, b) => (a.comment.id === pinnedId ? -1 : b.comment.id === pinnedId ? 1 : 0)) : threadedRaw;
  const togglePin = (c: Comment) => {
    const next = { ...overlay, pinned: { ...overlay.pinned } };
    if (pinnedId === c.id) delete next.pinned[post.id];
    else next.pinned[post.id] = c.id;
    saveCommentOverlay(next);
    setOverlay(next);
  };
  const toggleCommentLike = (c: Comment) => {
    const key = `${post.id}:${c.id}`;
    const next = { ...overlay, likes: { ...overlay.likes } };
    if (next.likes[key]) delete next.likes[key];
    else next.likes[key] = [1];
    saveCommentOverlay(next);
    setOverlay(next);
  };
  return (
    <div className="fixed inset-0 z-[85] flex items-end justify-center bg-black/60 sm:items-center" onClick={onClose}>
      <div className="flex max-h-[80dvh] w-full max-w-lg flex-col rounded-t-3xl bg-chat sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center border-b border-line/60 px-4 py-3">
          <div className="flex-1 text-center font-bold">Comments</div>
          <button onClick={onClose} className="grid size-8 place-items-center rounded-full hover:bg-hover" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        <div className="min-h-40 flex-1 space-y-3 overflow-y-auto p-4">
          {rows === null ? (
            <p className="text-center text-sm text-sub">Loading…</p>
          ) : rows.length === 0 ? (
            <p className="py-8 text-center text-sm text-sub">No comments yet. Start the conversation.</p>
          ) : (
            threaded.map(({ comment: c, depth }) => (
              <div key={c.id} className={cn("group flex gap-2.5", depth === 1 && "ml-8")}>
                <Avatar userId={c.author_id} size={depth === 1 ? 26 : 32} plain />
                <div className="min-w-0 flex-1 text-sm">
                  <span className="mr-1.5 font-semibold">
                    <NameTag userId={c.author_id} badges={false} />
                  </span>
                  <span className="text-xs text-sub">{ago(c.created_at)}</span>
                  <p className="break-words whitespace-pre-wrap">{c.body}</p>
                  <span className="mt-0.5 flex items-center gap-3">
                    <button onClick={() => setReplyTo(c)} className="text-xs font-semibold text-sub hover:text-txt">
                      Reply
                    </button>
                    <button
                      onClick={() => toggleCommentLike(c)}
                      aria-pressed={!!overlay.likes[`${post.id}:${c.id}`]}
                      className={cn("flex items-center gap-1 text-xs font-semibold", overlay.likes[`${post.id}:${c.id}`] ? "text-[#f91880]" : "text-sub hover:text-txt")}
                    >
                      <Heart className={cn("size-3.5", overlay.likes[`${post.id}:${c.id}`] && "fill-[#f91880]")} /> {overlay.likes[`${post.id}:${c.id}`] ? "Liked" : "Like"}
                    </button>
                    {post.author_id === meId && (
                      <button onClick={() => togglePin(c)} className="flex items-center gap-1 text-xs font-semibold text-sub hover:text-txt">
                        <Pin className="size-3.5" /> {pinnedId === c.id ? "Unpin" : "Pin"}
                      </button>
                    )}
                    {pinnedId === c.id && <span className="text-[10px] font-bold tracking-wider text-amber-600 uppercase">Pinned by author</span>}
                  </span>
                </div>
                {(c.author_id === meId || post.author_id === meId) && (
                  <button
                    onClick={async () => {
                      if (!(await removeComment(c.id))) return;
                      setRows((r) => {
                        const next = (r ?? []).filter((x) => x.id !== c.id && x.parent_id !== c.id);
                        onCount?.(next.length);
                        return next;
                      });
                    }}
                    className="text-sub opacity-100 sm:opacity-0 sm:group-hover:opacity-100 hover:text-dnd"
                    aria-label="Delete comment"
                  >
                    <Trash2 className="size-4" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!text.trim()) return;
            const c = await addComment(post.id, text, replyTo ? (replyTo.parent_id ?? replyTo.id) : null);
            if (c) {
              setRows((r) => {
                const next = [...(r ?? []), c];
                onCount?.(next.length);
                return next;
              });
              setText("");
              setReplyTo(null);
            }
          }}
          className="flex flex-col gap-2 border-t border-line/60 p-3 pb-safe-3"
        >
          {replyTo && (
            <div className="flex items-center justify-between px-1 text-xs text-sub">
              <span>Replying to a comment</span>
              <button type="button" onClick={() => setReplyTo(null)} className="font-semibold hover:text-txt">
                Cancel
              </button>
            </div>
          )}
          <div className="flex items-center gap-2">
          {meId && <Avatar userId={meId} size={32} plain />}
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={replyTo ? "Write a reply…" : "Add a comment…"} maxLength={1000} className="min-w-0 flex-1 rounded-full bg-[#25123f] px-4 py-2 text-sm outline-none" />
          <button disabled={!text.trim()} className="grid size-9 place-items-center rounded-full bg-accent text-white disabled:opacity-40" aria-label="Post comment">
            <Send className="size-4" />
          </button>
          </div>
        </form>
      </div>
    </div>
  );
}
