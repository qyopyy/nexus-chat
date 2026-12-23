"use client";

/**
 * Creator slate part 2 (2026-12-23) — Pre-save Page Builder, Setlist Flow
 * and the Beat Tag Placer. See CreatorSlate.tsx for the first two tools.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarClock, ListMusic, Plus, Trash2, Volume2, Wand2 } from "lucide-react";
import AppFrame from "./AppFrame";
import { toast } from "@/store/app";
import { cn } from "@/lib/utils";
import { saveBlob } from "@/lib/saveFile";
import {
  PRESAVE_PLATFORMS,
  countdownTo,
  emptyPresave,
  loadPresaves,
  presaveHtml,
  presaveShareText,
  savePresaves,
  validatePresave,
  type PresavePage,
} from "@/lib/presavePage";
import {
  emptySetlist,
  emptyTrack,
  loadSetlists,
  saveSetlists,
  scoreTransition,
  setStats,
  setlistToText,
  type Setlist,
  type SetTrack,
} from "@/lib/setlistFlow";
import { DEFAULT_TAG_PLAN, renderTaggedWav, tagCueSheet, tagPlacements, type TagPlan } from "@/lib/beatTag";

type P = { onBack: () => void; mobile?: boolean };
const box = "rounded-2xl bg-side p-4 sm:p-5";
const field = "w-full rounded-xl bg-black/25 px-3 py-2.5 text-base outline-none focus:ring-2 focus:ring-accent/60";
const smallField = "rounded-lg bg-black/25 px-2 py-1.5 text-sm outline-none focus:ring-2 focus:ring-accent/60";
const btn = "rounded-xl bg-accent px-3.5 py-2 text-sm font-semibold text-white active:opacity-80 disabled:opacity-40";
const btnGhost = "rounded-xl bg-black/25 px-3.5 py-2 text-sm font-semibold text-sub hover:text-white active:opacity-80 disabled:opacity-40";

function download(text: string, name: string, type = "text/plain") {
  void saveBlob(new Blob([text], { type }), name);
}

/* ───────────────────────── 3 · Pre-save Page Builder ───────────────────────── */

export function PresaveBuilder({ onBack, mobile }: P) {
  const [pages, setPages] = useState<PresavePage[]>([]);
  const [curId, setCurId] = useState("");
  const [, setTick] = useState(0);
  useEffect(() => {
    const loaded = loadPresaves();
    const all = loaded.length ? loaded : [emptyPresave()];
    setPages(all);
    setCurId(all[0].id);
    const t = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const page = pages.find((p) => p.id === curId) ?? pages[0];
  const update = (next: PresavePage) => {
    const all = pages.map((p) => (p.id === next.id ? { ...next, updatedAt: Date.now() } : p));
    setPages(all);
    savePresaves(all);
  };
  if (!page) return null;
  const cd = countdownTo(page.releaseAt);
  const issues = validatePresave(page);
  const cell = (n: number, l: string) => (
    <div className="w-16 rounded-xl bg-black/30 py-2 text-center">
      <div className="text-2xl font-extrabold tabular-nums" style={{ color: page.accent }}>
        {String(n).padStart(2, "0")}
      </div>
      <div className="text-[10px] font-bold tracking-widest text-sub uppercase">{l}</div>
    </div>
  );
  return (
    <AppFrame title="Pre-save Page Builder" Icon={CalendarClock} iconClass="text-[#e63946]" mobile={mobile} onBack={onBack} wide>
      <div className={cn(box, "flex flex-wrap items-center gap-2")}>
        <span className="text-sm font-semibold text-sub">Pages</span>
        <select value={page.id} onChange={(e) => setCurId(e.target.value)} className={cn(smallField, "min-w-0 flex-1")}>
          {pages.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title || "Untitled"} · {new Date(p.updatedAt).toLocaleDateString()}
            </option>
          ))}
        </select>
        <button
          className={btnGhost}
          onClick={() => {
            const p = emptyPresave();
            const all = [p, ...pages];
            setPages(all);
            savePresaves(all);
            setCurId(p.id);
          }}
        >
          <Plus className="mr-1 inline size-4" /> New
        </button>
        <button
          className={btnGhost}
          onClick={() => {
            const all = pages.filter((p) => p.id !== page.id);
            const next = all.length ? all : [emptyPresave()];
            setPages(next);
            savePresaves(next);
            setCurId(next[0].id);
          }}
          aria-label="Delete page"
        >
          <Trash2 className="size-4" />
        </button>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className={cn(box, "space-y-3")}>
          <label className="block text-sm font-semibold text-sub">
            Release title
            <input value={page.title} onChange={(e) => update({ ...page, title: e.target.value })} className={cn(field, "mt-1")} placeholder="Midnight Drive" />
          </label>
          <label className="block text-sm font-semibold text-sub">
            Artist
            <input value={page.artist} onChange={(e) => update({ ...page, artist: e.target.value })} className={cn(field, "mt-1")} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm font-semibold text-sub">
              Release at
              <input type="datetime-local" value={page.releaseAt} onChange={(e) => update({ ...page, releaseAt: e.target.value })} className={cn(field, "mt-1")} />
            </label>
            <label className="block text-sm font-semibold text-sub">
              Artwork emoji / accent
              <span className="mt-1 flex gap-2">
                <input value={page.emoji} onChange={(e) => update({ ...page, emoji: e.target.value.slice(0, 4) })} className={cn(field, "w-16 text-center")} />
                <input type="color" value={page.accent} onChange={(e) => update({ ...page, accent: e.target.value })} className="h-11 w-full rounded-xl bg-black/25 p-1" />
              </span>
            </label>
          </div>
          <label className="block text-sm font-semibold text-sub">
            Blurb
            <textarea value={page.blurb} onChange={(e) => update({ ...page, blurb: e.target.value })} rows={2} className={cn(field, "mt-1")} placeholder="The new single — pre-save it now." />
          </label>
          <div>
            <div className="mb-2 flex items-center gap-2">
              <span className="text-sm font-semibold text-sub">Smart links</span>
              <button
                className={cn(btnGhost, "ml-auto")}
                onClick={() => update({ ...page, links: [...page.links, { platform: "Other", url: "" }] })}
              >
                <Plus className="mr-1 inline size-4" /> Link
              </button>
            </div>
            <div className="space-y-2">
              {page.links.map((l, i) => (
                <div key={i} className="flex gap-2">
                  <select
                    value={l.platform}
                    onChange={(e) => update({ ...page, links: page.links.map((x, j) => (j === i ? { ...x, platform: e.target.value } : x)) })}
                    className={smallField}
                  >
                    {PRESAVE_PLATFORMS.map((pf) => (
                      <option key={pf}>{pf}</option>
                    ))}
                  </select>
                  <input
                    value={l.url}
                    onChange={(e) => update({ ...page, links: page.links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)) })}
                    placeholder="https://…"
                    className={cn(smallField, "min-w-0 flex-1")}
                  />
                  <button onClick={() => update({ ...page, links: page.links.filter((_, j) => j !== i) })} className="grid size-8 shrink-0 place-items-center rounded-full text-sub hover:bg-black/25" aria-label="Remove link">
                    <Trash2 className="size-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
          {issues.length > 0 && (
            <ul className="space-y-1 text-sm text-dnd">
              {issues.map((i, ix) => (
                <li key={ix}>• {i}</li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            <button className={btn} onClick={() => download(presaveHtml(page), `${page.title || "presave"}.html`, "text/html")}>
              Download page (.html)
            </button>
            <button
              className={btnGhost}
              onClick={() => {
                void navigator.clipboard?.writeText(presaveShareText(page));
                toast("Share text copied", "success");
              }}
            >
              Copy share text
            </button>
          </div>
          <p className="text-xs text-sub">The HTML file is fully self-contained — host it anywhere (or send it to your link-in-bio) and the countdown ticks live.</p>
        </div>
        <div className={cn(box, "flex flex-col items-center justify-center text-center")}>
          <div className="text-7xl">{page.emoji || "💿"}</div>
          <div className="mt-3 text-2xl font-extrabold">{page.title || "Untitled"}</div>
          <div className="text-sub">{page.artist || "Artist"}</div>
          {page.blurb && <p className="mt-2 max-w-sm text-sm text-sub">{page.blurb}</p>}
          {cd.past ? (
            <div className="mt-5 text-xl font-extrabold" style={{ color: page.accent }}>
              OUT NOW
            </div>
          ) : (
            <div className="mt-5 flex gap-2">
              {cell(cd.days, "days")}
              {cell(cd.hours, "hrs")}
              {cell(cd.minutes, "min")}
              {cell(cd.seconds, "sec")}
            </div>
          )}
          <div className="mt-5 w-full max-w-xs space-y-2">
            {page.links
              .filter((l) => l.url.trim())
              .map((l, i) => (
                <div key={i} className="rounded-full py-2.5 font-bold text-white" style={{ background: page.accent }}>
                  {l.platform} — Pre-save
                </div>
              ))}
          </div>
        </div>
      </div>
    </AppFrame>
  );
}

/* ───────────────────────── 4 · Setlist Flow ───────────────────────── */

export function SetlistFlow({ onBack, mobile }: P) {
  const [lists, setLists] = useState<Setlist[]>([]);
  const [curId, setCurId] = useState("");
  useEffect(() => {
    const loaded = loadSetlists();
    const all = loaded.length ? loaded : [emptySetlist()];
    setLists(all);
    setCurId(all[0].id);
  }, []);
  const list = lists.find((l) => l.id === curId) ?? lists[0];
  const update = (next: Setlist) => {
    const all = lists.map((l) => (l.id === next.id ? { ...next, updatedAt: Date.now() } : l));
    setLists(all);
    saveSetlists(all);
  };
  const stats = useMemo(() => (list ? setStats(list.tracks) : { seconds: 0, avgBpm: 0, avgScore: null, clashes: 0 }), [list]);
  if (!list) return null;
  const setTrack = (id: string, patch: Partial<SetTrack>) =>
    update({ ...list, tracks: list.tracks.map((t) => (t.id === id ? { ...t, ...patch } : t)) });
  const move = (i: number, dir: -1 | 1) => {
    const tracks = [...list.tracks];
    const j = i + dir;
    if (j < 0 || j >= tracks.length) return;
    [tracks[i], tracks[j]] = [tracks[j], tracks[i]];
    update({ ...list, tracks });
  };
  const mm = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
  return (
    <AppFrame title="Setlist Flow" Icon={ListMusic} iconClass="text-[#ff7a59]" mobile={mobile} onBack={onBack} wide>
      <div className={cn(box, "flex flex-wrap items-center gap-2")}>
        <select value={list.id} onChange={(e) => setCurId(e.target.value)} className={cn(smallField, "min-w-0 flex-1")}>
          {lists.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name || "Untitled set"} · {new Date(l.updatedAt).toLocaleDateString()}
            </option>
          ))}
        </select>
        <input value={list.name} onChange={(e) => update({ ...list, name: e.target.value })} placeholder="Set name" className={cn(smallField, "min-w-32 flex-1")} />
        <button
          className={btnGhost}
          onClick={() => {
            const l = emptySetlist();
            const all = [l, ...lists];
            setLists(all);
            saveSetlists(all);
            setCurId(l.id);
          }}
        >
          <Plus className="mr-1 inline size-4" /> New
        </button>
        <button
          className={btnGhost}
          onClick={() => {
            const all = lists.filter((l) => l.id !== list.id);
            const next = all.length ? all : [emptySetlist()];
            setLists(next);
            saveSetlists(next);
            setCurId(next[0].id);
          }}
          aria-label="Delete setlist"
        >
          <Trash2 className="size-4" />
        </button>
      </div>
      <div className={cn(box, "flex flex-wrap gap-x-6 gap-y-1 text-sm")}>
        <span>
          <b>{list.tracks.length}</b> tracks
        </span>
        <span>
          Runtime <b>{mm(stats.seconds)}</b>
        </span>
        <span>
          Avg <b>{stats.avgBpm || "—"} BPM</b>
        </span>
        <span>
          Flow score <b className={stats.avgScore !== null && stats.avgScore < 50 ? "text-dnd" : "text-ok"}>{stats.avgScore ?? "—"}/100</b>
        </span>
        {stats.clashes > 0 && <span className="text-dnd">{stats.clashes} clash{stats.clashes === 1 ? "" : "es"} to fix</span>}
        <span className="ml-auto flex items-end gap-1" aria-hidden>
          {list.tracks.map((t) => (
            <span key={t.id} className="w-2 rounded-sm bg-accent/70" style={{ height: `${4 + t.energy * 2.4}px` }} title={`${t.title} · energy ${t.energy}`} />
          ))}
        </span>
      </div>
      <div className={box}>
        <div className="space-y-2">
          {list.tracks.map((t, i) => {
            const next = list.tracks[i + 1];
            const tr = next ? scoreTransition(t, next) : null;
            return (
              <div key={t.id}>
                <div className="flex flex-wrap items-center gap-2 rounded-xl bg-black/20 px-3 py-2">
                  <span className="w-6 text-center text-sm font-bold text-sub">{i + 1}</span>
                  <input value={t.title} onChange={(e) => setTrack(t.id, { title: e.target.value })} placeholder="Track title" className={cn(smallField, "min-w-28 flex-1")} />
                  <input value={t.artist} onChange={(e) => setTrack(t.id, { artist: e.target.value })} placeholder="Artist" className={cn(smallField, "min-w-24 flex-1")} />
                  <input value={t.bpm || ""} onChange={(e) => setTrack(t.id, { bpm: Number(e.target.value) || 0 })} placeholder="BPM" inputMode="numeric" className={cn(smallField, "w-16")} />
                  <input value={t.camelot} onChange={(e) => setTrack(t.id, { camelot: e.target.value.toUpperCase().slice(0, 3) })} placeholder="8A" className={cn(smallField, "w-14 text-center")} />
                  <span className="flex items-center gap-1 text-xs text-sub">
                    E
                    <input type="range" min={1} max={10} value={t.energy} onChange={(e) => setTrack(t.id, { energy: Number(e.target.value) })} className="w-16" aria-label="Energy" />
                  </span>
                  <span className="flex gap-1">
                    <button onClick={() => move(i, -1)} className="rounded-md bg-black/25 px-2 py-1 text-xs" aria-label="Move up">
                      ↑
                    </button>
                    <button onClick={() => move(i, 1)} className="rounded-md bg-black/25 px-2 py-1 text-xs" aria-label="Move down">
                      ↓
                    </button>
                    <button onClick={() => update({ ...list, tracks: list.tracks.filter((x) => x.id !== t.id) })} className="grid size-7 place-items-center rounded-full text-sub hover:bg-black/25" aria-label="Remove track">
                      <Trash2 className="size-3.5" />
                    </button>
                  </span>
                </div>
                {tr && (
                  <div className={cn("py-1 pl-10 text-xs", tr.label === "Clash" ? "text-dnd" : tr.label === "Workable" ? "text-[#ffd400]" : "text-sub")}>
                    → {tr.label} ({tr.score}){tr.notes.length ? ` — ${tr.notes.join(" · ")}` : ""}
                  </div>
                )}
              </div>
            );
          })}
          {list.tracks.length === 0 && <p className="py-4 text-center text-sm text-sub">Add tracks with BPM + Camelot key and the flow scores itself.</p>}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className={btnGhost} onClick={() => update({ ...list, tracks: [...list.tracks, emptyTrack()] })}>
            <Plus className="mr-1 inline size-4" /> Track
          </button>
          <button
            className={btnGhost}
            disabled={list.tracks.length < 3}
            onClick={() => {
              const remaining = [...list.tracks];
              const ordered: SetTrack[] = [remaining.shift()!];
              while (remaining.length) {
                const last = ordered[ordered.length - 1];
                let bi = 0;
                let bs = -1;
                remaining.forEach((t, i) => {
                  const s = scoreTransition(last, t).score;
                  if (s > bs) {
                    bs = s;
                    bi = i;
                  }
                });
                ordered.push(remaining.splice(bi, 1)[0]);
              }
              update({ ...list, tracks: ordered });
              toast("Reordered for the smoothest flow", "success");
            }}
          >
            <Wand2 className="mr-1 inline size-4" /> Sort by flow
          </button>
          <button className={cn(btn, "ml-auto")} disabled={list.tracks.length === 0} onClick={() => download(setlistToText(list), `${list.name || "setlist"}.txt`)}>
            Export setlist
          </button>
        </div>
      </div>
    </AppFrame>
  );
}

/* ───────────────────────── 5 · Beat Tag Placer ───────────────────────── */

export function BeatTagPlacer({ onBack, mobile }: P) {
  const [track, setTrack] = useState<File | null>(null);
  const [tag, setTag] = useState<File | null>(null);
  const [durations, setDurations] = useState<{ track: number; tag: number }>({ track: 0, tag: 0 });
  const [plan, setPlan] = useState<TagPlan>({ ...DEFAULT_TAG_PLAN });
  const [busy, setBusy] = useState(false);
  const trackRef = useRef<HTMLInputElement>(null);
  const tagRef = useRef<HTMLInputElement>(null);

  const probe = async (file: File): Promise<number> => {
    const url = URL.createObjectURL(file);
    try {
      return await new Promise<number>((resolve) => {
        const a = new Audio();
        a.preload = "metadata";
        a.onloadedmetadata = () => resolve(Number.isFinite(a.duration) ? a.duration : 0);
        a.onerror = () => resolve(0);
        a.src = url;
      });
    } finally {
      URL.revokeObjectURL(url);
    }
  };
  const placements = useMemo(
    () => (durations.track && durations.tag ? tagPlacements(durations.track, durations.tag, plan) : []),
    [durations, plan],
  );
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const num = (v: string, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) && v !== "" ? n : fallback;
  };
  return (
    <AppFrame title="Beat Tag Placer" Icon={Volume2} iconClass="text-[#36d39a]" mobile={mobile} onBack={onBack}>
      <div className={cn(box, "space-y-3")}>
        <p className="text-sm text-sub">
          Watermark a beat before you send it out: your producer tag repeats over the track (with a dip underneath) so previews can't be ripped clean. Rendering happens on this device.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <button className={btnGhost} onClick={() => trackRef.current?.click()}>
            🎵 {track ? track.name : "Pick the track"} {durations.track ? `· ${fmt(durations.track)}` : ""}
          </button>
          <button className={btnGhost} onClick={() => tagRef.current?.click()}>
            🏷️ {tag ? tag.name : "Pick your tag (voice/audio)"} {durations.tag ? `· ${durations.tag.toFixed(1)}s` : ""}
          </button>
          <input
            ref={trackRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setTrack(f);
              if (f) void probe(f).then((d) => setDurations((s) => ({ ...s, track: d })));
            }}
          />
          <input
            ref={tagRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setTag(f);
              if (f) void probe(f).then((d) => setDurations((s) => ({ ...s, tag: d })));
            }}
          />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label className="text-xs font-semibold text-sub">
            First tag at (s)
            <input value={plan.firstAt} onChange={(e) => setPlan({ ...plan, firstAt: Math.max(0, num(e.target.value, 0)) })} inputMode="decimal" className={cn(field, "mt-1 py-2")} />
          </label>
          <label className="text-xs font-semibold text-sub">
            Repeat every (s)
            <input value={plan.every} onChange={(e) => setPlan({ ...plan, every: Math.max(5, num(e.target.value, 30)) })} inputMode="decimal" className={cn(field, "mt-1 py-2")} />
          </label>
          <label className="text-xs font-semibold text-sub">
            Tag volume
            <input type="range" min={0.1} max={1} step={0.05} value={plan.tagGain} onChange={(e) => setPlan({ ...plan, tagGain: Number(e.target.value) })} className="mt-3 w-full" />
          </label>
          <label className="text-xs font-semibold text-sub">
            Track dip
            <input type="range" min={0} max={0.8} step={0.05} value={plan.dip} onChange={(e) => setPlan({ ...plan, dip: Number(e.target.value) })} className="mt-3 w-full" />
          </label>
        </div>
        {durations.track > 0 && durations.tag > 0 && (
          <div className="rounded-xl bg-black/20 p-3">
            <div className="mb-2 text-sm font-semibold">
              {placements.length} tag placement{placements.length === 1 ? "" : "s"}
            </div>
            <div className="relative h-8 rounded-lg bg-black/30">
              {placements.map((at, i) => (
                <span
                  key={i}
                  className="absolute top-1 bottom-1 rounded bg-[#36d39a]/80"
                  style={{ left: `${(at / durations.track) * 100}%`, width: `${Math.max(1.5, (durations.tag / durations.track) * 100)}%` }}
                  title={`Tag at ${fmt(at)}`}
                />
              ))}
            </div>
            <div className="mt-1 flex justify-between text-[11px] text-sub">
              <span>0:00</span>
              <span>{placements.map(fmt).join(" · ") || "—"}</span>
              <span>{fmt(durations.track)}</span>
            </div>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            className={btn}
            disabled={!track || !tag || busy || placements.length === 0}
            onClick={async () => {
              if (!track || !tag) return;
              setBusy(true);
              try {
                const { blob } = await renderTaggedWav(track, tag, plan);
                void saveBlob(blob, `${track.name.replace(/\.[^.]+$/, "")} (tagged).wav`);
                toast("Tagged preview rendered", "success");
              } catch {
                toast("Couldn't render — try WAV/MP3 files", "error");
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Rendering…" : "Render tagged WAV"}
          </button>
          <button
            className={btnGhost}
            disabled={!durations.track || !durations.tag}
            onClick={() => download(tagCueSheet(track?.name ?? "", durations.track, durations.tag, plan), "tag-cues.txt")}
          >
            Export cue sheet
          </button>
        </div>
      </div>
    </AppFrame>
  );
}
