"use client";

// NexusGram Plus (1.54.0): the device-local Gram toolkit — collections, drafts,
// scheduled posts, watch/search history, feed training, display settings,
// profile links, story sticker presets and extra creator analytics. Mounted
// under Stats (Insights). Everything here is stored on this device only and
// says so; server-backed Gram data (posts, saves, insights) is read live.
import { useEffect, useState } from "react";
import { toast } from "@/store/app";
import { cn } from "@/lib/utils";
import { gramGo, myCreatorInsights, useGram } from "@/lib/gram";
import {
  STICKER_LABEL,
  bestPostingHour,
  dueScheduled,
  engagementRate,
  followerMilestones,
  loadCollections,
  loadDrafts,
  loadGramSettings,
  loadNotInterested,
  loadProfileLinks,
  loadScheduled,
  loadSearchHistory,
  loadStickerPresets,
  loadVotes,
  loadWatchHistory,
  saveCollections,
  saveDrafts,
  saveGramSettings,
  saveNotInterested,
  saveProfileLinks,
  saveScheduled,
  saveSearchHistory,
  saveStickerPresets,
  saveVotes,
  saveWatchHistory,
  tallyPoll,
  trendingTags,
  type Collection,
  type GramSettings,
  type ProfileLink,
  type ScheduledPost,
  type StickerKind,
  type StickerPreset,
} from "@/lib/gramPlus";

const inputCls = "w-full rounded-lg bg-[#25123f] px-2.5 py-1.5 text-sm text-[#f3efff] outline-none placeholder:text-[#7e6fa3]";
const btnCls = "rounded-full bg-[#25123f] px-3 py-1.5 text-xs font-bold text-[#f3efff] transition hover:bg-[#37215c]";
const sectionTitle = "text-[11px] font-bold tracking-wider text-[#a794c9] uppercase";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mx-3 mt-4 rounded-2xl border border-[#37215c] bg-[#1a0c2c] p-3.5">
      <h3 className={sectionTitle}>{title}</h3>
      <div className="mt-2.5">{children}</div>
    </section>
  );
}

export default function GramPlus() {
  const [collections, setCollections] = useState<Collection[]>(() => loadCollections());
  const [newCol, setNewCol] = useState("");
  const [drafts, setDrafts] = useState(() => loadDrafts());
  const [scheduled, setScheduled] = useState<ScheduledPost[]>(() => loadScheduled());
  const [schedCaption, setSchedCaption] = useState("");
  const [schedAt, setSchedAt] = useState("");
  const [watch, setWatch] = useState(() => loadWatchHistory());
  const [searches, setSearches] = useState(() => loadSearchHistory());
  const [ni, setNi] = useState(() => loadNotInterested());
  const [settings, setSettings] = useState<GramSettings>(() => loadGramSettings());
  const [links, setLinks] = useState<ProfileLink[]>(() => loadProfileLinks());
  const [linkLabel, setLinkLabel] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [stickers, setStickers] = useState<StickerPreset[]>(() => loadStickerPresets());
  const [stkKind, setStkKind] = useState<StickerKind>("poll");
  const [stkText, setStkText] = useState("");
  const [votes, setVotes] = useState(() => loadVotes());
  const [insights, setInsights] = useState<Awaited<ReturnType<typeof myCreatorInsights>> | null>(null);

  useEffect(() => {
    void myCreatorInsights().then(setInsights).catch(() => setInsights(null));
  }, []);

  const updSettings = (patch: Partial<GramSettings>) => {
    setSettings((cur) => {
      const next = { ...cur, ...patch };
      saveGramSettings(next);
      return next;
    });
  };

  const due = dueScheduled(scheduled, Date.now());
  const bestHour = insights ? bestPostingHour(insights.posts) : null;
  const milestone = insights ? followerMilestones(insights.totals.likes) : null;
  const trends = insights ? trendingTags(insights.posts) : [];

  return (
    <div className="pb-10">
      <p className="mx-3 mt-4 text-xs leading-relaxed text-[#a794c9]">
        <span className="font-bold text-[#f3efff]">Gram Plus tools</span> — collections, drafts, scheduling, history and display settings live on this device; your posts, saves and stats come from your account.
      </p>

      <Section title="📁 Save collections (on this device)">
        {collections.length === 0 && <p className="text-sm text-[#a794c9]">No collections yet. Create one, then use “Save to collection” on any post.</p>}
        <ul className="space-y-1.5">
          {collections.map((c) => (
            <li key={c.id} className="flex items-center gap-2 rounded-xl bg-[#1e0f33] px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate font-semibold">{c.name}</span>
              <span className="text-xs text-[#a794c9]">{c.postIds.length} posts</span>
              <button
                type="button"
                className="text-xs font-bold text-sky-300"
                onClick={() => {
                  const name = prompt("Rename collection", c.name)?.trim();
                  if (!name) return;
                  const next = collections.map((x) => (x.id === c.id ? { ...x, name: name.slice(0, 40) } : x));
                  saveCollections(next);
                  setCollections(next);
                }}
              >
                Rename
              </button>
              <button
                type="button"
                className="text-xs font-bold text-rose-300"
                onClick={() => {
                  const next = collections.filter((x) => x.id !== c.id);
                  saveCollections(next);
                  setCollections(next);
                }}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex gap-2">
          <input value={newCol} onChange={(e) => setNewCol(e.target.value)} placeholder="New collection name" className={inputCls} maxLength={40} />
          <button
            type="button"
            className={btnCls}
            onClick={() => {
              const name = newCol.trim();
              if (!name) return;
              const next = [{ id: `col-${Date.now()}`, name, postIds: [], createdAt: Date.now() }, ...collections];
              saveCollections(next);
              setCollections(next);
              setNewCol("");
            }}
          >
            Create
          </button>
        </div>
      </Section>

      <Section title="📝 Caption drafts (on this device)">
        {drafts.length === 0 ? (
          <p className="text-sm text-[#a794c9]">Drafts you save from the Create screen appear here.</p>
        ) : (
          <ul className="space-y-1.5">
            {drafts.map((d) => (
              <li key={d.id} className="rounded-xl bg-[#1e0f33] px-3 py-2 text-sm">
                <span className="line-clamp-2">{d.caption || <em className="text-[#a794c9]">(empty caption)</em>}</span>
                <span className="mt-1 flex gap-3 text-xs font-bold">
                  <button
                    type="button"
                    className="text-sky-300"
                    onClick={() => {
                      void navigator.clipboard?.writeText(d.caption).catch(() => {});
                      useGram.setState({ create: d.kind, remixOf: null });
                      toast("Caption copied — paste it in Create", "info");
                    }}
                  >
                    Use in Create
                  </button>
                  <button
                    type="button"
                    className="text-rose-300"
                    onClick={() => {
                      const next = drafts.filter((x) => x.id !== d.id);
                      saveDrafts(next);
                      setDrafts(next);
                    }}
                  >
                    Delete
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="⏰ Scheduled posts (reminder queue)">
        {due.length > 0 && (
          <p className="mb-2 rounded-lg bg-amber-400/15 px-2.5 py-1.5 text-xs font-bold text-amber-200">
            {due.length} scheduled post{due.length > 1 ? "s are" : " is"} due — tap “Post now” on each to finish it in Create.
          </p>
        )}
        <ul className="space-y-1.5">
          {scheduled.map((s) => (
            <li key={s.id} className="flex items-center gap-2 rounded-xl bg-[#1e0f33] px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{s.caption || "(no caption)"}</span>
                <span className="block text-xs text-[#a794c9]">{new Date(s.at).toLocaleString()} {s.at <= Date.now() ? "· due" : ""}</span>
              </span>
              <button
                type="button"
                className="text-xs font-bold text-sky-300"
                onClick={() => {
                  void navigator.clipboard?.writeText(s.caption).catch(() => {});
                  const next = scheduled.filter((x) => x.id !== s.id);
                  saveScheduled(next);
                  setScheduled(next);
                  useGram.setState({ create: "post", remixOf: null });
                  toast("Caption copied — add your media and post", "info");
                }}
              >
                Post now
              </button>
              <button
                type="button"
                className="text-xs font-bold text-rose-300"
                onClick={() => {
                  const next = scheduled.filter((x) => x.id !== s.id);
                  saveScheduled(next);
                  setScheduled(next);
                }}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-2 space-y-2">
          <input value={schedCaption} onChange={(e) => setSchedCaption(e.target.value)} placeholder="Caption for the scheduled post" className={inputCls} maxLength={2200} />
          <div className="flex gap-2">
            <input type="datetime-local" value={schedAt} onChange={(e) => setSchedAt(e.target.value)} className={cn(inputCls, "[color-scheme:dark]")} aria-label="Schedule time" />
            <button
              type="button"
              className={btnCls}
              disabled={!schedAt}
              onClick={() => {
                const at = new Date(schedAt).getTime();
                if (!Number.isFinite(at)) return;
                const next = [...scheduled, { id: `sched-${Date.now()}`, caption: schedCaption, at, mediaNote: "" }];
                saveScheduled(next);
                setScheduled(next);
                setSchedCaption("");
                setSchedAt("");
                toast("Scheduled — Gram will remind you here when it's due", "success");
              }}
            >
              Schedule
            </button>
          </div>
          <p className="text-[11px] text-[#7e6fa3]">Honest note: Nexus can't post while the app is closed, so this is a due-reminder queue — one tap finishes the post.</p>
        </div>
      </Section>

      <Section title="🎬 Shorts watch history (on this device)">
        {watch.length === 0 ? (
          <p className="text-sm text-[#a794c9]">Shorts you watch will be listed here.</p>
        ) : (
          <>
            <ul className="space-y-1">
              {watch.slice(0, 12).map((w) => (
                <li key={w.id}>
                  <button type="button" onClick={() => gramGo({ view: "shorts", start: w.id })} className="w-full truncate rounded-lg bg-[#1e0f33] px-3 py-2 text-left text-sm hover:bg-[#25123f]">
                    <span className="font-semibold">@{w.author || "…"}</span> <span className="text-[#a794c9]">{w.caption}</span>
                  </button>
                </li>
              ))}
            </ul>
            <span className="mt-2 flex gap-2">
              <button type="button" className={btnCls} onClick={() => gramGo({ view: "shorts", start: watch[0]?.id })}>
                ▶ Resume Shorts
              </button>
              <button
                type="button"
                className={btnCls}
                onClick={() => {
                  saveWatchHistory([]);
                  setWatch([]);
                }}
              >
                Clear history
              </button>
            </span>
          </>
        )}
      </Section>

      <Section title="🔎 Explore search history (on this device)">
        {searches.length === 0 ? (
          <p className="text-sm text-[#a794c9]">Searches from Explore are remembered here.</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {searches.map((s) => (
              <button key={s} type="button" onClick={() => gramGo({ view: "explore", tag: s.replace(/^#/, "") })} className="rounded-full bg-[#25123f] px-3 py-1 text-xs font-bold">
                {s}
              </button>
            ))}
            <button
              type="button"
              className="rounded-full bg-rose-500/20 px-3 py-1 text-xs font-bold text-rose-200"
              onClick={() => {
                saveSearchHistory([]);
                setSearches([]);
              }}
            >
              Clear
            </button>
          </div>
        )}
        {trends.length > 0 && (
          <p className="mt-2.5 text-xs text-[#a794c9]">
            Trending in your posts: {trends.map((t) => `#${t.tag} (${t.count}`).join(" · ")}
          </p>
        )}
      </Section>

      <Section title="🚫 Feed training">
        <p className="text-sm text-[#a794c9]">
          Hidden posts: <b>{ni.postIds.length}</b> · muted authors: <b>{ni.authors.length}</b> · muted tags: <b>{ni.tags.length}</b>. Use “Not interested” on a post to train this.
        </p>
        {(ni.postIds.length > 0 || ni.authors.length > 0 || ni.tags.length > 0) && (
          <button
            type="button"
            className={cn(btnCls, "mt-2")}
            onClick={() => {
              const empty = { postIds: [], authors: [], tags: [] };
              saveNotInterested(empty);
              setNi(empty);
              toast("Feed training reset", "success");
            }}
          >
            Reset training
          </button>
        )}
      </Section>

      <Section title="🎛️ Gram display settings">
        <div className="grid grid-cols-2 gap-2 text-xs font-semibold text-[#a794c9]">
          <label className="flex items-center justify-between gap-2 rounded-lg bg-[#1e0f33] px-2.5 py-2">
            Feed density
            <select value={settings.density} onChange={(e) => updSettings({ density: e.target.value as GramSettings["density"] })} className="rounded-md bg-[#25123f] px-1.5 py-1 text-[#f3efff] outline-none" aria-label="Feed density">
              <option value="comfortable">Comfortable</option>
              <option value="compact">Compact</option>
            </select>
          </label>
          <label className="flex items-center justify-between gap-2 rounded-lg bg-[#1e0f33] px-2.5 py-2">
            Video autoplay
            <select value={settings.autoplay} onChange={(e) => updSettings({ autoplay: e.target.value as GramSettings["autoplay"] })} className="rounded-md bg-[#25123f] px-1.5 py-1 text-[#f3efff] outline-none" aria-label="Video autoplay">
              <option value="always">Always</option>
              <option value="wifi">Muted first</option>
              <option value="never">Tap to play</option>
            </select>
          </label>
          <button type="button" onClick={() => updSettings({ loopShorts: !settings.loopShorts })} aria-pressed={settings.loopShorts} className={cn("rounded-lg px-2.5 py-2 text-left", settings.loopShorts ? "bg-[#1d9bf0]/15 font-bold text-[#1d9bf0]" : "bg-[#1e0f33]")}>
            🔁 Loop Shorts {settings.loopShorts ? "on" : "off"}
          </button>
          <label className="flex items-center gap-2 rounded-lg bg-[#1e0f33] px-2.5 py-2">
            Shorts volume
            <input type="range" min={0} max={100} value={Math.round(settings.shortsVolume * 100)} onChange={(e) => updSettings({ shortsVolume: Number(e.target.value) / 100 })} className="min-w-0 flex-1" aria-label="Shorts volume" />
          </label>
        </div>
      </Section>

      <Section title="🔗 Quick links (personal bookmarks, this device)">
        <ul className="space-y-1.5">
          {links.map((l, i) => (
            <li key={i} className="flex items-center gap-2 rounded-xl bg-[#1e0f33] px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate">
                <b>{l.label}</b> <span className="text-[#a794c9]">{l.url}</span>
              </span>
              <button
                type="button"
                className="text-xs font-bold text-rose-300"
                onClick={() => {
                  const next = links.filter((_, x) => x !== i);
                  saveProfileLinks(next);
                  setLinks(next);
                }}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex gap-2">
          <input value={linkLabel} onChange={(e) => setLinkLabel(e.target.value)} placeholder="Label" className={inputCls} maxLength={30} />
          <input value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://…" className={inputCls} maxLength={200} />
          <button
            type="button"
            className={btnCls}
            onClick={() => {
              if (!/^https?:\/\//i.test(linkUrl.trim())) return toast("Links must start with https://", "error");
              const next = [...links, { label: linkLabel.trim() || linkUrl.trim(), url: linkUrl.trim() }].slice(0, 5);
              saveProfileLinks(next);
              setLinks(next);
              setLinkLabel("");
              setLinkUrl("");
            }}
          >
            Add
          </button>
        </div>
      </Section>

      <Section title="✨ Story sticker presets (on this device)">
        <ul className="space-y-1.5">
          {stickers.map((s) => (
            <li key={s.id} className="rounded-xl bg-[#1e0f33] px-3 py-2 text-sm">
              <span className="font-bold">{STICKER_LABEL[s.kind]}</span> <span className="text-[#f3efff]">{s.text}</span>
              {s.kind === "poll" && s.options.length > 0 && (
                <span className="mt-1.5 flex flex-wrap gap-1.5">
                  {s.options.map((o) => (
                    <button
                      key={o}
                      type="button"
                      className="rounded-full bg-[#25123f] px-2.5 py-1 text-xs font-bold"
                      onClick={() => {
                        const next = { ...votes, [s.id]: tallyPoll(votes[s.id] ?? {}, o) };
                        saveVotes(next);
                        setVotes(next);
                      }}
                    >
                      {o} · {votes[s.id]?.[o] ?? 0}
                    </button>
                  ))}
                </span>
              )}
              <button
                type="button"
                className="ml-2 text-xs font-bold text-rose-300"
                onClick={() => {
                  const next = stickers.filter((x) => x.id !== s.id);
                  saveStickerPresets(next);
                  setStickers(next);
                }}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex flex-wrap gap-2">
          <select value={stkKind} onChange={(e) => setStkKind(e.target.value as StickerKind)} className="rounded-lg bg-[#25123f] px-2 py-1.5 text-sm text-[#f3efff] outline-none" aria-label="Sticker kind">
            {(Object.keys(STICKER_LABEL) as StickerKind[]).map((k) => (
              <option key={k} value={k}>{STICKER_LABEL[k]}</option>
            ))}
          </select>
          <input value={stkText} onChange={(e) => setStkText(e.target.value)} placeholder={stkKind === "poll" ? "Question — options comma separated after |" : "Sticker text"} className={inputCls} maxLength={120} />
          <button
            type="button"
            className={btnCls}
            onClick={() => {
              const [text, opts] = stkText.split("|").map((x) => x.trim());
              if (!text) return;
              const preset: StickerPreset = {
                id: `stk-${Date.now()}`,
                kind: stkKind,
                text,
                options: stkKind === "poll" ? (opts ?? "Yes,No").split(",").map((o) => o.trim()).filter(Boolean).slice(0, 4) : [],
              };
              const next = [preset, ...stickers];
              saveStickerPresets(next);
              setStickers(next);
              setStkText("");
            }}
          >
            Save preset
          </button>
        </div>
        <p className="mt-1.5 text-[11px] text-[#7e6fa3]">Presets are reusable sticker texts for your stories; poll votes above are a local preview tally on this device.</p>
      </Section>

      <Section title="💾 Gram Plus data (this device)">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={btnCls}
            onClick={() => {
              const dump = {
                collections: loadCollections(),
                drafts: loadDrafts(),
                scheduled: loadScheduled(),
                watch: loadWatchHistory(),
                searches: loadSearchHistory(),
                settings: loadGramSettings(),
                links: loadProfileLinks(),
                stickers: loadStickerPresets(),
              };
              void navigator.clipboard?.writeText(JSON.stringify(dump, null, 2)).then(() => toast("Gram Plus data copied as JSON", "success")).catch(() => toast("Couldn't copy", "error"));
            }}
          >
            Export as JSON
          </button>
          <button
            type="button"
            className={btnCls}
            onClick={() => {
              if (!confirm("Clear all Gram Plus data on this device? Collections, drafts, schedules and history will be removed.")) return;
              saveCollections([]);
              saveDrafts([]);
              saveScheduled([]);
              saveWatchHistory([]);
              saveSearchHistory([]);
              saveProfileLinks([]);
              saveStickerPresets([]);
              saveNotInterested({ postIds: [], authors: [], tags: [] });
              setCollections([]);
              setDrafts([]);
              setScheduled([]);
              setWatch([]);
              setSearches([]);
              setLinks([]);
              setStickers([]);
              setNi({ postIds: [], authors: [], tags: [] });
              toast("Gram Plus data cleared", "success");
            }}
          >
            Clear all Gram Plus data
          </button>
        </div>
      </Section>

      {insights && (
        <Section title="📈 Creator extras (your account)">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-[#1e0f33] py-2.5">
              <div className="text-lg font-extrabold">{insights.totals.likes.toLocaleString()}</div>
              <div className="text-[10px] tracking-wider text-[#a794c9] uppercase">Likes</div>
            </div>
            <div className="rounded-xl bg-[#1e0f33] py-2.5">
              <div className="text-lg font-extrabold">{insights.totals.views.toLocaleString()}</div>
              <div className="text-[10px] tracking-wider text-[#a794c9] uppercase">Views</div>
            </div>
            <div className="rounded-xl bg-[#1e0f33] py-2.5">
              <div className="text-lg font-extrabold">{insights.saves.toLocaleString()}</div>
              <div className="text-[10px] tracking-wider text-[#a794c9] uppercase">Saves</div>
            </div>
          </div>
          {milestone && (
            <div className="mt-2.5">
              <div className="flex justify-between text-xs font-semibold text-[#a794c9]">
                <span>Next like milestone: {milestone.next.toLocaleString()}</span>
                <span>{milestone.pct}%</span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-[#25123f]">
                <div className="h-full rounded-full bg-gradient-to-r from-fuchsia-400 to-sky-400" style={{ width: `${milestone.pct}%` }} />
              </div>
            </div>
          )}
          {bestHour && <p className="mt-2 text-xs text-[#a794c9]">Your best posting hour looks like <b className="text-[#f3efff]">{String(bestHour.hour).padStart(2, "0")}:00</b> (avg {bestHour.avgLikes} likes).</p>}
          {insights.top.length > 0 && (
            <ul className="mt-2 space-y-1">
              {insights.top.slice(0, 5).map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => gramGo({ view: "post", id: p.id })} className="w-full rounded-lg bg-[#1e0f33] px-3 py-2 text-left text-xs hover:bg-[#25123f]">
                    <span className="font-bold">{p.like_count} likes</span> · {p.view_count} views · {p.comment_count} comments · engagement {engagementRate(p)}% — <span className="text-[#a794c9]">{p.caption?.slice(0, 60) || "(no caption)"}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}
    </div>
  );
}
