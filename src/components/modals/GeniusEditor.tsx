"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowUp, BadgeCheck, Eye, FileUp, Music2, Pause, PenLine, Play, Plus, Repeat, Save, Timer, Trash2, X } from "lucide-react";
import { selectMyBadgeIds, useApp, toast } from "@/store/app";
import { supabase } from "@/lib/supabase";
import { mergeProfiles } from "@/lib/data";
import { useAppearance } from "@/store/appearance";
import { appearanceForServer } from "@/lib/profileStyle";
import {
  GENIUS_BAR_COLORS,
  GENIUS_BAR_MATCH,
  GENIUS_BAR_STYLES,
  GENIUS_FRAMES,
  GENIUS_LIMITS,
  GENIUS_STYLES,
  GENIUS_VFX_OPTIONS,
  geniusBarColorCss,
  buildGeniusSavePayload,
  countSyncedLines,
  formatLrcTime,
  geniusFromAppearance,
  geniusPayloadTooBig,
  hasGeniusContent,
  isGeniusSongFile,
  activeLineIndex,
  nudgeLine,
  parseLrcDocument,
  parseManualTime,
  resyncFrom,
  sanitizeGenius,
  insertLineAfter,
  setLineTime,
  shiftLyrics,
  splitLineWords,
  stampLine,
  stampWord,
  toLrc,
  type GeniusPayload,
  type LyricLine,
  type ShowcaseSong,
} from "@/lib/genius";
import { analyzeDraft, claimBackingRelease, claimableArtistNames, snapshotReleases } from "@/lib/geniusTools";
import { distFileUrl, listReleases } from "@/lib/dist";
import type { DistRelease } from "@/lib/types";
import { listWorks, type ShieldWork } from "@/lib/shield";
import BadgeIcon from "@/components/ui/BadgeIcon";
import GeniusPanel from "@/components/ui/GeniusPanel";
import { cn } from "@/lib/utils";

const Label = ({ children }: { children: React.ReactNode }) => (
  <div className="mb-2 text-xs font-bold tracking-wide text-sub uppercase">{children}</div>
);

/** Device-local backup of unsaved Genius edits (per user), so switching
 *  Settings sections or closing Settings never silently drops work. */
const geniusDraftKey = (userId: string) => `nexus.geniusDraft.v1:${userId}`;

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
  const [lyricsText, setLyricsText] = useState(() => toLrc(initial.lines, { title: initial.songTitle, artist: initial.songArtist }));
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(initial));
  const [hydrated, setHydrated] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  // Preview snapshot: the payload Save WOULD write, frozen at open time
  // and rendered through the real profile GeniusPanel. Purely local —
  // opening/closing it never saves and never touches the dirty state.
  const [previewPayload, setPreviewPayload] = useState<GeniusPayload | null>(null);
  const [playing, setPlaying] = useState(false);
  const [now, setNow] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [loopIdx, setLoopIdx] = useState<number | null>(null);
  const [wordMode, setWordMode] = useState(false);
  const [wordLineIdx, setWordLineIdx] = useState<number | null>(null);
  // 1.76.0 — showcase / claim / writer's pad state.
  const [ownReleases, setOwnReleases] = useState<DistRelease[] | null>(null);
  const [loadingReleases, setLoadingReleases] = useState(false);
  const [shieldWorks, setShieldWorks] = useState<ShieldWork[] | null>(null);
  const [padText, setPadText] = useState("");
  const [claimArtist, setClaimArtist] = useState("");
  const showcaseSongRef = useRef<HTMLInputElement>(null);
  const showcaseCoverRef = useRef<HTMLInputElement>(null);
  const showcaseTarget = useRef<string | null>(null);
  const sliderPrev = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const savedJsonRef = useRef(savedJson);
  savedJsonRef.current = savedJson;
  const nowRef = useRef(0);
  const hydratedFor = useRef<string | null>(null);
  const meId = me?.id ?? null;

  // One-time hydration per user: adopt the profile payload when it lands
  // after mount, and restore device-local unsaved edits saved against the
  // same baseline (Settings unmounts this editor on section switches —
  // without this, every unsaved lyric/stamp silently vanished).
  useEffect(() => {
    if (!me || hydratedFor.current === me.id) return;
    hydratedFor.current = me.id;
    const fromProfile = geniusFromAppearance(me.appearance);
    const local = (useAppearance.getState() as unknown as { genius?: unknown }).genius;
    const base = fromProfile.songUrl || fromProfile.lines.length || fromProfile.statusSong ? fromProfile : local ? sanitizeGenius(local) : fromProfile;
    const baseJson = JSON.stringify(base);
    let restored = false;
    try {
      const raw = localStorage.getItem(geniusDraftKey(me.id));
      if (raw) {
        const stored = JSON.parse(raw) as { draft?: unknown; lyricsText?: unknown; savedJson?: unknown };
        if (stored && stored.savedJson === baseJson && stored.draft) {
          const d = sanitizeGenius(stored.draft);
          const lt = typeof stored.lyricsText === "string" ? stored.lyricsText : toLrc(d.lines, { title: d.songTitle, artist: d.songArtist });
          if (JSON.stringify(d) !== baseJson || lt.trim() !== toLrc(d.lines, { title: d.songTitle, artist: d.songArtist }).trim()) {
            setDraft(d);
            setLyricsText(lt);
            restored = true;
          }
        }
      }
    } catch { /* storage unavailable — session-only editing */ }
    if (!restored) {
      // Untouched since mount (draft still equals the baseline it was
      // seeded with): adopt the real profile payload — it may have landed
      // after the editor first rendered.
      const untouched = JSON.stringify(sanitizeGenius(draftRef.current)) === savedJsonRef.current;
      if (untouched) {
        setDraft(base);
        setLyricsText(toLrc(base.lines, { title: base.songTitle, artist: base.songArtist }));
      }
    }
    setSavedJson(baseJson);
    setHydrated(true);
    if (restored) toast("Restored your unsaved Genius edits — press Save to publish them", "success");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me]);

  // Escape closes the preview (the ✕ / Back buttons cover touch).
  useEffect(() => {
    if (!previewPayload) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPreviewPayload(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [previewPayload]);

  // Keep the device-local backup current (only after hydration, so the
  // pre-hydration empty state can never overwrite a stored draft).
  useEffect(() => {
    if (!hydrated || !meId) return;
    try {
      localStorage.setItem(geniusDraftKey(meId), JSON.stringify({ draft, lyricsText, savedJson }));
    } catch { /* best-effort */ }
  }, [hydrated, meId, draft, lyricsText, savedJson]);

  // Dirty = the tab holds anything Save would change: the payload differs
  // from the last-saved snapshot, or the lyrics box holds un-loaded text.
  const dirty = useMemo(() => {
    if (!hydrated) return false;
    const lyricsPending = lyricsText.trim() !== "" && lyricsText.trim() !== toLrc(draft.lines, { title: draft.songTitle, artist: draft.songArtist }).trim();
    return lyricsPending || JSON.stringify(sanitizeGenius(draft)) !== savedJson;
  }, [hydrated, draft, lyricsText, savedJson]);

  // Undo for sync edits (1.93.0): every setLines call first pushes the
  // previous lines onto a capped stack, so a bad stamp, nudge, shift,
  // insert or delete is one tap (or Ctrl/Cmd+Z) away from being undone.
  // Session-only and honestly labelled — it is not an edit history.
  const undoStackRef = useRef<LyricLine[][]>([]);
  const [undoDepth, setUndoDepth] = useState(0);

  // Stable line-writer: keeps the lyrics box a faithful LRC serialization
  // of the sync list (headers included), so Save can tell "box untouched"
  // apart from "box holds un-loaded edits".
  const setLines = useCallback((lines: LyricLine[]) => {
    const d = draftRef.current;
    undoStackRef.current = [...undoStackRef.current.slice(-29), d.lines];
    setUndoDepth(undoStackRef.current.length);
    setDraft({ ...d, lines });
    setLyricsText(toLrc(lines, { title: d.songTitle, artist: d.songArtist }));
  }, []);

  const undoLines = useCallback(() => {
    const stack = undoStackRef.current;
    const prev = stack[stack.length - 1];
    if (!prev) return;
    undoStackRef.current = stack.slice(0, -1);
    setUndoDepth(undoStackRef.current.length);
    const d = draftRef.current;
    setDraft({ ...d, lines: prev });
    setLyricsText(toLrc(prev, { title: d.songTitle, artist: d.songArtist }));
  }, []);

  // Ctrl/Cmd+Z undoes sync edits — but never steals the shortcut from
  // text fields, which keep their own native undo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== "z") return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable]")) return;
      if (!undoStackRef.current.length) return;
      e.preventDefault();
      undoLines();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undoLines]);

  // Exact stamping (1.93.0): read the audio element's own clock at the
  // moment of the tap. The old path read a ref fed by timeupdate, which
  // stops firing while paused — so a line stamped at a carefully found
  // paused position could land on the last timeupdate's stale time.
  const getNow = useCallback(() => audioRef.current?.currentTime ?? nowRef.current, []);

  // Stable per-row sync handlers (1.94.0): each reads the CURRENT lines
  // from draftRef at event time and writes through setLines, so the
  // handler identities never change and memoized SyncRows only re-render
  // when their own line object changes. Before this, every keystroke in
  // one row re-rendered all ~120 rows (each row received the whole new
  // lines array as a prop).
  const rowHandlers = useMemo<SyncRowHandlers>(
    () => ({
      setText: (i, text) => setLines(draftRef.current.lines.map((x, j) => (j === i ? { ...x, text } : x))),
      setAlt: (i, alt) => setLines(draftRef.current.lines.map((x, j) => (j === i ? { ...x, alt: alt || undefined } : x))),
      stamp: (i) => setLines(stampLine(draftRef.current.lines, i, getNow())),
      nudge: (i, d) => setLines(nudgeLine(draftRef.current.lines, i, d)),
      resync: (i) => setLines(resyncFrom(draftRef.current.lines, i, getNow())),
      setTime: (i, t) => setLines(setLineTime(draftRef.current.lines, i, t)),
      insert: (i) => setLines(insertLineAfter(draftRef.current.lines, i)),
      remove: (i) => setLines(draftRef.current.lines.filter((_, j) => j !== i)),
    }),
    [setLines, getNow],
  );

  /** Enter word-sync for a line, splitting it into word chips if needed. */
  const pickWordLine = useCallback(
    (i: number) => {
      setWordLineIdx(i);
      const l = draftRef.current.lines[i];
      if (l && (!l.words || !l.words.length)) {
        setLines(draftRef.current.lines.map((x, j) => (j === i ? { ...x, words: splitLineWords(x.text) } : x)));
      }
    },
    [setLines],
  );

  if (!me) return null;

  const myBadges = myBadgeIds.map((id) => catalog[id]).filter(Boolean);
  const set = (patch: Partial<GeniusPayload>) => setDraft((d) => ({ ...d, ...patch }));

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
      toast("Song attached — press Save Genius page at the bottom of this tab to publish it", "success");
    } catch (e) {
      toast(`Couldn't upload that song: ${e instanceof Error ? e.message : "unknown error"}`, "error");
    } finally {
      setUploading(false);
    }
  };

  const importLyricsText = (text: string) => {
    const doc = parseLrcDocument(text);
    setLines(doc.lines);
    // LRC headers prefill the song fields — but never overwrite typed ones.
    const patch: Partial<GeniusPayload> = {};
    if (doc.meta.title && !draftRef.current.songTitle) patch.songTitle = doc.meta.title;
    if (doc.meta.artist && !draftRef.current.songArtist) patch.songArtist = doc.meta.artist;
    if (patch.songTitle || patch.songArtist) set(patch);
    const synced = countSyncedLines(doc.lines);
    toast(
      synced > 0
        ? `LRC imported — ${doc.lines.length} lines, ${synced} already synced${patch.songTitle || patch.songArtist ? "; title/artist filled from the file" : ""}`
        : "Lyrics loaded — play the song and stamp each line as it starts",
      "success",
    );
  };

  const loadLyrics = () => importLyricsText(lyricsText);

  // 1.98.0: import a .lrc/.txt file straight from disk (or dropped on
  // the lyrics box) — same parse path as pasting. The file is captured
  // before the input resets, per the mobile file-input lesson.
  const lrcFileRef = useRef<HTMLInputElement>(null);
  const importLyricsFile = (file: File) => {
    if (!/\.(lrc|txt)$/i.test(file.name) && file.type !== "text/plain") {
      toast("Pick a .lrc or .txt lyrics file", "error");
      return;
    }
    if (file.size > 512 * 1024) {
      toast("That lyrics file is too big (512 KB max)", "error");
      return;
    }
    void file.text().then((text) => {
      setLyricsText(text);
      importLyricsText(text);
    });
  };

  const syncNext = () => {
    const idx = draft.lines.findIndex((l) => l.t == null);
    if (idx < 0) return toast("Every line is synced already", "success");
    setLines(stampLine(draft.lines, idx, getNow()));
  };

  const applySpeed = (s: number) => {
    setSpeed(s);
    if (audioRef.current) audioRef.current.playbackRate = s;
  };

  const onPreviewTime = (e: React.SyntheticEvent<HTMLAudioElement>) => {
    const el = e.currentTarget;
    nowRef.current = el.currentTime;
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

  const stampNextWord = () => {
    if (wordLineIdx == null) return;
    const l = draft.lines[wordLineIdx];
    if (!l?.words) return;
    const wi = l.words.findIndex((w) => w.t == null);
    if (wi < 0) return toast("Every word in this line is stamped", "success");
    setLines(stampWord(draft.lines, wordLineIdx, wi, now));
  };

  const save = async (): Promise<boolean> => {
    // ONE save for the whole tab: buildGeniusSavePayload folds in the
    // lyrics box too (even if "Load into sync list" was never pressed),
    // alongside the song, title, artist, style, frame and everything else.
    const payload = buildGeniusSavePayload(draftRef.current, lyricsText);
    if (geniusPayloadTooBig(payload)) {
      toast("That's too much lyric data — trim the lyrics a little and save again.", "error");
      return false;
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
      setLyricsText(toLrc(payload.lines, { title: payload.songTitle, artist: payload.songArtist }));
      setSavedJson(JSON.stringify(payload));
      toast("Genius page saved — song, lyrics, sync, style, frame, VFX & highlight bar are live on your profile", "success");
      return true;
    } catch (e) {
      toast(`Couldn't save: ${e instanceof Error ? e.message : "unknown error"}`, "error");
      return false;
    } finally {
      setSaving(false);
    }
  };

  // Freeze the would-be-saved payload and show it through the real
  // profile panel. The editor's own sync player is paused first so the
  // two never play over each other.
  const openPreview = () => {
    audioRef.current?.pause();
    setPreviewPayload(buildGeniusSavePayload(draftRef.current, lyricsText));
  };



  const toggleBadge = (id: string) => {
    const cur = draft.featuredBadges;
    if (cur.includes(id)) set({ featuredBadges: cur.filter((x) => x !== id) });
    else if (cur.length < GENIUS_LIMITS.featuredBadges) set({ featuredBadges: [...cur, id] });
    else toast("Pin up to 3 badges", "error");
  };

  /* ── 1.76.0: showcase, claim, writer's pad ─────────────────────────── */

  const loadOwnReleases = async () => {
    setLoadingReleases(true);
    try {
      setOwnReleases(await listReleases());
    } catch {
      toast("Couldn't load your Studio releases", "error");
    } finally {
      setLoadingReleases(false);
    }
  };

  const patchShowcase = (id: string, patch: Partial<ShowcaseSong>) =>
    set({ showcase: draft.showcase.map((s) => (s.id === id ? { ...s, ...patch } : s)) });

  const moveShowcase = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= draft.showcase.length) return;
    const next = [...draft.showcase];
    [next[i], next[j]] = [next[j], next[i]];
    set({ showcase: next });
  };

  const uploadShowcaseFile = async (file: File, kind: "audio" | "cover") => {
    const id = showcaseTarget.current;
    if (!id) return;
    if (kind === "audio") {
      const check = isGeniusSongFile(file.name, file.size);
      if (!check.ok) return toast(check.error!, "error");
    } else if (!file.type.startsWith("image/")) {
      return toast("Pick an image file for the cover", "error");
    } else if (file.size > 8 * 1024 * 1024) {
      return toast("Cover images can be up to 8 MB", "error");
    }
    setUploading(true);
    try {
      const ext = file.name.toLowerCase().split(".").pop() ?? (kind === "audio" ? "mp3" : "jpg");
      const path = `${me.id}/showcase-${kind}-${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from("avatars").upload(path, file, { contentType: file.type || (kind === "audio" ? "audio/mpeg" : "image/jpeg"), cacheControl: "31536000" });
      if (error) throw error;
      const { data } = supabase.storage.from("avatars").getPublicUrl(path);
      patchShowcase(id, kind === "audio" ? { audioUrl: data.publicUrl } : { coverUrl: data.publicUrl });
      toast("Attached — press Save Genius page at the bottom of this tab to publish it", "success");
    } catch (e) {
      toast(`Couldn't upload: ${e instanceof Error ? e.message : "unknown error"}`, "error");
    } finally {
      setUploading(false);
    }
  };

  /** Claim (or refresh) an artist name backed by one of MY OWN releases,
   *  and snapshot that artist's releases onto the public Genius page. */
  const applyClaim = async (artistName: string) => {
    if (!ownReleases) return;
    const backing = claimBackingRelease(ownReleases, artistName);
    if (!backing) return toast("That artist name isn't on any of your own releases", "error");
    const artwork: Record<string, string | null> = {};
    for (const r of ownReleases) {
      if (r.primary_artist_name.trim().toLowerCase() === artistName.trim().toLowerCase() && r.artwork_path) {
        artwork[r.id] = await distFileUrl(r.artwork_path, { days: 365 }).catch(() => null);
      }
    }
    set({
      claim: { artistName: backing.primary_artist_name, releaseId: backing.id, claimedAt: new Date().toISOString() },
      releases: snapshotReleases(ownReleases, artistName, artwork),
    });
    toast("Artist claimed — press Save to publish it on your profile", "success");
  };

  const importShieldCredits = (workId: string) => {
    const work = shieldWorks?.find((w) => w.id === workId);
    if (!work) return;
    const credits = (work.credits ?? []).slice(0, GENIUS_LIMITS.credits).map((c) => ({ name: c.name, role: c.role }));
    if (!credits.length) return toast("That Shield work has no credits recorded", "error");
    set({ credits });
    toast(`Imported ${credits.length} credits from “${work.title}”`, "success");
  };

  const padAnalysis = useMemo(() => analyzeDraft(padText), [padText]);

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
          <div className="mt-2.5">
            <Label>Next release countdown — shown on your profile</Label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={draft.releaseCountdown?.title ?? ""}
                onChange={(e) => set({ releaseCountdown: e.target.value || draft.releaseCountdown?.date ? { title: e.target.value, date: draft.releaseCountdown?.date ?? "" } : null })}
                placeholder="Release title, e.g. Midnight Tape"
                aria-label="Countdown release title"
                className="min-w-44 flex-1 rounded-md bg-menu px-2.5 py-2 text-sm outline-none ring-accent/60 focus:ring-2"
              />
              <input
                type="date"
                value={draft.releaseCountdown?.date?.slice(0, 10) ?? ""}
                onChange={(e) => set({ releaseCountdown: e.target.value ? { title: draft.releaseCountdown?.title ?? "", date: e.target.value } : null })}
                aria-label="Countdown release date"
                className="rounded-md bg-menu px-2.5 py-2 text-sm outline-none ring-accent/60 focus:ring-2"
              />
              {draft.releaseCountdown && (
                <button type="button" onClick={() => set({ releaseCountdown: null })} className="rounded-md bg-black/40 px-2.5 py-1.5 text-xs font-semibold hover:bg-black/60">
                  Clear
                </button>
              )}
            </div>
            <p className="mt-1 text-[11px] text-sub">Fans see a live countdown card on your profile until release day, then “Out now” for a day. Leave both empty to hide it.</p>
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
                  onSeeked={(e) => { nowRef.current = e.currentTarget.currentTime; setNow(e.currentTarget.currentTime); }}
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
                  nowRef.current = t;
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
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f) importLyricsFile(f);
          }}
          rows={6}
          placeholder={"Paste plain lyrics (one line per line) or a full LRC file:\n[ti:Song title]\n[ar:Artist]\n[00:12.50]first line"}
          aria-label="Lyrics text"
          className="w-full rounded-xl bg-rail p-3 font-mono text-[13px] outline-none ring-accent/60 focus:ring-2"
        />
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <button type="button" onClick={loadLyrics} className="rounded-md bg-hover px-2.5 py-1.5 text-xs font-semibold hover:bg-active">Load into sync list</button>
          <button type="button" onClick={() => lrcFileRef.current?.click()} className="rounded-md bg-hover px-2.5 py-1.5 text-xs font-semibold hover:bg-active">Import .lrc file</button>
          <input
            ref={lrcFileRef}
            type="file"
            hidden
            accept=".lrc,.txt,text/plain"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) importLyricsFile(f);
            }}
          />
          <span className="text-[11px] text-sub">{draft.lines.length} lines · {countSyncedLines(draft.lines)} synced</span>
          <span className="text-[11px] text-sub">LRC headers fill the title/artist; timed lines arrive already synced. Anything in this box is included when you press Save, even without loading it first.</span>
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
              onClick={undoLines}
              disabled={undoDepth === 0}
              title="Undo the last sync edit (stamp, nudge, shift, insert, delete) — this session only"
              className="rounded-md bg-black/40 px-2 py-1 text-xs font-semibold hover:bg-black/60 disabled:opacity-40"
            >
              ↩ Undo{undoDepth > 0 ? ` (${undoDepth})` : ""}
            </button>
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
          <>
            <SyncList lines={draft.lines} wordMode={wordMode} wordLineIdx={wordLineIdx} handlers={rowHandlers} onPickWordLine={pickWordLine} />
            <p className="mt-1 text-[11px] text-sub">Tap the timer to stamp a line at the current playback time. Empty a line&apos;s time field to clear its sync.</p>
          </>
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
        <div className="mt-4">
          <Label>Song VFX — synced to the music</Label>
          <div className="flex flex-wrap gap-1.5">
            {GENIUS_VFX_OPTIONS.map((v) => (
              <button key={v.id} type="button" title={v.blurb} onClick={() => set({ vfx: v.id })} className={cn("rounded-full px-3 py-1.5 text-xs font-bold transition", draft.vfx === v.id ? "bg-accent text-white" : "bg-rail text-sub hover:text-txt")}>
                {v.name}
                {v.id === "auto" && <span className="ml-1 font-semibold opacity-75">· suggested</span>}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[11px] text-sub">
            {GENIUS_VFX_OPTIONS.find((v) => v.id === draft.vfx)?.blurb} Effects are drawn live behind the lyrics on your
            profile and react to your song&apos;s beat &amp; energy as it plays — Auto lets the song direct the show.
            Reduced motion and Data Saver turn them off for visitors who ask for that. Use Preview to watch them with
            your sync before saving.
          </p>
        </div>
        <div className="mt-4">
          <Label>Highlight bar — behind the line being sung</Label>
          <div className="flex flex-wrap gap-1.5">
            {GENIUS_BAR_STYLES.map((b) => (
              <button key={b.id} type="button" title={b.blurb} onClick={() => set({ highlightBar: { ...draft.highlightBar, style: b.id } })} className={cn("rounded-full px-3 py-1.5 text-xs font-bold transition", draft.highlightBar.style === b.id ? "bg-accent text-white" : "bg-rail text-sub hover:text-txt")}>
                {b.name}
              </button>
            ))}
          </div>
          {draft.highlightBar.style !== "none" && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => set({ highlightBar: { ...draft.highlightBar, color: GENIUS_BAR_MATCH } })}
                className={cn("rounded-full px-3 py-1.5 text-xs font-bold transition", draft.highlightBar.color === GENIUS_BAR_MATCH ? "bg-accent text-white" : "bg-rail text-sub hover:text-txt")}
              >
                Match frame
              </button>
              {GENIUS_BAR_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  title={c.name}
                  aria-label={`Highlight bar colour: ${c.name}`}
                  aria-pressed={draft.highlightBar.color === c.id}
                  onClick={() => set({ highlightBar: { ...draft.highlightBar, color: c.id } })}
                  className={cn("size-7 rounded-full ring-2 ring-offset-2 ring-offset-transparent transition", draft.highlightBar.color === c.id ? "ring-white" : "ring-white/20 hover:ring-white/50")}
                  style={{ background: c.css }}
                />
              ))}
            </div>
          )}
          <p className="mt-1.5 text-[11px] text-sub">
            {GENIUS_BAR_STYLES.find((b) => b.id === draft.highlightBar.style)?.blurb} The bar sits behind the active
            lyric line on your profile showcase
            {draft.highlightBar.style !== "none" && (
              <>
                {" "}in{" "}
                <span className="font-semibold" style={{ color: geniusBarColorCss(draft.highlightBar, draft.frame) }}>
                  {draft.highlightBar.color === GENIUS_BAR_MATCH ? "your frame's accent colour" : (GENIUS_BAR_COLORS.find((c) => c.id === draft.highlightBar.color)?.name.toLowerCase() ?? "your colour")}
                </span>
              </>
            )}
            . Use Preview to see it with your sync before saving.
          </p>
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

      <div>
        <Label>Profile showcase — songs on your profile (up to {GENIUS_LIMITS.showcase})</Label>
        <div className="space-y-2">
          {draft.showcase.map((s, i) => (
            <div key={s.id} className="rounded-xl bg-rail p-2.5">
              <div className="flex items-center gap-2">
                {s.coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={s.coverUrl} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" />
                ) : (
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-black/40"><Music2 className="size-4 text-sub" /></div>
                )}
                <input value={s.title} onChange={(e) => patchShowcase(s.id, { title: e.target.value })} placeholder="Song title" aria-label={`Showcase song ${i + 1} title`} className="min-w-0 flex-1 rounded-md bg-menu px-2.5 py-1.5 text-sm outline-none ring-accent/60 focus:ring-2" />
                <input value={s.artist} onChange={(e) => patchShowcase(s.id, { artist: e.target.value })} placeholder="Artist" aria-label={`Showcase song ${i + 1} artist`} className="w-32 shrink-0 rounded-md bg-menu px-2.5 py-1.5 text-sm outline-none ring-accent/60 focus:ring-2" />
                <button type="button" title="Move up" disabled={i === 0} onClick={() => moveShowcase(i, -1)} className="shrink-0 rounded-md bg-black/40 p-1.5 hover:bg-black/60 disabled:opacity-30"><ArrowUp className="size-3.5" /></button>
                <button type="button" title="Move down" disabled={i === draft.showcase.length - 1} onClick={() => moveShowcase(i, 1)} className="shrink-0 rounded-md bg-black/40 p-1.5 hover:bg-black/60 disabled:opacity-30"><ArrowDown className="size-3.5" /></button>
                <button type="button" title="Remove from showcase" onClick={() => set({ showcase: draft.showcase.filter((x) => x.id !== s.id) })} className="shrink-0 rounded-md bg-black/40 p-1.5 hover:bg-black/60"><Trash2 className="size-3.5" /></button>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <button type="button" disabled={uploading} onClick={() => { showcaseTarget.current = s.id; showcaseSongRef.current?.click(); }} className="rounded-md bg-black/40 px-2 py-1 text-xs font-semibold hover:bg-black/60 disabled:opacity-50">
                  {s.audioUrl ? "Replace audio" : "Attach audio"}
                </button>
                <button type="button" disabled={uploading} onClick={() => { showcaseTarget.current = s.id; showcaseCoverRef.current?.click(); }} className="rounded-md bg-black/40 px-2 py-1 text-xs font-semibold hover:bg-black/60 disabled:opacity-50">
                  {s.coverUrl ? "Replace cover" : "Add cover"}
                </button>
                <input value={s.storeUrl ?? ""} onChange={(e) => patchShowcase(s.id, { storeUrl: e.target.value || null })} placeholder="Store link (https://…)" aria-label={`Showcase song ${i + 1} store link`} className="min-w-40 flex-1 rounded-md bg-menu px-2 py-1 text-xs outline-none ring-accent/60 focus:ring-2" />
              </div>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={draft.showcase.length >= GENIUS_LIMITS.showcase}
              onClick={() => set({ showcase: [...draft.showcase, { id: crypto.randomUUID(), title: "", artist: draft.songArtist, coverUrl: null, audioUrl: null, releaseId: null, storeUrl: null }] })}
              className="flex items-center gap-1 rounded-md bg-hover px-2.5 py-1.5 text-xs font-semibold hover:bg-active disabled:opacity-40"
            >
              <Plus className="size-3.5" /> Add a song
            </button>
            {ownReleases === null ? (
              <button type="button" disabled={loadingReleases} onClick={() => void loadOwnReleases()} className="rounded-md bg-hover px-2.5 py-1.5 text-xs font-semibold hover:bg-active disabled:opacity-40">
                {loadingReleases ? "Loading…" : "Load my Studio releases"}
              </button>
            ) : (
              <select
                value=""
                aria-label="Add a showcase song from your releases"
                onChange={(e) => {
                  const r = ownReleases.find((x) => x.id === e.target.value);
                  if (!r) return;
                  if (draft.showcase.length >= GENIUS_LIMITS.showcase) return toast("Showcase is full", "error");
                  const firstStore = Object.values(r.store_links ?? {}).find((v) => typeof v === "string" && v.startsWith("https://")) ?? null;
                  set({ showcase: [...draft.showcase, { id: crypto.randomUUID(), title: r.title, artist: r.primary_artist_name, coverUrl: null, audioUrl: null, releaseId: r.id, storeUrl: firstStore }] });
                }}
                className="rounded-md bg-hover px-2 py-1.5 text-xs font-semibold outline-none"
              >
                <option value="">Add from my releases…</option>
                {ownReleases.map((r) => (
                  <option key={r.id} value={r.id}>{r.title} — {r.primary_artist_name}</option>
                ))}
              </select>
            )}
            <span className="text-[11px] text-sub">Visitors play attached audio right on your profile.</span>
          </div>
        </div>
        <input ref={showcaseSongRef} type="file" hidden accept=".mp3,.wav,.m4a,audio/mpeg,audio/wav,audio/x-m4a" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadShowcaseFile(f, "audio"); e.target.value = ""; }} />
        <input ref={showcaseCoverRef} type="file" hidden accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadShowcaseFile(f, "cover"); e.target.value = ""; }} />
      </div>

      <div>
        <Label>About this song & credits</Label>
        <textarea
          value={draft.aboutSong}
          onChange={(e) => set({ aboutSong: e.target.value })}
          rows={3}
          maxLength={GENIUS_LIMITS.aboutSongChars}
          placeholder="The story behind the profile song — shown under the lyrics on your Genius page."
          aria-label="About this song"
          className="w-full rounded-xl bg-rail p-3 text-sm outline-none ring-accent/60 focus:ring-2"
        />
        <div className="mt-2 space-y-1.5">
          {draft.credits.map((c, i) => (
            <div key={i} className="flex gap-1.5">
              <input value={c.name} onChange={(e) => set({ credits: draft.credits.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} placeholder="Name" aria-label={`Credit ${i + 1} name`} className="min-w-0 flex-1 rounded-md bg-rail px-2 py-1.5 text-sm outline-none ring-accent/60 focus:ring-2" />
              <input value={c.role} onChange={(e) => set({ credits: draft.credits.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)) })} placeholder="Role (Producer)" aria-label={`Credit ${i + 1} role`} className="w-36 shrink-0 rounded-md bg-rail px-2 py-1.5 text-sm outline-none ring-accent/60 focus:ring-2" />
              <button type="button" title="Remove credit" onClick={() => set({ credits: draft.credits.filter((_, j) => j !== i) })} className="shrink-0 rounded-md bg-rail p-1.5 hover:bg-hover"><X className="size-3.5" /></button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" disabled={draft.credits.length >= GENIUS_LIMITS.credits} onClick={() => set({ credits: [...draft.credits, { name: "", role: "" }] })} className="flex items-center gap-1 rounded-md bg-hover px-2.5 py-1.5 text-xs font-semibold hover:bg-active disabled:opacity-40">
              <Plus className="size-3.5" /> Add credit
            </button>
            {shieldWorks === null ? (
              <button type="button" onClick={() => { void listWorks().then(setShieldWorks).catch(() => toast("Couldn't load your Shield works", "error")); }} className="rounded-md bg-hover px-2.5 py-1.5 text-xs font-semibold hover:bg-active">
                Import credits from a Shield work…
              </button>
            ) : (
              <select value="" aria-label="Import credits from a Shield work" onChange={(e) => { if (e.target.value) importShieldCredits(e.target.value); }} className="rounded-md bg-hover px-2 py-1.5 text-xs font-semibold outline-none">
                <option value="">Pick a Shield work…</option>
                {shieldWorks.map((w) => (
                  <option key={w.id} value={w.id}>{w.title} ({(w.credits ?? []).length} credits)</option>
                ))}
              </select>
            )}
          </div>
        </div>
      </div>

      <div>
        <Label>Writer&apos;s pad — rhyme & flow check</Label>
        <textarea
          value={padText}
          onChange={(e) => setPadText(e.target.value)}
          rows={4}
          placeholder={"Paste a draft verse here — syllable estimates and the rhyme scheme appear per line. Nothing is saved."}
          aria-label="Writer's pad draft"
          className="w-full rounded-xl bg-rail p-3 font-mono text-[13px] outline-none ring-accent/60 focus:ring-2"
        />
        {padAnalysis.length > 0 && (
          <div className="mt-2 space-y-0.5 rounded-xl bg-rail p-2.5">
            {padAnalysis.map((l, i) => (
              <div key={i} className="flex items-baseline gap-2 text-[13px]">
                <span className="w-6 shrink-0 text-right font-mono text-[11px] text-sub tabular-nums">{l.syllables}</span>
                <span className="min-w-0 flex-1 truncate">{l.text}</span>
                {l.scheme && (
                  <span className="shrink-0 rounded px-1.5 py-0.5 font-mono text-[11px] font-bold" style={{ background: `hsl(${(l.scheme.charCodeAt(0) - 65) * 47 % 360} 60% 30%)`, color: "#fff" }}>{l.scheme}</span>
                )}
              </div>
            ))}
            <p className="pt-1 text-[11px] text-sub">
              <PenLine className="mr-1 inline size-3" />
              Syllables are estimates and the letters mark lines whose endings sound alike (heuristic — slant rhymes can slip through). Draft only: this pad never leaves the editor.
            </p>
          </div>
        )}
      </div>

      <div>
        <Label>Claim your artist profile</Label>
        <div className="rounded-xl bg-rail p-3">
          {draft.claim ? (
            <div className="space-y-2">
              <p className="flex items-center gap-1.5 text-sm font-semibold">
                <BadgeCheck className="size-4 text-emerald-400" /> Claimed artist: {draft.claim.artistName}
              </p>
              <p className="text-[11px] text-sub">
                Claimed on Nexus {draft.claim.claimedAt.slice(0, 10)} — this account holds a Studio release under this artist name, and that is exactly what the badge on your profile says. It is not a verification by any outside platform.
              </p>
              <p className="text-[11px] text-sub">{draft.releases.length} release{draft.releases.length === 1 ? "" : "s"} shown on your Genius page.</p>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" disabled={!ownReleases} onClick={() => draft.claim && void applyClaim(draft.claim.artistName)} className="rounded-md bg-hover px-2.5 py-1.5 text-xs font-semibold hover:bg-active disabled:opacity-40">
                  Refresh releases
                </button>
                {ownReleases === null && (
                  <button type="button" disabled={loadingReleases} onClick={() => void loadOwnReleases()} className="rounded-md bg-hover px-2.5 py-1.5 text-xs font-semibold hover:bg-active disabled:opacity-40">
                    {loadingReleases ? "Loading…" : "Load my Studio releases"}
                  </button>
                )}
                <button type="button" onClick={() => set({ claim: null, releases: [] })} className="rounded-md bg-black/40 px-2.5 py-1.5 text-xs font-semibold hover:bg-black/60">
                  Unclaim
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-sm text-sub">
                Claim the artist name on one of <strong className="text-txt">your own Studio releases</strong>. Your Genius page then shows that artist&apos;s releases with store links, and your profile gets a “Claimed artist” badge. Only claim names that are actually yours — the claim is backed by the release on this account.
              </p>
              {ownReleases === null ? (
                <button type="button" disabled={loadingReleases} onClick={() => void loadOwnReleases()} className="rounded-md bg-hover px-2.5 py-1.5 text-xs font-semibold hover:bg-active disabled:opacity-40">
                  {loadingReleases ? "Loading…" : "Load my Studio releases"}
                </button>
              ) : claimableArtistNames(ownReleases).length === 0 ? (
                <p className="text-[11px] text-sub">No releases found on this account yet — add one in Studio → Distribution first.</p>
              ) : (
                <div className="flex flex-wrap items-center gap-1.5">
                  <select value={claimArtist} onChange={(e) => setClaimArtist(e.target.value)} aria-label="Artist name to claim" className="rounded-md bg-menu px-2 py-1.5 text-sm outline-none">
                    <option value="">Pick your artist name…</option>
                    {claimableArtistNames(ownReleases).map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                  <button type="button" disabled={!claimArtist} onClick={() => void applyClaim(claimArtist)} className="flex items-center gap-1 rounded-md bg-accent px-2.5 py-1.5 text-xs font-bold text-white hover:bg-accent-2 disabled:opacity-40">
                    <BadgeCheck className="size-3.5" /> Claim & snapshot releases
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* THE one Save for the whole tab — sticky at the bottom of the
          Settings scroll view (safe-area padded) so it is always reachable
          on mobile and desktop alike, wherever you are in this long tab.
          It persists the song, title, artist, lyrics + sync times, lyric
          style, frame and every other field above in a single write. */}
      <div className="sticky bottom-0 z-20 -mx-4 border-t border-line bg-chat/95 px-4 pt-2 pb-safe-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border sm:px-3 sm:pb-3">
        <div className="flex items-center gap-2.5">
          <span aria-hidden className={cn("size-2 shrink-0 rounded-full", dirty ? "bg-amber-400" : "bg-emerald-400")} />
          <span className="min-w-0 flex-1 text-xs text-sub">
            {saving
              ? "Saving everything on this tab…"
              : dirty
                ? "Unsaved changes — song, lyrics, sync times, style, frame, VFX & highlight bar all save together."
                : "All changes saved — your profile shows the song, the synced animated lyrics, the style, the VFX and the highlight bar above."}
          </span>
          <button
            type="button"
            onClick={openPreview}
            className="flex shrink-0 touch-manipulation items-center gap-1.5 rounded-lg bg-hover px-3.5 py-2.5 text-sm font-bold hover:bg-active"
          >
            <Eye className="size-4" /> Preview
          </button>
          <button
            type="button"
            disabled={!dirty || saving}
            onClick={() => void save()}
            className="flex shrink-0 touch-manipulation items-center gap-1.5 rounded-lg bg-accent px-4 py-2.5 text-sm font-bold text-white hover:bg-accent-2 disabled:opacity-40"
          >
            <Save className="size-4" /> {saving ? "Saving…" : "Save Genius page"}
          </button>
        </div>
      </div>

      {/* Preview — the REAL profile GeniusPanel fed with the unsaved
          draft (exactly the payload Save would write, paste box folded
          in). Portaled to the top level so no Settings ancestor can clip
          it; full-screen on mobile. Closing it changes nothing: the
          draft, the dirty state and the saved profile are all untouched,
          and the panel records no stats while previewing. */}
      {previewPayload &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-[90] animate-fade bg-black/70 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-label="Genius page preview — not saved yet">
            <div className="mx-auto flex h-full w-full max-w-lg flex-col bg-chat shadow-2xl sm:my-6 sm:h-auto sm:max-h-[92dvh] sm:rounded-3xl sm:border sm:border-line">
              <div className="flex items-center gap-2 border-b border-line px-4 pt-safe-3 pb-3 sm:pt-3">
                <span className="flex min-w-0 flex-1 items-center gap-2 text-sm font-bold">
                  <Eye className="size-4 shrink-0 text-accent" />
                  <span className="truncate">Preview — not saved yet</span>
                </span>
                <button
                  type="button"
                  onClick={() => setPreviewPayload(null)}
                  aria-label="Close preview"
                  className="grid size-10 shrink-0 touch-manipulation place-items-center rounded-full bg-hover text-txt hover:bg-active"
                >
                  <X className="size-5" />
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
                <p className="mb-3 text-xs text-sub">
                  This is exactly how your Genius page will look on your profile — press play and watch the lyrics sync. Nothing here is saved until you press Save.
                </p>
                {!previewPayload.songUrl && (
                  <p className="mb-3 rounded-xl bg-rail px-3 py-2 text-xs text-sub">
                    No song attached yet — attach one above to hear the sync play; until then the lyrics below show exactly as visitors see them without audio.
                  </p>
                )}
                {hasGeniusContent(previewPayload) || previewPayload.songTitle || previewPayload.songArtist || previewPayload.aboutSong ? (
                  <GeniusPanel userId={me.id} previewGenius={previewPayload} />
                ) : (
                  <p className="rounded-xl bg-rail px-3 py-6 text-center text-sm text-sub">
                    Your Genius page is empty right now — add a song, a title or some lyrics and the preview will show them here, exactly as your profile will.
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 border-t border-line px-4 pt-3 pb-safe-3 sm:pb-3">
                <button
                  type="button"
                  onClick={() => setPreviewPayload(null)}
                  className="flex shrink-0 touch-manipulation items-center gap-1.5 rounded-lg bg-hover px-4 py-2.5 text-sm font-bold hover:bg-active"
                >
                  Back to editing
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    void save().then((ok) => {
                      if (ok) setPreviewPayload(null);
                    });
                  }}
                  className="flex flex-1 touch-manipulation items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-2.5 text-sm font-bold text-white hover:bg-accent-2 disabled:opacity-40"
                >
                  <Save className="size-4" /> {saving ? "Saving…" : "Save Genius page"}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

/* ── sync list ──────────────────────────────────────────────────────── */

/** Index-based row operations, all routed through the editor's setLines
 *  (so undo + the lyrics-box serialization stay in one place). Stable
 *  identities — see rowHandlers in the editor — so memoized rows can
 *  skip re-rendering when a sibling row changes. */
type SyncRowHandlers = {
  setText: (i: number, text: string) => void;
  setAlt: (i: number, alt: string) => void;
  stamp: (i: number) => void;
  nudge: (i: number, delta: number) => void;
  resync: (i: number) => void;
  setTime: (i: number, t: number | null) => void;
  insert: (i: number) => void;
  remove: (i: number) => void;
};

type SyncListProps = {
  lines: LyricLine[];
  wordMode: boolean;
  wordLineIdx: number | null;
  handlers: SyncRowHandlers;
  onPickWordLine: (i: number) => void;
};

/**
 * The tap-to-sync list, memoized: the preview player's clock re-renders
 * the editor several times a second while the song plays, and re-rendering
 * ~120 rows with it made taps and typing in the list janky on phones (and
 * could drop focus mid-edit). The list now only re-renders when the lines
 * themselves change; rows are memoized too (1.94.0) and receive stable
 * index-based handlers, so editing one row no longer re-renders the rest.
 */
const SyncList = memo(function SyncList({ lines, wordMode, wordLineIdx, handlers, onPickWordLine }: SyncListProps) {
  return (
    <div className="mt-2 max-h-56 space-y-1 overflow-y-auto pr-1">
      {lines.map((l, i) => (
        <SyncRow key={i} line={l} index={i} wordMode={wordMode} wordTarget={wordLineIdx === i} handlers={handlers} onPickWordLine={onPickWordLine} />
      ))}
    </div>
  );
});

const SyncRow = memo(function SyncRow({
  line: l,
  index: i,
  wordMode,
  wordTarget,
  handlers,
  onPickWordLine,
}: {
  line: LyricLine;
  index: number;
  wordMode: boolean;
  wordTarget: boolean;
  handlers: SyncRowHandlers;
  onPickWordLine: (i: number) => void;
}) {
  // The time field is locally editable text: it mirrors the line's stamp
  // when that changes from outside (stamp/nudge/resync), commits on blur or
  // Enter, and — new — an emptied field CLEARS the line's sync time.
  const [timeText, setTimeText] = useState(() => (l.t == null ? "" : formatLrcTime(l.t).slice(1, -1)));
  const stampedRef = useRef(l.t);
  useEffect(() => {
    if (l.t !== stampedRef.current) {
      stampedRef.current = l.t;
      setTimeText(l.t == null ? "" : formatLrcTime(l.t).slice(1, -1));
    }
  }, [l.t]);
  const commitTime = () => {
    const v = timeText.trim();
    if (v === "") {
      if (l.t != null) handlers.setTime(i, null);
      return;
    }
    const t = parseManualTime(v);
    if (t == null) {
      toast("Use mm:ss (e.g. 1:05) — or empty the field to clear the sync", "error");
      setTimeText(l.t == null ? "" : formatLrcTime(l.t).slice(1, -1));
      return;
    }
    if (t !== l.t) handlers.setTime(i, t);
  };
  return (
    <div className={cn("rounded-lg p-1", wordMode && wordTarget && "bg-accent/10")}>
      <div className="flex flex-wrap items-center gap-1.5">
        <input
          value={timeText}
          onChange={(e) => setTimeText(e.target.value)}
          onBlur={commitTime}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
          }}
          placeholder="mm:ss"
          aria-label={`Time for line ${i + 1}`}
          title="Line start time — empty the field and tap away to clear the sync"
          className="w-[4.5rem] shrink-0 rounded-md bg-rail px-2 py-2 font-mono text-xs outline-none ring-accent/60 focus:ring-2"
        />
        <input
          value={l.text}
          onChange={(e) => handlers.setText(i, e.target.value)}
          aria-label={`Lyric line ${i + 1}`}
          className="min-w-0 flex-1 rounded-md bg-rail px-2 py-2 text-sm outline-none ring-accent/60 focus:ring-2"
        />
        <button type="button" title="Stamp with the current playback time" aria-label={`Stamp line ${i + 1} at the current playback time`} onClick={() => handlers.stamp(i)} className="shrink-0 touch-manipulation rounded-md bg-black/40 px-2.5 py-2 text-xs hover:bg-black/60">
          <Timer className="size-4" />
        </button>
        <button type="button" title="Nudge 0.1s earlier" aria-label={`Nudge line ${i + 1} 0.1 seconds earlier`} onClick={() => handlers.nudge(i, -0.1)} className="shrink-0 touch-manipulation rounded-md bg-black/40 px-2 py-2 text-[11px] font-semibold hover:bg-black/60">−0.1</button>
        <button type="button" title="Nudge 0.1s later" aria-label={`Nudge line ${i + 1} 0.1 seconds later`} onClick={() => handlers.nudge(i, 0.1)} className="shrink-0 touch-manipulation rounded-md bg-black/40 px-2 py-2 text-[11px] font-semibold hover:bg-black/60">+0.1</button>
        <button type="button" title="Set this line to the current time and shift every line after it by the same amount" onClick={() => handlers.resync(i)} className="shrink-0 touch-manipulation rounded-md bg-black/40 px-2 py-2 text-[11px] font-semibold hover:bg-black/60">
          Resync from here
        </button>
        {wordMode && (
          <button type="button" title="Word-sync this line" onClick={() => onPickWordLine(i)} className={cn("shrink-0 touch-manipulation rounded-md px-2 py-2 text-[11px] font-semibold", wordTarget ? "bg-accent text-white" : "bg-black/40 hover:bg-black/60")}>
            Words
          </button>
        )}
        <button type="button" title="Insert a new line below this one" aria-label={`Insert line below line ${i + 1}`} onClick={() => handlers.insert(i)} className="shrink-0 touch-manipulation rounded-md bg-black/40 px-2 py-2 text-xs hover:bg-black/60">
          <Plus className="size-4" />
        </button>
        <button type="button" title="Delete line" aria-label={`Delete line ${i + 1}`} onClick={() => handlers.remove(i)} className="shrink-0 touch-manipulation rounded-md bg-black/40 px-2 py-2 text-xs hover:bg-black/60">
          <Trash2 className="size-4" />
        </button>
      </div>
      <input
        value={l.alt ?? ""}
        onChange={(e) => handlers.setAlt(i, e.target.value)}
        placeholder="Translation / alt line (optional)"
        aria-label={`Translation for line ${i + 1}`}
        maxLength={200}
        className="mt-1 ml-[5.25rem] w-[calc(100%-5.25rem)] rounded-md bg-rail px-2 py-1 text-xs italic outline-none ring-accent/60 placeholder:not-italic focus:ring-2"
      />
    </div>
  );
});
