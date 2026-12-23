"use client";

import { useEffect, useState } from "react";
import { ImagePlus, Link2, Play, Search, Star, X } from "lucide-react";
import {
  GIF_CATEGORIES,
  STARTER_GIFS,
  filterGifs,
  gifRenderMode,
  gifsForTab,
  isGifFavorite,
  isValidGifUrl,
  loadGifFavorites,
  loadGifRecents,
  toggleGifFavorite,
  type GifItem,
  type GifTab,
} from "@/lib/gifs";
import { usePrefs } from "@/lib/prefs";
import { useAppearance } from "@/store/appearance";
import { connectionHints, effectiveDataSaver } from "@/lib/dataSaver";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/lib/useMobile";
import Sheet from "../ui/Sheet";

/* ── picker (composer) ──────────────────────────────────────────────── */

type GifResponse = { provider: "giphy" | "google" | "none"; results: GifItem[]; savingQuota?: boolean };

/**
 * Session cache (module-level on purpose): it survives the picker being
 * closed and reopened, so reopening — or switching tabs and back — never
 * re-calls /api/gifs for something this session already fetched. The
 * provider plan allows ~100 calls/hour for ALL users, so the client
 * treats every route call as precious too (1.48.0).
 */
const sessionGifCache = new Map<string, GifResponse>();

export function GifPicker({ onPick, onClose }: { onPick: (gif: GifItem) => void; onClose: () => void }) {
  const mobile = useIsMobile();
  const [tab, setTab] = useState<GifTab>("trending");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GifItem[]>(STARTER_GIFS);
  const [provider, setProvider] = useState<"giphy" | "google" | "none">("none");
  const [savingQuota, setSavingQuota] = useState(false);
  const [loading, setLoading] = useState(false);
  const [favs, setFavs] = useState<GifItem[]>(() => loadGifFavorites());
  const [recents] = useState<GifItem[]>(() => loadGifRecents());
  const [broken, setBroken] = useState<Set<string>>(new Set());
  const [paste, setPaste] = useState("");
  const [pasteError, setPasteError] = useState("");

  // debounced live search (server decides the provider; none → starter pack)
  useEffect(() => {
    const q = query.trim();
    const cached = sessionGifCache.get(q.toLowerCase());
    if (cached) {
      setResults(cached.provider === "none" && q ? filterGifs(STARTER_GIFS, q) : cached.results);
      setProvider(cached.provider);
      setSavingQuota(!!cached.savingQuota);
      return;
    }
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/gifs${q ? `?q=${encodeURIComponent(q)}` : ""}`);
        const j = (await r.json()) as GifResponse;
        setProvider(j.provider);
        setSavingQuota(!!j.savingQuota);
        const list = j.provider === "none" && q ? filterGifs(STARTER_GIFS, q) : j.results;
        sessionGifCache.set(q.toLowerCase(), { ...j, results: list });
        setResults(list);
      } catch {
        setResults(filterGifs(STARTER_GIFS, q));
      } finally {
        setLoading(false);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [query]);

  const shown = gifsForTab(tab, { trending: results, favorites: favs, recents }).filter((g) => !broken.has(g.id));

  const sendPaste = () => {
    const url = paste.trim();
    if (!isValidGifUrl(url)) {
      setPasteError("Paste a direct https link to a .gif, .webp or .mp4 (e.g. from Giphy or Tenor).");
      return;
    }
    onPick({ id: `paste-${url}`, url, title: "GIF", source: "paste" });
  };

  const body = (
    <>
      <div className="flex min-w-0 items-center gap-2 p-2.5 pb-1.5">
        <div className="relative min-w-0 flex-1">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-sub" />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setTab("trending");
            }}
            placeholder="Search GIFs…"
            aria-label="Search GIFs"
            className="w-full rounded-full bg-rail py-2 pr-3 pl-9 text-sm outline-none ring-accent/60 placeholder:text-sub focus:ring-2"
          />
        </div>
        <button type="button" onClick={onClose} className="grid size-9 shrink-0 place-items-center rounded-full text-sub hover:bg-hover hover:text-txt" aria-label="Close GIF picker">
          <X className="size-5" />
        </button>
      </div>

      <div className="no-scrollbar flex min-w-0 gap-1 overflow-x-auto px-2.5 pb-1.5" role="tablist" aria-label="GIF lists">
        {(["trending", "favorites", "recents"] as GifTab[]).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn("shrink-0 rounded-full px-3 py-1.5 text-xs font-bold capitalize transition", tab === t ? "bg-accent text-white" : "bg-rail text-sub hover:text-txt")}
          >
            {t === "favorites" ? "★ Favorites" : t}
          </button>
        ))}
        {tab === "trending" &&
          GIF_CATEGORIES.slice(1, 6).map((c) => (
            <button key={c} onClick={() => setQuery(c)} className="shrink-0 rounded-full bg-rail px-3 py-1.5 text-xs font-semibold text-sub transition hover:text-txt">
              {c}
            </button>
          ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2.5 pt-1">
        {loading && <div className="py-6 text-center text-sm text-sub">Loading GIFs…</div>}
        {!loading && shown.length === 0 && (
          <div className="px-3 py-6 text-center text-sm text-sub">
            {tab === "favorites" ? "No favorites yet — star a GIF to keep it here." : tab === "recents" ? "GIFs you send will show up here." : "No GIFs found. Try another word, or paste a GIF link below."}
          </div>
        )}
        <div className="grid grid-cols-2 gap-1.5 min-[361px]:grid-cols-3">
          {shown.map((g) => (
            <div key={g.id} className="group relative overflow-hidden rounded-lg bg-rail">
              <button type="button" className="block w-full" onClick={() => onPick(g)} aria-label={`Send GIF: ${g.title}`}>
                <img
                  src={g.preview ?? g.url}
                  alt={g.title}
                  loading="lazy"
                  className="aspect-[4/3] w-full object-cover"
                  onError={() => setBroken((s) => new Set(s).add(g.id))}
                />
              </button>
              <button
                type="button"
                aria-label={isGifFavorite(favs, g.url) ? "Remove from favorites" : "Add to favorites"}
                aria-pressed={isGifFavorite(favs, g.url)}
                onClick={() => setFavs(toggleGifFavorite(favs, g))}
                className={cn(
                  "absolute top-1 right-1 grid size-7 place-items-center rounded-full bg-black/55 text-white transition",
                  isGifFavorite(favs, g.url) ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus:opacity-100",
                )}
              >
                <Star className={cn("size-4", isGifFavorite(favs, g.url) && "fill-yellow-300 text-yellow-300")} />
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="border-t border-white/5 p-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <Link2 className="size-4 shrink-0 text-sub" />
          <input
            value={paste}
            onChange={(e) => {
              setPaste(e.target.value);
              setPasteError("");
            }}
            onKeyDown={(e) => e.key === "Enter" && sendPaste()}
            placeholder="Paste a GIF link…"
            aria-label="Paste a GIF link"
            className="min-w-0 flex-1 rounded-full bg-rail px-3 py-1.5 text-sm outline-none ring-accent/60 placeholder:text-sub focus:ring-2"
          />
          <button type="button" onClick={sendPaste} className="shrink-0 rounded-full bg-accent px-3 py-1.5 text-xs font-bold text-white">
            Send
          </button>
        </div>
        {pasteError && <p className="pt-1.5 text-xs text-dnd">{pasteError}</p>}
        {provider === "none" && <p className="pt-1.5 text-[11px] text-sub">Showing the built-in starter pack — live search turns on when a GIF provider is connected.</p>}
        {provider !== "none" && <p className="pt-1.5 text-[11px] text-sub">GIFs via {provider === "giphy" ? "GIPHY" : "Google"} · family-friendly results only</p>}
        {savingQuota && <p className="pt-1 text-[11px] text-sub">Saving GIF quota — showing cached results for a bit.</p>}
      </div>
    </>
  );

  // Phones: the desktop popover is absolutely anchored to the GIF button,
  // which on mobile sits well in from the viewport's right edge (emoji and
  // mic/send buttons beside it). A near-viewport-width panel hung off that
  // anchor overflowed the LEFT edge of the screen — clipped search field,
  // first GIF column and paste row. Render the same body as a bottom sheet
  // instead (the emoji picker's mobile pattern): fixed to the viewport with
  // safe-area padding, it cannot overflow horizontally on any phone.
  if (mobile) {
    return (
      <Sheet open onClose={onClose} className="bg-menu">
        <div className="flex h-[min(68dvh,560px)] flex-col" role="dialog" aria-label="GIF picker">
          {body}
        </div>
      </Sheet>
    );
  }

  return (
    <div className="absolute right-0 bottom-12 z-50 flex max-h-[70dvh] w-[min(26rem,calc(100vw-1rem))] animate-pop flex-col overflow-hidden rounded-2xl bg-menu shadow-2xl ring-1 ring-white/10" role="dialog" aria-label="GIF picker">
      {body}
    </div>
  );
}

/* ── message render ─────────────────────────────────────────────────── */

/**
 * Inline GIF in a message bubble. Plays by default; reduced motion or
 * Data Saver start on a still poster (first frame on canvas) with a play
 * overlay. Click toggles play/pause.
 */
export function GifMessageCard({ url }: { url: string }) {
  const reduceMotion = usePrefs((s) => s.reduceMotion);
  const saver = useAppearance((s) => effectiveDataSaver(s.dataSaverChoice, connectionHints()));
  const [paused, setPaused] = useState(false);
  const mode = gifRenderMode({ reduceMotion, dataSaver: saver, paused });
  const [poster, setPoster] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (mode !== "poster" || poster || failed) return;
    let dead = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (dead) return;
      try {
        const c = document.createElement("canvas");
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        c.getContext("2d")?.drawImage(img, 0, 0);
        setPoster(c.toDataURL("image/png"));
      } catch {
        /* CORS-tainted: fall back to the plain still + overlay */
      }
    };
    img.onerror = () => !dead && setFailed(true);
    img.src = url;
    return () => {
      dead = true;
    };
  }, [mode, url, poster, failed]);

  if (failed) {
    return (
      <a href={url} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-xl bg-black/20 px-3 py-2 text-sm underline">
        <ImagePlus className="size-4 shrink-0" /> GIF — tap to open
      </a>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setPaused((v) => !v)}
      aria-label={mode === "play" ? "Pause GIF" : "Play GIF"}
      className="relative block max-w-full overflow-hidden rounded-xl text-left"
    >
      {mode === "poster" && poster ? (
        <img src={poster} alt="GIF (paused)" className="h-auto max-h-[min(52vh,300px)] w-auto max-w-full object-cover" draggable={false} />
      ) : (
        <img src={url} alt="GIF" className="h-auto max-h-[min(52vh,300px)] w-auto max-w-full object-cover" loading="lazy" draggable={false} onError={() => setFailed(true)} />
      )}
      {mode === "poster" && (
        <span className="absolute inset-0 grid place-items-center bg-black/25">
          <span className="grid size-12 place-items-center rounded-full bg-black/60 text-white">
            <Play className="size-6 fill-current" />
          </span>
          <span className="absolute bottom-1.5 left-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-black tracking-wide text-white">GIF</span>
        </span>
      )}
    </button>
  );
}
