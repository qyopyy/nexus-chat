"use client";

import { useEffect, useState } from "react";
import { Cloud, Download, History, Loader2, Music2, PlaySquare, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { toast } from "@/store/app";
import { cn } from "@/lib/utils";
import {
  DOWNLOAD_HISTORY_KEY,
  MP3_QUALITIES,
  downloadFileBase,
  downloadLinkError,
  formatDuration,
  parseDownloadLink,
  pushHistory,
  withId3Tags,
  type DownloadHistoryItem,
  type DownloadSource,
  type Mp3Quality,
} from "@/lib/mp3Downloader";
import {
  connectSoundCloud,
  downloadSoundCloud,
  resolveSoundCloud,
  soundCloudStatus,
  type SoundCloudCard,
} from "@/lib/soundcloudClient";
import { convertOwnedAudio, deliverConvertedFile } from "@/lib/acetateConvert";

type YtMeta = { title: string; artist: string | null; thumbnail: string | null; url: string };
type Phase = "idle" | "checking" | "downloading" | "converting" | "saving";

const PHASE_LABEL: Record<Exclude<Phase, "idle">, string> = {
  checking: "Checking link…",
  downloading: "Downloading audio…",
  converting: "Converting to MP3…",
  saving: "Opening save sheet…",
};

async function bearer() {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Sign in required");
  return token;
}

export default function Mp3Downloader() {
  const [source, setSource] = useState<DownloadSource>("youtube");
  const [url, setUrl] = useState("");
  const [quality, setQuality] = useState<Mp3Quality>(320);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [ytMeta, setYtMeta] = useState<YtMeta | null>(null);
  const [extractorReady, setExtractorReady] = useState<boolean | null>(null);
  const [scCard, setScCard] = useState<SoundCloudCard | null>(null);
  const [scConnected, setScConnected] = useState<boolean | null>(null);
  const [history, setHistory] = useState<DownloadHistoryItem[]>([]);
  const [historyQuery, setHistoryQuery] = useState("");
  const visibleHistory = history.filter((h) => {
    const q = historyQuery.trim().toLowerCase();
    return !q || h.title.toLowerCase().includes(q) || (h.artist ?? "").toLowerCase().includes(q);
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(DOWNLOAD_HISTORY_KEY);
      if (raw) setHistory(JSON.parse(raw) as DownloadHistoryItem[]);
    } catch {
      /* fresh history */
    }
    soundCloudStatus()
      .then((s) => setScConnected(!!s.connected))
      .catch(() => setScConnected(false));
  }, []);

  const busy = phase !== "idle";

  function remember(item: DownloadHistoryItem) {
    setHistory((prev) => {
      const next = pushHistory(prev, item);
      try {
        localStorage.setItem(DOWNLOAD_HISTORY_KEY, JSON.stringify(next));
      } catch {
        /* storage full/blocked */
      }
      return next;
    });
  }

  function reset(next?: DownloadSource) {
    if (next) setSource(next);
    setError(null);
    setYtMeta(null);
    setScCard(null);
  }

  async function check() {
    const parsed = parseDownloadLink(url);
    if (!parsed || parsed.source !== source) {
      setError(downloadLinkError(url, source));
      return;
    }
    setError(null);
    setPhase("checking");
    try {
      if (source === "youtube") {
        const token = await bearer();
        const res = await fetch("/api/music/mp3-downloader", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ url: parsed.url, action: "meta" }),
        });
        const data = (await res.json().catch(() => ({}))) as { meta?: YtMeta; extractorReady?: boolean; error?: string };
        if (!res.ok || !data.meta) throw new Error(data.error || "YouTube didn't return that video.");
        setYtMeta(data.meta);
        setExtractorReady(!!data.extractorReady);
      } else {
        const card = await resolveSoundCloud(parsed.url);
        setScCard(card);
        setScConnected(true);
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : "Couldn't check that link.";
      if (/connect soundcloud/i.test(message)) setScConnected(false);
      setError(message);
    } finally {
      setPhase("idle");
    }
  }

  async function saveMp3(file: File, item: Omit<DownloadHistoryItem, "at">) {
    setPhase("saving");
    await deliverConvertedFile(file);
    remember({ ...item, at: Date.now() });
    toast("Saved — pick “Save to Files” if the share sheet is open");
  }

  async function downloadYouTube() {
    if (!ytMeta) return;
    setError(null);
    setPhase("downloading");
    try {
      const token = await bearer();
      const res = await fetch("/api/music/mp3-downloader", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ url: ytMeta.url, action: "download", quality: quality === "original" ? 320 : quality }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "Download failed.");
      }
      const blob = await res.blob();
      const name = `${downloadFileBase(ytMeta.title, ytMeta.artist)}.mp3`;
      await saveMp3(new File([blob], name, { type: "audio/mpeg" }), {
        source: "youtube",
        title: ytMeta.title,
        artist: ytMeta.artist,
        url: ytMeta.url,
        quality: `${quality === "original" ? 320 : quality} kbps`,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Download failed.");
    } finally {
      setPhase("idle");
    }
  }

  async function downloadSoundCloudTrack() {
    if (!scCard) return;
    setError(null);
    setPhase("downloading");
    try {
      const got = await downloadSoundCloud(scCard.id);
      const base = downloadFileBase(got.title, got.artist);
      let file: File;
      let qualityLabel = "Original";
      if (quality === "original") {
        file = got.file;
      } else {
        setPhase("converting");
        try {
          const converted = await convertOwnedAudio(got.file, base, { format: "mp3", kbps: quality });
          const bytes = new Uint8Array(await converted.arrayBuffer());
          file = new File([withId3Tags(bytes, got.title, got.artist) as BlobPart], `${base}.mp3`, { type: "audio/mpeg" });
          qualityLabel = `${quality} kbps`;
        } catch {
          // Long/large masters can't convert in-browser; deliver the official original instead.
          file = got.file;
          toast("Too long to convert here — saving the original file instead");
        }
      }
      await saveMp3(file, {
        source: "soundcloud",
        title: got.title,
        artist: got.artist || null,
        url: scCard.permalink,
        quality: qualityLabel,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Download failed.");
    } finally {
      setPhase("idle");
    }
  }

  const preview =
    source === "youtube" && ytMeta
      ? { title: ytMeta.title, artist: ytMeta.artist, art: ytMeta.thumbnail, duration: null as string | null, note: null as string | null }
      : source === "soundcloud" && scCard
        ? {
            title: scCard.title,
            artist: scCard.artist,
            art: scCard.artwork,
            duration: formatDuration(scCard.durationMs),
            note: scCard.canImport ? (scCard.own ? "Your track — official download" : "Download enabled by the artist") : scCard.reason,
          }
        : null;
  const canDownload =
    !!preview && !busy && (source === "youtube" ? extractorReady !== false : !!scCard?.canImport);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2" role="tablist" aria-label="Download source">
        <button
          role="tab"
          aria-selected={source === "youtube"}
          onClick={() => reset("youtube")}
          className={cn(
            "flex items-center justify-center gap-2 rounded-2xl bg-side p-3 text-sm font-semibold ring-accent hover:bg-hover",
            source === "youtube" && "ring-2",
          )}
        >
          <PlaySquare className="size-5 text-[#FF0033]" /> YouTube MP3
        </button>
        <button
          role="tab"
          aria-selected={source === "soundcloud"}
          onClick={() => reset("soundcloud")}
          className={cn(
            "flex items-center justify-center gap-2 rounded-2xl bg-side p-3 text-sm font-semibold ring-accent hover:bg-hover",
            source === "soundcloud" && "ring-2",
          )}
        >
          <Cloud className="size-5 text-[#FF5500]" /> SoundCloud MP3
        </button>
      </div>

      <div className="space-y-3 rounded-2xl bg-side p-4">
        <label className="block text-sm font-semibold" htmlFor="mp3-url">
          {source === "youtube" ? "YouTube link" : "SoundCloud track link"}
        </label>
        <div className="flex gap-2">
          <input
            id="mp3-url"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setError(null);
              setYtMeta(null);
              setScCard(null);
            }}
            onKeyDown={(e) => e.key === "Enter" && !busy && check()}
            placeholder={source === "youtube" ? "https://www.youtube.com/watch?v=…" : "https://soundcloud.com/you/your-beat"}
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            className="min-w-0 flex-1 rounded-xl bg-main px-3 py-2.5 text-sm outline-none ring-accent focus:ring-2"
          />
          <button
            onClick={check}
            disabled={busy}
            className="shrink-0 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {phase === "checking" ? <Loader2 className="size-4 animate-spin" /> : "Check"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-sub">Quality</span>
          {MP3_QUALITIES.filter((q) => source === "soundcloud" || q.value !== "original").map((q) => (
            <button
              key={String(q.value)}
              onClick={() => setQuality(q.value)}
              aria-pressed={quality === q.value}
              className={cn(
                "rounded-full bg-main px-3 py-1.5 text-xs font-semibold ring-accent hover:bg-hover",
                quality === q.value && "ring-2",
              )}
            >
              {q.label}
            </button>
          ))}
        </div>

        {source === "soundcloud" && scConnected === false && (
          <div className="rounded-xl bg-main p-3 text-sm">
            <p className="text-sub">Connect your SoundCloud to download your own tracks and beats with the official download.</p>
            <button
              onClick={() => connectSoundCloud().catch((e) => setError(e instanceof Error ? e.message : "Connect failed"))}
              className="mt-2 rounded-xl bg-[#FF5500] px-4 py-2 text-sm font-semibold text-white"
            >
              Connect SoundCloud
            </button>
          </div>
        )}

        {error && (
          <p role="alert" className="rounded-xl bg-main p-3 text-sm text-red-400">
            {error}
          </p>
        )}

        {preview && (
          <div className="flex items-center gap-3 rounded-xl bg-main p-3">
            {preview.art ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview.art} alt="" className="size-14 shrink-0 rounded-lg object-cover" />
            ) : (
              <span className="grid size-14 shrink-0 place-items-center rounded-lg bg-side">
                <Music2 className="size-6 text-sub" />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{preview.title}</p>
              <p className="truncate text-xs text-sub">
                {[preview.artist, preview.duration].filter(Boolean).join(" · ") || "—"}
              </p>
              {preview.note && <p className="truncate text-xs text-sub">{preview.note}</p>}
              {source === "youtube" && extractorReady === false && (
                <p className="text-xs text-amber-400">
                  YouTube extraction isn't switched on yet — Martin needs to set COBALT_API_URL (see .env.example).
                </p>
              )}
            </div>
            <button
              onClick={source === "youtube" ? downloadYouTube : downloadSoundCloudTrack}
              disabled={!canDownload}
              className="flex shrink-0 items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy && phase !== "checking" ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
              MP3
            </button>
          </div>
        )}

        {busy && phase !== "checking" && <p className="text-sm text-sub">{PHASE_LABEL[phase]}</p>}
        <p className="text-xs text-sub">
          For your own tracks, beats and content you have the rights to download. SoundCloud uses the official download
          (your tracks, or tracks where the artist enabled downloads) — never the stream.
        </p>
      </div>

      {history.length > 0 && (
        <div className="space-y-2 rounded-2xl bg-side p-4">
          <div className="flex items-center gap-2">
            <p className="flex flex-1 items-center gap-2 text-sm font-semibold">
              <History className="size-4" /> Recent downloads
            </p>
            <button
              onClick={() => {
                setHistory([]);
                try { localStorage.removeItem(DOWNLOAD_HISTORY_KEY); } catch { /* ignore */ }
              }}
              className="text-xs font-semibold text-dnd"
            >
              Clear all
            </button>
          </div>
          <input
            value={historyQuery}
            onChange={(e) => setHistoryQuery(e.target.value)}
            placeholder="Search downloads by title or artist…"
            className="w-full rounded-lg bg-main px-3 py-2 text-sm outline-none"
            aria-label="Search download history"
          />
          {visibleHistory.length === 0 && <p className="text-xs text-sub">Nothing matches “{historyQuery}”.</p>}
          {visibleHistory.map((h) => (
            <div key={`${h.url}-${h.quality}-${h.at}`} className="flex w-full items-center gap-3 rounded-xl bg-main p-3 hover:bg-hover">
              <button
                onClick={() => {
                  reset(h.source);
                  setUrl(h.url);
                }}
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
                title="Load this link again to re-download"
              >
                {h.source === "youtube" ? (
                  <PlaySquare className="size-5 shrink-0 text-[#FF0033]" />
                ) : (
                  <Cloud className="size-5 shrink-0 text-[#FF5500]" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{h.title}</span>
                  <span className="block truncate text-xs text-sub">
                    {[h.artist, h.quality, new Date(h.at).toLocaleDateString()].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </button>
              <button
                aria-label={`Remove ${h.title} from history`}
                onClick={() => {
                  setHistory((prev) => {
                    const next = prev.filter((x) => !(x.url === h.url && x.at === h.at));
                    try { localStorage.setItem(DOWNLOAD_HISTORY_KEY, JSON.stringify(next)); } catch { /* ignore */ }
                    return next;
                  });
                }}
                className="grid size-7 shrink-0 place-items-center rounded-full text-sub hover:text-dnd"
              >
                <X className="size-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
