"use client";

// NexusGram Trio UI (1.84.0): surfaces for gramTrio — caught-up digest, quiet
// hours banner, Explore trending rails, Creator Studio analytics, the Trio
// settings panel (muted words, followed tags, accessibility, quiet hours),
// story reactions, Watch Later and the caption assistant. Midnight-purple
// Gram skin throughout; device-local systems are labelled as such.
import { useEffect, useMemo, useState } from "react";
import { Bookmark, Check, Eye, Flame, Hash, Heart, MessageCircle, Moon, Plus, Sparkles, Trash2, TrendingUp, X } from "lucide-react";
import { coverPath, fmt, getGenrePrefs, getPost, gramGo, mediaUrl, resolvePostGenre, GRAM_GENRES, type Post } from "@/lib/gram";
import { useApp } from "@/store/app";
import Avatar from "@/components/ui/Avatar";
import { toast } from "@/store/app";
import {
  bestPostingDay,
  captionHealth,
  engagementTrend,
  explainScore,
  feedDigest,
  hashtagPerformance,
  inQuietHours,
  loadFollowedTags,
  loadMutedWords,
  loadStoryReactions,
  loadTemplates,
  loadTrioSettings,
  loadWatchLater,
  loadWeeklyGoal,
  minsToTime,
  risingCreators,
  saveFollowedTags,
  saveMutedWords,
  saveStoryReactions,
  saveTemplates,
  saveTrioSettings,
  saveWeeklyGoal,
  STORY_REACTIONS,
  suggestHashtags,
  timeToMins,
  toggleStoryReaction,
  toggleTag,
  trendingPosts,
  trendPoints,
  upsertTemplate,
  weeklyGoalProgress,
  type GramTrioSettings,
  type PostLite,
  type StoryReactionState,
} from "@/lib/gramTrio";

const panel = "rounded-2xl bg-[#1e0f33]";
const sub = "text-[#a794c9]";

/** Item 4 — the "you're all caught up" digest card at the end of the feed. */
export function CaughtUpCard({ rows }: { rows: Post[] }) {
  const d = useMemo(() => feedDigest(rows), [rows]);
  if (!rows.length) return null;
  return (
    <div className={`${panel} mx-3 my-6 px-4 py-4 text-center`} role="status">
      <p className="text-2xl" aria-hidden>🎉</p>
      <p className="mt-1 font-bold">You&apos;re all caught up</p>
      <p className={`mt-1 text-sm ${sub}`}>
        {d.seen} posts from {d.authors} creators · {fmt(d.likes)} likes · {fmt(d.views)} views
        {d.shorts > 0 ? ` · ${d.shorts} Shorts` : ""}
        {d.topTag ? <> · top tag <button className="font-bold text-[#1d9bf0]" onClick={() => gramGo({ view: "explore", tag: d.topTag! })}>#{d.topTag}</button></> : null}
      </p>
    </div>
  );
}

/** Item 12 — quiet hours calm banner for Home. */
export function QuietBanner() {
  const [s] = useState(() => loadTrioSettings());
  if (!inQuietHours(s)) return null;
  return (
    <div className="mx-3 mt-3 flex items-center gap-2 rounded-2xl bg-[#25123f] px-3.5 py-2.5 text-sm" role="status">
      <Moon className="size-4 shrink-0 text-[#1d9bf0]" />
      <span>Quiet hours are on — Gram is keeping it calm until {minsToTime(s.quietTo)}. Videos won&apos;t autoplay.</span>
    </div>
  );
}

/** Items 16+17 — Explore rails: trending posts + rising creators. */
export function ExploreRails({ rows }: { rows: Post[] }) {
  const trending = useMemo(() => trendingPosts(rows), [rows]);
  const creators = useMemo(() => risingCreators(rows), [rows]);
  const profiles = useApp((s) => s.profiles);
  if (!trending.length && !creators.length) return null;
  return (
    <div className="space-y-4 px-3 pt-2">
      {trending.length >= 3 && (
        <section aria-label="Trending posts">
          <h3 className="mb-2 flex items-center gap-1.5 text-sm font-bold"><TrendingUp className="size-4 text-[#1d9bf0]" /> Trending now</h3>
          <div className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto px-3 pb-1">
            {trending.map((p) => (
              <button key={p.id} onClick={() => gramGo(p.kind === "short" ? { view: "shorts", start: p.id } : { view: "post", id: p.id })} className="relative w-28 shrink-0 overflow-hidden rounded-xl bg-[#1e0f33] text-left">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={mediaUrl(coverPath(p.media[0]))} alt="" className="aspect-square w-full object-cover" />
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-2 pt-6 pb-1.5 text-[11px] font-semibold text-white">
                  ♥ {fmt(p.like_count)} · 👁 {fmt(p.view_count)}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
      {creators.length > 0 && (
        <section aria-label="Rising creators">
          <h3 className="mb-2 flex items-center gap-1.5 text-sm font-bold"><Flame className="size-4 text-[#f91880]" /> Rising creators</h3>
          <div className="space-y-1">
            {creators.map((c) => {
              const prof = profiles[c.authorId];
              return (
                <div key={c.authorId} className="flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-[#1e0f33]">
                  <Avatar userId={c.authorId} size={36} plain />
                  <button className="min-w-0 flex-1 text-left" onClick={() => prof && gramGo({ view: "profile", username: prof.username })}>
                    <span className="block truncate text-sm font-bold">{prof?.display_name || prof?.username || "Creator"}</span>
                    <span className={`block text-xs ${sub}`}>{c.posts} posts · avg {fmt(Math.round(c.avgEngagement))} engagement · {fmt(c.totalViews)} views</span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

/** Item 3 — follow/unfollow the hashtag of the current Explore tag view. */
export function FollowTagButton({ tag }: { tag: string }) {
  const [tags, setTags] = useState(() => loadFollowedTags());
  const on = tags.includes(tag.toLowerCase());
  return (
    <button
      onClick={() => { const next = toggleTag(tags, tag); saveFollowedTags(next); setTags(next); toast(on ? `Unfollowed #${tag}` : `Following #${tag} — its posts float up in your feed`, "success"); }}
      className={on ? "rounded-full border border-[#463070] px-4 py-1.5 text-sm font-bold" : "rounded-full bg-[#f3efff] px-4 py-1.5 text-sm font-bold text-[#170b2a]"}
      aria-pressed={on}
    >
      {on ? "Following" : "Follow tag"}
    </button>
  );
}

/** Items 5–8 — Creator Studio block for the Insights view. */
export function CreatorStudio({ posts }: { posts: PostLite[] }) {
  const perf = useMemo(() => hashtagPerformance(posts), [posts]);
  const day = useMemo(() => bestPostingDay(posts), [posts]);
  const trend = useMemo(() => engagementTrend(posts), [posts]);
  const [goal, setGoal] = useState(() => loadWeeklyGoal());
  const progress = useMemo(() => weeklyGoalProgress(posts, goal), [posts, goal]);
  if (!posts.length) return null;
  return (
    <div className="space-y-5 pb-4">
      <section aria-label="Engagement trend">
        <h3 className="mb-2 flex items-center gap-1.5 text-sm font-bold"><Sparkles className="size-4 text-[#1d9bf0]" /> Last 14 days</h3>
        <div className={`${panel} px-3 py-3`}>
          <svg viewBox="0 0 260 56" className="w-full" role="img" aria-label="Engagement trend sparkline">
            <polyline points={trendPoints(trend)} fill="none" stroke="#1d9bf0" strokeWidth="2" strokeLinejoin="round" />
          </svg>
          <p className={`mt-1 text-xs ${sub}`}>{trend.reduce((s, d) => s + d.posts, 0)} posts · {fmt(trend.reduce((s, d) => s + d.likes, 0))} likes in the window</p>
        </div>
      </section>
      {perf.length > 0 && (
        <section aria-label="Hashtag performance">
          <h3 className="mb-2 flex items-center gap-1.5 text-sm font-bold"><Hash className="size-4 text-[#1d9bf0]" /> Your best hashtags</h3>
          <div className="space-y-1.5">
            {perf.map((t) => (
              <button key={t.tag} onClick={() => gramGo({ view: "explore", tag: t.tag })} className={`flex w-full items-center gap-2 px-3 py-2 text-left ${panel}`}>
                <span className="min-w-0 flex-1 truncate text-sm font-bold">#{t.tag}</span>
                <span className={`text-xs ${sub}`}>{t.count} posts · avg {t.avgLikes} likes · {fmt(t.avgViews)} views</span>
              </button>
            ))}
          </div>
        </section>
      )}
      <section aria-label="Weekly posting goal" className={`${panel} px-3.5 py-3`}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold">Weekly posting goal</h3>
          <label className={`flex items-center gap-1.5 text-xs ${sub}`}>
            Goal
            <input type="number" min={1} max={50} value={goal} onChange={(e) => { const v = Math.max(1, Math.min(50, Number(e.target.value) || 1)); setGoal(v); saveWeeklyGoal(v); }} className="w-14 rounded-lg bg-[#150a24] px-2 py-1 text-center text-sm text-[#f3efff]" aria-label="Posts per week goal" />
          </label>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#150a24]" role="progressbar" aria-valuenow={progress.pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-[#1d9bf0] transition-all" style={{ width: `${progress.pct}%` }} />
        </div>
        <p className={`mt-1.5 text-xs ${sub}`}>
          {progress.count} of {progress.goal} posts this week{progress.remaining > 0 ? ` · ${progress.remaining} to go, ${progress.daysLeft} day${progress.daysLeft === 1 ? "" : "s"} left` : " · goal smashed 🎉"}
          {day ? <> · your crowd loves <b className="text-[#f3efff]">{day.label}s</b> (avg {day.avg} engagement)</> : null}
        </p>
      </section>
    </div>
  );
}

/** Item 1 — "Why am I seeing this?" factor list (PostCard menu). */
export function WhyPost({ post }: { post: Post }) {
  const genre = resolvePostGenre(post);
  const { factors, total } = explainScore(post, { genrePrefs: getGenrePrefs(), now: Date.now() });
  return (
    <div className="border-t border-[#37215c] px-3 py-2">
      <p className="text-xs font-bold tracking-wide text-[#a794c9] uppercase">Why this post? · score {total}</p>
      {factors.length === 0 ? (
        <p className="py-1 text-sm text-sub">It&apos;s recent in the feed you&apos;re browsing.</p>
      ) : (
        <ul className="py-1">
          {factors.map((f) => (
            <li key={f.key} className="flex items-center justify-between gap-2 py-0.5 text-sm">
              <span>{f.label}</span>
              <span className="font-bold text-[#1d9bf0]">+{f.points}</span>
            </li>
          ))}
        </ul>
      )}
      {genre && <p className="pb-1 text-xs text-sub">Genre: {GRAM_GENRES.find((g) => g.id === genre)?.label ?? genre}</p>}
    </div>
  );
}

/** Item 13 — story quick reactions (device-local tally). */
export function StoryReactionBar({ storyId }: { storyId: string }) {
  const [state, setState] = useState<StoryReactionState>(() => loadStoryReactions());
  const mine = state.mine[storyId];
  return (
    <div className="flex items-center gap-1.5" aria-label="React to this story">
      {STORY_REACTIONS.map((e) => {
        const n = state.counts[storyId]?.[e] ?? 0;
        const on = mine === e;
        return (
          <button
            key={e}
            onClick={() => { const next = toggleStoryReaction(state, storyId, e); saveStoryReactions(next); setState(next); }}
            className={`flex items-center gap-1 rounded-full px-2.5 py-1.5 text-sm transition ${on ? "bg-[#1d9bf0] text-white" : "bg-white/10 text-white hover:bg-white/20"}`}
            aria-pressed={on}
            aria-label={`React ${e}`}
          >
            <span aria-hidden>{e}</span>
            {n > 0 && <span className="text-xs font-bold">{n}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Item 15 — Watch Later section for the Saved view. */
export function WatchLaterSection() {
  const [ids] = useState(() => loadWatchLater());
  const [posts, setPosts] = useState<Post[] | null>(null);
  useEffect(() => {
    if (!ids.length) return;
    let live = true;
    void Promise.all(ids.map((id) => getPost(id).catch(() => null))).then((rows) => {
      if (live) setPosts(rows.filter((p): p is Post => !!p));
    });
    return () => { live = false; };
  }, [ids]);
  if (!ids.length) return null;
  return (
    <section aria-label="Watch later" className="px-3 pt-4">
      <h3 className="mb-2 flex items-center gap-1.5 text-sm font-bold"><Bookmark className="size-4 text-[#1d9bf0]" /> Watch later <span className={`text-xs font-normal ${sub}`}>(on this device)</span></h3>
      {!posts ? (
        <p className={`text-sm ${sub}`}>Loading…</p>
      ) : posts.length === 0 ? (
        <p className={`text-sm ${sub}`}>Those Shorts are gone.</p>
      ) : (
        <div className="grid grid-cols-3 gap-0.5">
          {posts.map((p) => (
            <button key={p.id} onClick={() => gramGo({ view: "shorts", start: p.id })} className="relative aspect-[9/16] overflow-hidden rounded-lg bg-[#1e0f33]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={mediaUrl(coverPath(p.media[0]))} alt="" className="h-full w-full object-cover" />
              <span className="absolute bottom-1 left-1 flex items-center gap-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-white"><Eye className="size-3" /> {fmt(p.view_count)}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

/** Items 2, 3, 11, 12 + shorts speed — the Trio settings panel. */
export function TrioSettingsPanel() {
  const [s, setS] = useState<GramTrioSettings>(() => loadTrioSettings());
  const [muted, setMuted] = useState<string[]>(() => loadMutedWords());
  const [tags, setTags] = useState<string[]>(() => loadFollowedTags());
  const [word, setWord] = useState("");
  const [tag, setTag] = useState("");
  const upd = (patch: Partial<GramTrioSettings>) => { const next = { ...s, ...patch }; saveTrioSettings(next); setS(next); };
  const Toggle = ({ k, label, hint }: { k: "contrast" | "bigText" | "reduceMotion" | "hideLikeCounts" | "quietOn"; label: string; hint: string }) => (
    <div className="flex items-center justify-between gap-3 py-2">
      <div className="min-w-0">
        <p className="text-sm font-semibold">{label}</p>
        <p className={`text-xs ${sub}`}>{hint}</p>
      </div>
      <button role="switch" aria-checked={s[k]} aria-label={label} onClick={() => upd({ [k]: !s[k] })} className={`relative h-6.5 w-11.5 shrink-0 rounded-full transition ${s[k] ? "bg-[#1d9bf0]" : "bg-[#37215c]"}`}>
        <span className={`absolute top-0.5 size-5.5 rounded-full bg-white transition-all ${s[k] ? "left-5.5" : "left-0.5"}`} />
      </button>
    </div>
  );
  return (
    <section aria-label="Gram Trio settings" className="mx-4 mb-6 space-y-4">
      <div className={`${panel} px-4 py-3`}>
        <h3 className="flex items-center gap-1.5 text-sm font-bold"><Eye className="size-4 text-[#1d9bf0]" /> Accessibility</h3>
        <Toggle k="contrast" label="High contrast" hint="Stronger text and panel contrast across Gram" />
        <Toggle k="bigText" label="Larger text" hint="Bumps Gram's text size up a step" />
        <Toggle k="reduceMotion" label="Reduce motion" hint="Calms animations in Gram" />
        <Toggle k="hideLikeCounts" label="Hide like counts" hint="Hides like numbers in the feed and on profile grids — liking still works. This device only." />
      </div>
      <div className={`${panel} px-4 py-3`}>
        <h3 className="flex items-center gap-1.5 text-sm font-bold"><Moon className="size-4 text-[#1d9bf0]" /> Quiet hours</h3>
        <Toggle k="quietOn" label="Quiet hours" hint="A calm banner and no autoplay while they're on" />
        {s.quietOn && (
          <div className="flex items-center gap-2 pb-1 text-sm">
            <label>From <input type="time" value={minsToTime(s.quietFrom)} onChange={(e) => { const m = timeToMins(e.target.value); if (m !== null) upd({ quietFrom: m }); }} className="rounded-lg bg-[#150a24] px-2 py-1" /></label>
            <label>to <input type="time" value={minsToTime(s.quietTo)} onChange={(e) => { const m = timeToMins(e.target.value); if (m !== null) upd({ quietTo: m }); }} className="rounded-lg bg-[#150a24] px-2 py-1" /></label>
          </div>
        )}
        <div className="flex items-center justify-between gap-3 py-2">
          <div>
            <p className="text-sm font-semibold">Shorts playback speed</p>
            <p className={`text-xs ${sub}`}>The speed button in Shorts starts here</p>
          </div>
          <div className="flex gap-1" role="group" aria-label="Shorts playback speed">
            {[0.5, 1, 1.5, 2].map((v) => (
              <button key={v} onClick={() => upd({ speed: v })} aria-pressed={s.speed === v} className={`rounded-full px-2.5 py-1 text-xs font-bold ${s.speed === v ? "bg-[#1d9bf0] text-white" : "bg-[#150a24] text-[#a794c9]"}`}>{v}×</button>
            ))}
          </div>
        </div>
      </div>
      <div className={`${panel} px-4 py-3`}>
        <h3 className="text-sm font-bold">Muted words <span className={`font-normal ${sub}`}>(on this device)</span></h3>
        <p className={`mt-0.5 text-xs ${sub}`}>Posts whose captions contain these words never reach your feed.</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {muted.map((w) => (
            <button key={w} onClick={() => { const next = muted.filter((x) => x !== w); saveMutedWords(next); setMuted(next); }} className="flex items-center gap-1 rounded-full bg-[#150a24] px-2.5 py-1 text-xs font-semibold" aria-label={`Unmute ${w}`}>
              {w} <X className="size-3" />
            </button>
          ))}
        </div>
        <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); const v = word.replace(/^#+/, "").trim().toLowerCase(); if (!v || muted.includes(v)) return; const next = [v, ...muted].slice(0, 50); saveMutedWords(next); setMuted(next); setWord(""); }}>
          <input value={word} onChange={(e) => setWord(e.target.value)} placeholder="Add a word or #tag" className="min-w-0 flex-1 rounded-full bg-[#150a24] px-3 py-1.5 text-sm outline-none placeholder:text-[#7e6fa3]" aria-label="Muted word" />
          <button className="grid size-8 shrink-0 place-items-center rounded-full bg-[#1d9bf0] text-white" aria-label="Add muted word"><Plus className="size-4" /></button>
        </form>
      </div>
      <div className={`${panel} px-4 py-3`}>
        <h3 className="text-sm font-bold">Followed hashtags <span className={`font-normal ${sub}`}>(on this device)</span></h3>
        <p className={`mt-0.5 text-xs ${sub}`}>Posts carrying these tags float to the top of For You.</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {tags.map((t) => (
            <button key={t} onClick={() => { const next = toggleTag(tags, t); saveFollowedTags(next); setTags(next); }} className="flex items-center gap-1 rounded-full bg-[#150a24] px-2.5 py-1 text-xs font-semibold" aria-label={`Unfollow #${t}`}>
              #{t} <X className="size-3" />
            </button>
          ))}
        </div>
        <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (!tag.trim()) return; const next = toggleTag(tags, tag); saveFollowedTags(next); setTags(next); setTag(""); }}>
          <input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="Add a #tag to follow" className="min-w-0 flex-1 rounded-full bg-[#150a24] px-3 py-1.5 text-sm outline-none placeholder:text-[#7e6fa3]" aria-label="Followed hashtag" />
          <button className="grid size-8 shrink-0 place-items-center rounded-full bg-[#1d9bf0] text-white" aria-label="Add followed hashtag"><Plus className="size-4" /></button>
        </form>
      </div>
    </section>
  );
}

/** Items 9+10 — caption assistant: health meter, hashtag suggestions, templates. */
export function CaptionAssistant({ caption, onInsert }: { caption: string; onInsert: (text: string) => void }) {
  const health = captionHealth(caption);
  const suggestions = useMemo(() => suggestHashtags(caption, ["nexus", "newmusic", "producerlife", "studiolife"]), [caption]);
  const [templates, setTemplates] = useState(() => loadTemplates());
  const [name, setName] = useState("");
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-sub" aria-label="Caption stats">
        <span>{health.chars}/2200 characters</span>
        <span>{health.words} words</span>
        <span>{health.tags} hashtags</span>
        <span>{health.mentions} mentions</span>
        {health.chars > 2000 && <span className="font-bold text-[#f91880]">Nearly at the limit</span>}
      </div>
      {suggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-sub">Suggested:</span>
          {suggestions.map((t) => (
            <button key={t} type="button" onClick={() => onInsert(` #${t}`)} className="rounded-full border border-[#463070] px-2.5 py-1 text-xs font-semibold hover:bg-[#1e0f33]">#{t}</button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="flex items-center gap-1 text-xs font-semibold text-sub"><Bookmark className="size-3.5" /> Templates:</span>
        {templates.map((t) => (
          <span key={t.id} className="flex items-center overflow-hidden rounded-full border border-[#463070]">
            <button type="button" onClick={() => onInsert(t.text)} className="px-2.5 py-1 text-xs font-semibold hover:bg-[#1e0f33]">{t.name}</button>
            <button type="button" aria-label={`Delete template ${t.name}`} onClick={() => { const next = templates.filter((x) => x.id !== t.id); saveTemplates(next); setTemplates(next); }} className="px-1.5 py-1 hover:bg-[#1e0f33]"><Trash2 className="size-3" /></button>
          </span>
        ))}
        {caption.trim() && (
          <span className="flex items-center gap-1">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Template name" className="w-28 rounded-full bg-[#150a24] px-2.5 py-1 text-xs outline-none" aria-label="Template name" />
            <button type="button" onClick={() => { if (!caption.trim()) return; const next = upsertTemplate(templates, { id: `tpl-${Date.now()}`, name: name.trim() || "Template", text: caption, updatedAt: Date.now() }); saveTemplates(next); setTemplates(next); setName(""); toast("Caption template saved", "success"); }} className="flex items-center gap-1 rounded-full bg-[#1d9bf0] px-2.5 py-1 text-xs font-bold text-white"><Check className="size-3" /> Save caption</button>
          </span>
        )}
      </div>
      <p className="flex flex-wrap items-center gap-3 text-xs text-sub">
        <span className="flex items-center gap-1"><Heart className="size-3.5" /> Posts with 3–5 hashtags tend to travel furthest</span>
        <span className="flex items-center gap-1"><MessageCircle className="size-3.5" /> Questions in captions invite replies</span>
      </p>
    </div>
  );
}
