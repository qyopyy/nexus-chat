"use client";

// Drive Lyrics (1.68.0) — the Genius lyrics engine (lib/genius.ts) inside
// the Drive player. Sources, in order: a `.lrc` sidecar in Drive, lyrics
// embedded in the MP3 (ID3 USLT), the user's own Genius profile song when
// artist/title match, then lyrics pasted on this device. There is no
// external lyrics API in Nexus and none is added — when nothing is found
// the section says so plainly and offers the paste box. Loading is fully
// async and never touches playback.

import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, MicVocal, Pencil, Trash2 } from "lucide-react";
import { vaultUrl, type VaultFile } from "@/lib/protect";
import { isMp3File, parseId3v2 } from "@/lib/mp3Cover";
import { activeLineIndex, geniusFromAppearance } from "@/lib/genius";
import {
  id3LyricsText,
  id3TextFrames,
  identityKey,
  loadLyricsCache,
  lrcSidecarFor,
  lyricsFromText,
  parseTrackIdentity,
  saveLyricsEntry,
  type DriveLyricsEntry,
  type DriveLyricsSource,
} from "@/lib/driveLyrics";
import { useApp } from "@/store/app";
import { cn } from "@/lib/utils";

const SOURCE_LABEL: Record<DriveLyricsSource, string> = {
  lrc: "Synced lyrics · .lrc file in Drive",
  id3: "Lyrics embedded in the file",
  genius: "From your Genius page",
  device: "Saved on this device",
};

/** First ~1.5 MB of a file — enough for an ID3 tag — without downloading a whole album. */
async function fetchHead(url: string, max = 1_500_000): Promise<Uint8Array | null> {
  try {
    const res = await fetch(url, { headers: { Range: `bytes=0-${max - 1}` } });
    if (!res.ok && res.status !== 206) return null;
    const reader = res.body?.getReader();
    if (!reader) {
      const buf = new Uint8Array(await res.arrayBuffer());
      return buf.subarray(0, max);
    }
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      total += value.length;
      if (total >= max) {
        void reader.cancel().catch(() => undefined);
        break;
      }
    }
    const out = new Uint8Array(Math.min(total, max));
    let p = 0;
    for (const c of chunks) {
      const take = Math.min(c.length, out.length - p);
      out.set(c.subarray(0, take), p);
      p += take;
      if (p >= out.length) break;
    }
    return out;
  } catch {
    return null;
  }
}

type State = { kind: "loading" } | { kind: "none" } | { kind: "found"; entry: DriveLyricsEntry };

export function DriveLyrics({ f, allFiles, currentTime, onSeek }: { f: VaultFile; allFiles: VaultFile[]; currentTime: number; onSeek: (t: number) => void }) {
  const myProfile = useApp((s) => (s.userId ? s.profiles[s.userId] : undefined));
  const [state, setState] = useState<State>({ kind: "loading" });
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const lineRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const identity = useMemo(() => parseTrackIdentity(f), [f]);

  useEffect(() => {
    let dead = false;
    setState({ kind: "loading" });
    setEditing(false);
    void (async () => {
      const cached = loadLyricsCache()[f.id];
      if (cached) {
        if (!dead) setState({ kind: "found", entry: cached });
        return;
      }
      // 1) .lrc sidecar in Drive
      const sidecar = lrcSidecarFor(allFiles, f, identity);
      if (sidecar) {
        const u = await vaultUrl(sidecar);
        const text = u ? await fetch(u).then((r) => (r.ok ? r.text() : "")).catch(() => "") : "";
        const got = lyricsFromText(text);
        if (!dead && got.lines.length) {
          const entry: DriveLyricsEntry = { lines: got.lines, source: "lrc", at: Date.now() };
          saveLyricsEntry(f.id, entry);
          return setState({ kind: "found", entry });
        }
      }
      // 2) ID3: embedded lyrics, and tag title/artist when the row has none
      if (isMp3File(f.name, f.mime)) {
        const u = await vaultUrl(f);
        const head = u ? await fetchHead(u) : null;
        const tag = head ? (() => { try { return parseId3v2(head); } catch { return null; } })() : null;
        const embedded = id3LyricsText(tag);
        if (!dead && embedded) {
          const got = lyricsFromText(embedded);
          if (got.lines.length) {
            const entry: DriveLyricsEntry = { lines: got.lines, source: "id3", at: Date.now() };
            saveLyricsEntry(f.id, entry);
            return setState({ kind: "found", entry });
          }
        }
        // (tag title/artist refine the Genius match below when the row lacks them)
        if (tag && !f.title && !f.artist) {
          const t = id3TextFrames(tag);
          if (t.title) identity.title = t.title;
          if (t.artist) identity.artist = t.artist;
        }
      }
      // 3) my own Genius page song, when it's this track
      const genius = geniusFromAppearance(myProfile?.appearance as Record<string, unknown> | undefined);
      if (!dead && genius.lines.length && genius.songTitle && identityKey({ title: genius.songTitle, artist: genius.songArtist }) === identityKey(identity)) {
        const entry: DriveLyricsEntry = { lines: genius.lines, source: "genius", at: Date.now() };
        saveLyricsEntry(f.id, entry);
        return setState({ kind: "found", entry });
      }
      if (!dead) setState({ kind: "none" });
    })();
    return () => {
      dead = true;
    };
    // identity is derived from f; allFiles identity matters only via the sidecar lookup
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.id]);

  const lines = state.kind === "found" ? state.entry.lines : [];
  const synced = lines.some((l) => l.t != null);
  const active = synced ? activeLineIndex(lines, currentTime) : -1;

  useEffect(() => {
    if (active >= 0) lineRefs.current[active]?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [active]);

  const saveDraft = () => {
    const got = lyricsFromText(draft);
    if (!got.lines.length) return;
    const entry: DriveLyricsEntry = { lines: got.lines, source: "device", at: Date.now() };
    saveLyricsEntry(f.id, entry);
    setState({ kind: "found", entry });
    setEditing(false);
  };

  return (
    <section aria-label="Lyrics" className="mt-1 rounded-3xl bg-white/5 p-4">
      <div className="flex items-center gap-2">
        <MicVocal className="size-4 text-[#b79cff]" />
        <h3 className="text-sm font-bold tracking-wide">Lyrics</h3>
        {state.kind === "found" && <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-white/70">{SOURCE_LABEL[state.entry.source]}</span>}
        <span className="ml-auto" />
        {state.kind === "found" && state.entry.source === "device" && (
          <>
            <button onClick={() => { setDraft(lines.map((l) => l.text).join("\n")); setEditing(true); }} className="grid size-7 place-items-center rounded-full bg-white/10" aria-label="Edit lyrics">
              <Pencil className="size-3.5" />
            </button>
            <button
              onClick={() => { saveLyricsEntry(f.id, null); setState({ kind: "none" }); }}
              className="grid size-7 place-items-center rounded-full bg-white/10"
              aria-label="Remove saved lyrics"
            >
              <Trash2 className="size-3.5" />
            </button>
          </>
        )}
      </div>

      {state.kind === "loading" && (
        <p className="mt-3 inline-flex items-center gap-2 text-xs text-white/50">
          <Loader2 className="size-3.5 animate-spin" /> Looking for lyrics…
        </p>
      )}

      {state.kind === "none" && !editing && (
        <div className="mt-2 text-xs leading-relaxed text-white/55">
          <p>
            No lyrics found for this track yet. Nexus checks a synced <b className="text-white/80">.lrc file next to the track in Drive</b>, lyrics <b className="text-white/80">embedded in the MP3</b>, and <b className="text-white/80">your Genius page</b> — none matched.
          </p>
          <button onClick={() => { setDraft(""); setEditing(true); }} className="mt-2.5 rounded-full bg-[#7c5cff] px-3.5 py-1.5 text-xs font-bold text-white">
            Add lyrics
          </button>
        </div>
      )}

      {editing && (
        <div className="mt-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={8}
            autoFocus
            placeholder={"Paste lyrics here — plain text, or LRC with [mm:ss] tags for karaoke sync.\nOnly add lyrics you wrote or have the rights to."}
            className="w-full rounded-2xl bg-black/40 p-3 text-sm leading-relaxed text-white outline-none ring-1 ring-white/15 placeholder:text-white/35 focus:ring-[#7c5cff]"
            aria-label="Lyrics text"
          />
          <div className="mt-2 flex gap-2">
            <button onClick={saveDraft} disabled={!draft.trim()} className="rounded-full bg-white px-4 py-1.5 text-xs font-bold text-black disabled:opacity-40">
              Save on this device
            </button>
            <button onClick={() => setEditing(false)} className="rounded-full bg-white/10 px-4 py-1.5 text-xs font-bold">
              Cancel
            </button>
          </div>
        </div>
      )}

      {state.kind === "found" && !editing && (
        <div className="mt-2 max-h-72 space-y-1 overflow-y-auto pr-1" role="list" aria-label={synced ? "Synced lyrics — tap a line to jump" : "Lyrics"}>
          {lines.map((l, i) => (
            <button
              key={i}
              ref={(el) => {
                lineRefs.current[i] = el;
              }}
              disabled={l.t == null}
              onClick={() => l.t != null && onSeek(l.t)}
              className={cn(
                "block w-full rounded-lg px-2 py-1 text-left text-[15px] leading-snug transition-colors",
                l.t == null ? "cursor-default text-white/75" : i === active ? "bg-[#7c5cff]/25 font-bold text-white" : "text-white/50 hover:text-white/85",
              )}
            >
              {l.text}
              {l.alt && <span className="block text-xs font-normal text-white/40">{l.alt}</span>}
            </button>
          ))}
          <p className="px-2 pt-1 text-[10px] text-white/35">{synced ? "Synced with playback — tap a line to jump there." : "Plain lyrics (no timing). Add an .lrc sidecar in Drive for karaoke sync."}</p>
        </div>
      )}
    </section>
  );
}
