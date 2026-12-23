"use client";

import { useMemo, useRef, useState } from "react";
import { FileUp, Music2, Pause, Play, Repeat, Sparkles, Timer, Trash2 } from "lucide-react";
import { selectMyBadgeIds, useApp, toast } from "@/store/app";
import { supabase } from "@/lib/supabase";
import { mergeProfiles } from "@/lib/data";
import { useAppearance } from "@/store/appearance";
import { appearanceForServer } from "@/lib/profileStyle";
import {
  GENIUS_FRAMES,
  GENIUS_LIMITS,
  GENIUS_STYLES,
  formatLrcTime,
  geniusFromAppearance,
  geniusPayloadTooBig,
  isGeniusSongFile,
  activeLineIndex,
  nudgeLine,
  parseLrc,
  parseManualTime,
  plainLyricsToLines,
  resyncFrom,
  sanitizeGenius,
  shiftLyrics,
  splitLineWords,
  stampLine,
  stampWord,
  toLrc,
  type GeniusPayload,
  type LyricLine,
} from "@/lib/genius";
import BadgeIcon from "@/components/ui/BadgeIcon";
import { cn } from "@/lib/utils";

const Label = ({ children }: { children: React.ReactNode }) => (
  <div className="mb-2 text-xs font-bold tracking-wide text-sub uppercase">{children}</div>
);

/**
 * Genius + profile extras editor (1.48.0) — lives in Settings → My Account
 * (ProfileExtras). Only the owner ever sees it; visitors get the read-only
 * GeniusPanel. The payload is stored on the profile's appearance JSON
 * under the `genius` key and mirrored into the local appearance store so
 * theme sync can never wipe it.
 */
export default function GeniusEditor() {
  const me = useApp((s) => (s.userId ? s.profiles[s.userId] : undefined));
  // Identity-stable selector (see selectMyBadgeIds): a fresh [] here made
  // useSyncExternalStore loop forever for users with no badges — React #185.
  const myBadgeIds = useApp(selectMyBadgeIds);
  const catalog = useApp((s) => s.badges);
  const initial = useMemo(() => {
    const fromProfile = geniusFromAppearance(me?.appearance);
    if (fromProfile.songUrl || fromProfile.lines.length || fromProfile.statusSong) return fromProfile;
    const local = (useAppearance.getState() as unknown as { genius?: unknown }).genius;
    return local ? sanitizeGenius(local) : fromProfile;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.id]);
  const [draft, setDraft] = useState<GeniusPayload>(initial);
  const [lyricsText, setLyricsText] = useState(() => toLrc(initial.lines));
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [now, setNow] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [loopIdx, setLoopIdx] = useState<number | null>(null);
  const [wordMode, setWordMode] = useState(false);
  const [wordLineIdx, setWordLineIdx] = useState<number | null>(null);
  const sliderPrev = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  if (!me) return null;

  const myBadges = myBadgeIds.map((id) => catalog[id]).filter(Boolean);
  const set = (patch: Partial<GeniusPayload>) => setDraft((d) => ({ ...d, ...patch }));
  const setLines = (lines: LyricLine[]) => {
    setDraft((d) => ({ ...d, lines }));
    setLyricsText(toLrc(lines));
  };

  const uploadSong = async (file: File) => {
    const check = isGeniusSongFile(file.name, file.size);
    if (!check.ok) return toast(check.error!, "error");
    setUploading(true);
    try {
      const ext = file.name.toLowerCase().split(".").pop() ?? "mp3";
      const path = `${me.id}/genius-${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from("avatars").upload(path, file, { contentType: file.type || "audio/mpeg", cacheControl: "31536000" });
      if (error) throw error;
      const { data } = supabase.storage.from("avatars").getPublicUrl(path);
      set({ songUrl: data.publicUrl, songTitle: draft.songTitle || file.name.replace(/\.[^.]+$/, "") });
      toast("Song attached — now save your Genius page", "success");
    } catch (e) {
      toast(`Couldn't upload that song: ${e instanceof Error ? e.message : "unknown error"}`, "error");
    } finally {
      setUploading(false);
    }
  };

  const loadLyrics = () => {
    const hasTags = /\[\d{1,3}:\d{2}/.test(lyricsText);
    setLines(hasTags ? parseLrc(lyricsText) : plainLyricsToLines(lyricsText));
    toast(hasTags ? "LRC imported — times are synced" : "Lyrics loaded — tap Sync while the song plays to stamp each line", "success");
  };

  const syncNext = () => {
    const idx = draft.lines.findIndex((l) => l.t == null);
    if (idx < 0) return toast("Every line is synced already", "success");
    setLines(stampLine(draft.lines, idx, now));
  };

  const applySpeed = (s: number) => {
    setSpeed(s);
    if (audioRef.current) audioRef.current.playbackRate = s;
  };

  const onPreviewTime = (e: React.SyntheticEvent<HTMLAudioElement>) => {
    const el = e.currentTarget;
    setNow(el.currentTime);
    if (loopIdx != null) {
      const loopLine = draft.lines[loopIdx];
      const next = draft.lines.slice(loopIdx + 1).find((l) => l.t != null);
      if (loopLine?.t != null && next?.t != null && el.currentTime >= next.t) {
        el.currentTime = loopLine.t;
        setNow(loopLine.t);
      }
    }
  };

  /** Enter word-sync for a line, splitting it into word chips if needed. */
  const pickWordLine = (i: number) => {
    setWordLineIdx(i);
    const l = draft.lines[i];
    if (l && (!l.words || !l.words.length)) {
      setLines(draft.lines.map((x, j) => (j === i ? { ...x, words: splitLineWords(x.text) } : x)));
    }
  };

  const stampNextWord = () => {
    if (wordLineIdx == null) return;
    const l = draft.lines[wordLineIdx];
    if (!l?.words) return;
    const wi = l.words.findIndex((w) => w.t == null);
    if (wi < 0) return toast("Every word in this line is stamped", "success");
    setLines(stampWord(draft.lines, wordLineIdx, wi, now));
  };

  const save = async () => {
    const payload = sanitizeGenius(draft);
    if (geniusPayloadTooBig(payload)) {
      return toast("That's too much lyric data — trim the lyrics a little and save again.", "error");
    }
    setSaving(true);
    try {
      // Mirror into the local appearance store first so the debounced
      // theme-sync push carries (never wipes) the genius key, then write
      // the profile row right away so visitors see it immediately.
      (useAppearance.setState as (p: Record<string, unknown>) => void)({ genius: payload });
      const local = useAppearance.getState() as unknown as Record<string, unknown>;
      const nextAppearance = appearanceForServer({ ...local, genius: payload });
      const { error } = await supabase.from("profiles").update({ appearance: nextAppearance }).eq("id", me.id);
      if (error) throw error;
      mergeProfiles([{ ...me, appearance: nextAppearance as Record<string, unknown> }]);
      setDraft(payload);
      toast("Genius page saved", "success");
    } catch (e) {
      toast(`Couldn't save: ${e instanceof Error ? e.message : "unknown error"}`, "error");
    } finally {
      setSaving(false);
    }
  };

  const toggleBadge = (id: string) => {
    const cur = draft.featuredBadges;
    if (cur.includes(id)) set({ featuredBadges: cur.filter((x) => x !== id) });
    else if (cur.length < GENIUS_LIMITS.featuredBadges) set({ featuredBadges: [...cur, id] });
    else toast("Pin up to 3 badges", "error");
  };

  return (
    <div className="space-y-6">
      <div>
        <Label>Genius page — profile song & synced lyrics</Label>
        <div className="rounded-xl bg-rail p-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="flex items-center gap-1.5 rounded-md bg-accent px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-accent-2 disabled:opacity-50"
            >
              <FileUp className="size-3.5" /> {uploading ? "Uploading…" : draft.songUrl ? "Replace song" : "Attach song (mp3/wav/m4a)"}
            </button>
            {draft.songUrl && (
              <button type="button" onClick={() => set({ songUrl: null })} className="flex items-center gap-1 rounded-md bg-black/40 px-2.5 py-1.5 text-xs font-semibold hover:bg-black/60">
                <Trash2 className="size-3.5" /> Remove
              </button>
            )}
            <input ref={fileRef} type="file" hidden accept=".mp3,.wav,.m4a,audio/mpeg,audio/wav,audio/x-m4a" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadSong(f); e.target.value = ""; }} />
            <span className="text-[11px] text-sub">Up to 12 MB. Only add lyrics you wrote or have the rights to.</span>
          </div>
          <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
            <input value={draft.songTitle} onChange={(e) => set({ songTitle: e.target.value })} placeholder="Song title" aria-label="Song title" className="rounded-md bg-menu px-2.5 py-2 text-sm outline-none ring-accent/60 focus:ring-2" />
            <input value={draft.songArtist} onChange={(e) => set({ songArtist: e.target.value })} placeholder="Artist" aria-label="Song artist" className="rounded-md bg-menu px-2.5 py-2 text-sm outline-none ring-accent/60 focus:ring-2" />
          </div>
          {draft.songUrl && (
            <div className="mt-2.5">
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => { const el = audioRef.current; if (!el) return; if (el.paused) void el.play().catch(() => {}); else el.pause(); }} className="grid size-9 shrink-0 place-items-center rounded-full bg-white text-black" aria-label={playing ? "Pause" : "Play"}>
                  {playing ? <Pause className="size-4 fill-current" /> : <Play className="ml-0.5 size-4 fill-current" />}
                </button>
                <span className="font-mono text-xs text-sub tabular-nums">{formatLrcTime(now).slice(1, -1)}{duration > 0 ? ` / ${formatLrcTime(duration).slice(1, -1)}` : ""} — play the song, then stamp lines</span>
                <button type="button" onClick={syncNext} className="ml-auto flex items-center gap-1 rounded-md bg-accent px-2.5 py-1.5 text-xs font-bold text-white hover:bg-accent-2">
                  <Timer className="size-3.5" /> Sync next line
                </button>
                <audio
                  ref={audioRef}
                  src={draft.songUrl}
                  preload="metadata"
                  onPlay={() => setPlaying(true)}
                  onPause={() => setPlaying(false)}
                  onLoadedMetadata={(e) => { setDuration(e.currentTarget.duration || 0); e.currentTarget.playbackRate = speed; }}
                  onTimeUpdate={onPreviewTime}
                  onEnded={() => {
                    if (loopIdx != null && draft.lines[loopIdx]?.t != null) {
                      const el = audioRef.current;
                      if (el) { el.currentTime = draft.lines[loopIdx].t as number; void el.play().catch(() => {}); }
                    }
                  }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={duration > 0 ? duration : 0}
                step={0.1}
                value={Math.min(now, duration || now)}
                aria-label="Scrub the song"
                onChange={(e) => {
                  const t = Number(e.target.value);
                  const el = audioRef.current;
                  if (el) el.currentTime = t;
                  setNow(t);
                }}
                className="mt-2 w-full accent-white"
              />
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-sub">Speed</span>
                {[0.5, 0.75, 1].map((s) => (
                  <button key={s} type="button" onClick={() => applySpeed(s)} aria-pressed={speed === s} className={cn("rounded-md px-2 py-1 text-xs font-semibold", speed === s ? "bg-accent text-white" : "bg-black/40 hover:bg-black/60")}>
                    {s}×
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    if (loopIdx != null) return setLoopIdx(null);
                    const cur = activeLineIndex(draft.lines, now);
                    if (cur < 0) return toast("Play into a synced line first, then loop it", "error");
                    setLoopIdx(cur);
                  }}
                  aria-pressed={loopIdx != null}
                  className={cn("ml-auto flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold", loopIdx != null ? "bg-accent text-white" : "bg-black/40 hover:bg-black/60")}
                >
                  <Repeat className="size-3.5" /> {loopIdx != null ? `Looping line ${loopIdx + 1}` : "Loop line"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <div>
        <Label>Lyrics — paste, import LRC, then sync</Label>
        <textarea
          value={lyricsText}
          onChange={(e) => setLyricsText(e.target.value)}
          rows={6}
          placeholder={"Paste plain lyrics (one line per line) or LRC like:\n[00:12.50]first line"}
          aria-label="Lyrics text"
          className="w-full rounded-xl bg-rail p-3 font-mono text-[13px] outline-none ring-accent/60 focus:ring-2"
        />
        <div className="mt-1.5 flex items-center gap-2">
          <button type="button" onClick={loadLyrics} className="rounded-md bg-hover px-2.5 py-1.5 text-xs font-semibold hover:bg-active">Load into sync list</button>
          <span className="text-[11px] text-sub">{draft.lines.length} lines · {draft.lines.filter((l) => l.t != null).length} synced</span>
        </div>
        {draft.lines.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-lg bg-rail p-2">
            <span className="text-[11px] font-semibold text-sub">Global offset</span>
            <button type="button" onClick={() => setLines(shiftLyrics(draft.lines, -0.1))} className="rounded-md bg-black/40 px-2 py-1 text-xs font-semibold hover:bg-black/60">−0.1s</button>
            <button type="button" onClick={() => setLines(shiftLyrics(draft.lines, 0.1))} className="rounded-md bg-black/40 px-2 py-1 text-xs font-semibold hover:bg-black/60">+0.1s</button>
            <input
              type="range"
              min={-2}
              max={2}
              step={0.1}
              defaultValue={0}
              aria-label="Shift all lines (seconds)"
              onChange={(e) => {
                const v = Number(e.target.value);
                const delta = Math.round((v - sliderPrev.current) * 10) / 10;
                sliderPrev.current = v;
                if (delta !== 0) setLines(shiftLyrics(draft.lines, delta));
              }}
              className="w-32 accent-white"
            />
            <button
              type="button"
              aria-pressed={wordMode}
              onClick={() => {
                const next = !wordMode;
                setWordMode(next);
                if (next && wordLineIdx == null && draft.lines.length) pickWordLine(0);
              }}
              className={cn("ml-auto rounded-md px-2 py-1 text-xs font-bold", wordMode ? "bg-accent text-white" : "bg-black/40 hover:bg-black/60")}
            >
              Word-sync {wordMode ? "on" : "off"}
            </button>
          </div>
        )}
        {wordMode && wordLineIdx != null && draft.lines[wordLineIdx]?.words && (
          <div className="mt-2 rounded-lg bg-rail p-2">
            <div className="mb-1.5 flex items-center gap-2">
              <span className="text-[11px] font-semibold text-sub">Word-sync — line {wordLineIdx + 1}: tap a word chip or stamp in order while it plays</span>
              <button type="button" onClick={stampNextWord} className="ml-auto shrink-0 rounded-md bg-accent px-2 py-1 text-xs font-bold text-white hover:bg-accent-2">
                Stamp next word
              </button>
            </div>
            <div className="flex flex-wrap gap-1">
              {draft.lines[wordLineIdx].words!.map((w, wi) => (
                <button
                  key={wi}
                  type="button"
                  onClick={() => setLines(stampWord(draft.lines, wordLineIdx, wi, now))}
                  title={w.t == null ? "Stamp this word at the current time" : `Stamped at ${formatLrcTime(w.t).slice(1, -1)} — tap to re-stamp`}
                  className={cn("rounded-full px-2 py-1 text-xs font-semibold", w.t == null ? "bg-black/40 text-sub hover:bg-black/60" : "bg-accent/80 text-white")}
                >
                  {w.w}
                  {w.t != null && <span className="ml-1 font-mono text-[10px] opacity-80">{formatLrcTime(w.t).slice(1, -1)}</span>}
                </button>
              ))}
            </div>
          </div>
        )}
        {draft.lines.length > 0 && (
          <div className="mt-2 max-h-56 space-y-1 overflow-y-auto pr-1">
            {draft.lines.map((l, i) => (
              <div key={i} className={cn("rounded-lg p-1", wordMode && wordLineIdx === i && "bg-accent/10")}>
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    defaultValue={l.t == null ? "" : formatLrcTime(l.t).slice(1, -1)}
                    key={String(l.t)}
                    placeholder="mm:ss"
                    aria-label={`Time for line ${i + 1}`}
                    onBlur={(e) => {
                      const t = parseManualTime(e.target.value);
                      if (e.target.value.trim() === "") return;
                      if (t == null) return toast("Use mm:ss (e.g. 1:05)", "error");
                      setLines(draft.lines.map((x, j) => (j === i ? { ...x, t } : x)));
                    }}
                    className="w-[4.5rem] shrink-0 rounded-md bg-rail px-2 py-1.5 font-mono text-xs outline-none ring-accent/60 focus:ring-2"
                  />
                  <input
                    value={l.text}
                    onChange={(e) => setLines(draft.lines.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
                    aria-label={`Lyric line ${i + 1}`}
                    className="min-w-0 flex-1 rounded-md bg-rail px-2 py-1.5 text-sm outline-none ring-accent/60 focus:ring-2"
                  />
                  <button type="button" title="Stamp with the current playback time" onClick={() => setLines(stampLine(draft.lines, i, now))} className="shrink-0 rounded-md bg-black/40 px-2 py-1.5 text-xs hover:bg-black/60">
                    <Timer className="size-3.5" />
                  </button>
                  <button type="button" title="Nudge 0.1s earlier" onClick={() => setLines(nudgeLine(draft.lines, i, -0.1))} className="shrink-0 rounded-md bg-black/40 px-1.5 py-1.5 text-[11px] font-semibold hover:bg-black/60">−0.1</button>
                  <button type="button" title="Nudge 0.1s later" onClick={() => setLines(nudgeLine(draft.lines, i, 0.1))} className="shrink-0 rounded-md bg-black/40 px-1.5 py-1.5 text-[11px] font-semibold hover:bg-black/60">+0.1</button>
                  <button type="button" title="Set this line to the current time and shift every line after it by the same amount" onClick={() => setLines(resyncFrom(draft.lines, i, now))} className="shrink-0 rounded-md bg-black/40 px-2 py-1.5 text-[11px] font-semibold hover:bg-black/60">
                    Resync from here
                  </button>
                  {wordMode && (
                    <button type="button" title="Word-sync this line" onClick={() => pickWordLine(i)} className={cn("shrink-0 rounded-md px-2 py-1.5 text-[11px] font-semibold", wordLineIdx === i ? "bg-accent text-white" : "bg-black/40 hover:bg-black/60")}>
                      Words
                    </button>
                  )}
                  <button type="button" title="Delete line" onClick={() => setLines(draft.lines.filter((_, j) => j !== i))} className="shrink-0 rounded-md bg-black/40 px-2 py-1.5 text-xs hover:bg-black/60">
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
                <input
                  value={l.alt ?? ""}
                  onChange={(e) => setLines(draft.lines.map((x, j) => (j === i ? { ...x, alt: e.target.value || undefined } : x)))}
                  placeholder="Translation / alt line (optional)"
                  aria-label={`Translation for line ${i + 1}`}
                  maxLength={200}
                  className="mt-1 ml-[5.25rem] w-[calc(100%-5.25rem)] rounded-md bg-rail px-2 py-1 text-xs italic outline-none ring-accent/60 placeholder:not-italic focus:ring-2"
                />
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <Label>Lyric style & Genius frame</Label>
        <div className="flex flex-wrap gap-1.5">
          {GENIUS_STYLES.map((s) => (
            <button key={s.id} type="button" title={s.blurb} onClick={() => set({ style: s.id })} className={cn("rounded-full px-3 py-1.5 text-xs font-bold transition", draft.style === s.id ? "bg-accent text-white" : "bg-rail text-sub hover:text-txt")}>
              {s.name}
            </button>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {GENIUS_FRAMES.map((f) => (
            <button key={f.id} type="button" onClick={() => set({ frame: f.id })} className={cn("rounded-full px-3 py-1.5 text-xs font-semibold transition", draft.frame === f.id ? "bg-accent text-white" : "bg-rail text-sub hover:text-txt")}>
              {f.name}
            </button>
          ))}
        </div>
      </div>

      <div>
        <Label>Status song line</Label>
        <input
          value={draft.statusSong}
          onChange={(e) => set({ statusSong: e.target.value })}
          placeholder="🎧 mixing the next tape…"
          maxLength={GENIUS_LIMITS.statusSongChars}
          aria-label="Status song line"
          className="w-full rounded-md bg-rail px-2.5 py-2 text-sm outline-none ring-accent/60 focus:ring-2"
        />
      </div>

      <div>
        <Label>About cards (up to 3)</Label>
        <div className="space-y-1.5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex gap-1.5">
              <input
                value={draft.aboutCards[i]?.label ?? ""}
                onChange={(e) => {
                  const cards = [...draft.aboutCards];
                  cards[i] = { label: e.target.value, value: cards[i]?.value ?? "" };
                  set({ aboutCards: cards });
                }}
                placeholder="Label (DAW)"
                aria-label={`About card ${i + 1} label`}
                className="w-28 shrink-0 rounded-md bg-rail px-2 py-1.5 text-sm outline-none ring-accent/60 focus:ring-2"
              />
              <input
                value={draft.aboutCards[i]?.value ?? ""}
                onChange={(e) => {
                  const cards = [...draft.aboutCards];
                  cards[i] = { label: cards[i]?.label ?? "", value: e.target.value };
                  set({ aboutCards: cards });
                }}
                placeholder="Value (FL Studio)"
                aria-label={`About card ${i + 1} value`}
                className="min-w-0 flex-1 rounded-md bg-rail px-2 py-1.5 text-sm outline-none ring-accent/60 focus:ring-2"
              />
            </div>
          ))}
        </div>
      </div>

      {myBadges.length > 0 && (
        <div>
          <Label>Featured badges (pin up to 3, shown large)</Label>
          <div className="flex flex-wrap gap-1.5">
            {myBadges.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => toggleBadge(b.id)}
                aria-pressed={draft.featuredBadges.includes(b.id)}
                className={cn("flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition", draft.featuredBadges.includes(b.id) ? "bg-accent text-white" : "bg-rail text-sub hover:text-txt")}
              >
                <BadgeIcon badge={b} size={13} /> {b.name}
              </button>
            ))}
          </div>
        </div>
      )}

      <button type="button" disabled={saving} onClick={() => void save()} className="flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-bold text-white hover:bg-accent-2 disabled:opacity-50">
        <Sparkles className="size-4" /> {saving ? "Saving…" : "Save Genius page"}
      </button>
      <p className="flex items-center gap-1 text-[11px] text-sub">
        <Music2 className="size-3.5" /> Your Genius page shows on your profile with the song, synced lyrics and the style above.
      </p>
    </div>
  );
}
