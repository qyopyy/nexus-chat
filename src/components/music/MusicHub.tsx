"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Barcode, BellRing, Clapperboard, Gem, Headphones, Library as LibraryIcon, Music2, Radio, Rocket, Scissors, Search, Sparkles, X, Zap } from "lucide-react";
import { useApp, openModal } from "@/store/app";
import { activePlan } from "@/lib/premium";
import { openUntitled } from "@/lib/untitled";
import { openRadio } from "@/lib/radio";
import { useMusic, musicBack, musicGo, musicHome } from "@/store/music";
import { listArtistPages, loadPosts, loadWatchlist, sp, spotifyConfig, fmtNum, type SpAlbum, type SpArtist, type Watch } from "@/lib/music";
import { myRank } from "@/lib/admin";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/store";
import { VerifiedCheck } from "@/components/ui/NameTag";
import ArtistView, { ReleaseGrid } from "./ArtistView";
import ToolView, { ToolShelf } from "./Tools";
import Lookup from "./Lookup";
import Library from "./Library";
import { PostCard } from "./Posts";
import PinToLinkPanel from "./PinToLinkPanel";
import type { ArtistPage, ArtistPost } from "@/lib/types";

/** Music tab: artist showcase, watchlist releases, artist pages & posts, code lookup, your Spotify */
export default function MusicHub({ mobile }: { mobile?: boolean }) {
  const t = useT();
  const stack = useMusic((s) => s.stack);
  const route = stack[stack.length - 1];

  return (
    <div className="nx-hub nx-music flex h-full min-h-0 flex-col">
      <header className={cn("nx-bar flex shrink-0 items-center gap-2 px-3", mobile ? "min-h-12 pt-safe-3 pb-2" : "h-14")}>
        {stack.length > 1 ? (
          <button onClick={musicBack} className="grid size-9 shrink-0 place-items-center rounded-lg hover:bg-white/5 active:scale-90" aria-label="Back">
            <ArrowLeft className="size-5" />
          </button>
        ) : (
          <span className="nx-mark">
            <Headphones className="size-[18px]" />
          </span>
        )}
        <button onClick={musicHome} className={cn("nx-title min-w-0 truncate", mobile ? "text-xl" : "text-lg")}>
          {t("Music")}
        </button>
        <div className="ml-auto flex min-w-0 items-center gap-1.5">
          <PremiumPill compact={mobile} />
        </div>
      </header>
      <div key={JSON.stringify(route)} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {route.view === "home" && <Home />}
        {route.view === "artist" && <ArtistView spotifyId={route.id} />}
        {route.view === "page" && <ArtistView handle={route.handle} />}
        {route.view === "lookup" && <Lookup initial={route.tab} />}
        {route.view === "library" && <Library />}
        {route.view === "tool" && <ToolView tool={route.tool} />}
      </div>
    </div>
  );
}

function Home() {
  const t = useT();
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [pages, setPages] = useState<ArtistPage[]>([]);
  const [spInfo, setSpInfo] = useState<Record<string, SpArtist>>({});
  const [watch, setWatch] = useState<Watch[]>([]);
  const [releases, setReleases] = useState<SpAlbum[] | null>(null);
  const [fresh, setFresh] = useState<SpAlbum[]>([]);
  const [posts, setPosts] = useState<ArtistPost[]>([]);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SpArtist[] | null>(null);
  const [searchErr, setSearchErr] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const cfg = await spotifyConfig();
      setConfigured(cfg.configured);
      const [pg, w, ps] = await Promise.all([listArtistPages(), loadWatchlist(), loadPosts(null, 20)]);
      setPages(pg);
      setWatch(w);
      setPosts(ps);
      if (!cfg.configured) return;
      const ids = pg.map((p) => p.spotify_id).filter(Boolean) as string[];
      if (ids.length) {
        sp<{ artists: SpArtist[] }>("artists", { ids })
          .then((r) => setSpInfo(Object.fromEntries(r.artists.map((a) => [a.id, a]))))
          .catch(() => {});
      }
      if (w.length) sp<{ releases: SpAlbum[] }>("releases", { ids: w.map((x) => x.spotify_id) }).then((r) => setReleases(r.releases)).catch(() => setReleases([]));
      else setReleases([]);
      sp<{ releases: SpAlbum[] }>("new_releases").then((r) => setFresh(r.releases)).catch(() => {});
    })();
  }, []);

  useEffect(() => {
    const s = q.trim();
    if (!s) {
      setResults(null);
      setSearchErr(null);
      return;
    }
    const t = setTimeout(() => {
      sp<{ items: SpArtist[] }>("search", { q: s, type: "artist" })
        .then((r) => {
          setResults(r.items);
          setSearchErr(null);
        })
        .catch((e: Error) => setSearchErr(e.message));
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const pageById = useMemo(() => Object.fromEntries(pages.map((p) => [p.id, p])), [pages]);
  const showcase = useMemo(() => [...pages].sort((a, b) => Number(b.verified) - Number(a.verified)), [pages]);
  const isAdmin = myRank() >= 3;

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-3 pt-3 pb-12 sm:px-5">
      {/* search */}
      <div className="nx-sticky sticky top-0 z-10 -mx-3 px-3 pt-1 pb-2 sm:-mx-5 sm:px-5">
        <label className="nx-field">
          <Search className="size-4 text-sub" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search artists on Spotify")} className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-sub" />
          {q && (
            <button onClick={() => setQ("")} aria-label="Clear">
              <X className="size-4 text-sub" />
            </button>
          )}
        </label>
      </div>

      {results || searchErr ? (
        <section className="space-y-1">
          {searchErr && <p className="rounded-xl bg-side p-4 text-sm text-sub">{searchErr}</p>}
          {results?.map((a) => (
            <button key={a.id} onClick={() => musicGo({ view: "artist", id: a.id, name: a.name })} className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-hover">
              {a.image ? <img src={a.image} alt="" className="size-12 rounded-full object-cover" /> : <div className="grid size-12 place-items-center rounded-full bg-side">🎤</div>}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1 truncate font-semibold">
                  {a.name}
                  {pages.some((p) => p.spotify_id === a.id && p.verified) && <VerifiedCheck size={14} />}
                </div>
                <div className="truncate text-xs text-sub">
                  {fmtNum(a.followers)} {t("followers")}{a.genres[0] ? ` · ${a.genres.slice(0, 2).join(", ")}` : ""}
                </div>
              </div>
            </button>
          ))}
          {results?.length === 0 && <p className="p-4 text-center text-sm text-sub">{t("No artists found.")}</p>}
        </section>
      ) : (
        <>
          {configured === false && (
            <div className="rounded-2xl bg-idle/10 p-4 text-sm ring-1 ring-idle/30">
              <b className="text-idle">Spotify isn&apos;t connected on the server yet.</b>{" "}
              {isAdmin ? "Add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET as Supabase Edge Function secrets to unlock artist search, releases and the showcase." : "Ask an admin to connect it."} Code lookup (ISRC/UPC) already works.
            </div>
          )}

          {/* where Music leads: a row to swipe through on a phone */}
          <div className="nx-dests">
            <a href="/originals?tab=listen" className="nx-dest nx-glass nx-press" style={{ "--c": "#1fdf7a" } as React.CSSProperties}>
              <span className="nx-lens">
                <Headphones className="size-5" />
              </span>
              <span>
                <small>Spotify</small>
                <b>Nexus Listen</b>
              </span>
              <p>{t("Search, playlists, and playback on this phone or in the browser. Copyright lines included.")}</p>
            </a>
            <button onClick={() => void openRadio()} className="nx-dest nx-glass nx-press" style={{ "--c": "#ff7a59" } as React.CSSProperties}>
              <span className="nx-lens">
                <Radio className="size-5" />
              </span>
              <span>
                <small>Live</small>
                <b>Nexus Radio</b>
              </span>
              <p>{t("Add any song — everyone listens together and can jam live")}</p>
            </button>
            <button onClick={() => openUntitled()} className="nx-dest nx-glass nx-press" style={{ "--c": "#8f7bff" } as React.CSSProperties}>
              <span className="nx-lens">
                <Scissors className="size-5" />
              </span>
              <span>
                <small>Studio</small>
                <b>Cutroom</b>
              </span>
              <p>{t("Versioned cuts, share links, profiles and follows — pin a track to Link")}</p>
            </button>
          </div>

          <PinToLinkPanel />

          <section>
            <h2 className="nx-h mb-2.5">{t("Music tools")}</h2>
            <ToolShelf />
          </section>

          {/* tools */}
          <div className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto px-3 sm:-mx-5 sm:px-5">
            <Tool icon={<Barcode className="size-5" />} label="ISRC / UPC lookup" onClick={() => musicGo({ view: "lookup" })} color="#5865F2" />
            <Tool icon={<LibraryIcon className="size-5" />} label="My Spotify" onClick={() => musicGo({ view: "library" })} color="#1DB954" />
            <Tool icon={<Sparkles className="size-5" />} label="Claim your artist page" onClick={() => (document.querySelector<HTMLInputElement>("input[type='text'], input:not([type])") ?? document.querySelector("input"))?.focus()} color="#EB459E" />
          </div>

          {/* showcase */}
          {showcase.length > 0 && (
            <section>
              <h2 className="nx-h mb-2.5">{t("Artist showcase")}</h2>
              <div className="no-scrollbar -mx-3 flex snap-x gap-3 overflow-x-auto px-3 pb-1 sm:-mx-5 sm:px-5">
                {showcase.map((p) => {
                  const info = p.spotify_id ? spInfo[p.spotify_id] : undefined;
                  const img = info?.image ?? p.image_url;
                  return (
                    <button
                      key={p.id}
                      onClick={() => musicGo(p.spotify_id ? { view: "artist", id: p.spotify_id } : { view: "page", handle: p.handle })}
                      className="nx-press group relative h-56 w-44 shrink-0 snap-start overflow-hidden rounded-[1.25rem] border border-white/10 bg-side text-left shadow-lg sm:h-64 sm:w-52"
                    >
                      {img && <img src={img} alt="" className="absolute inset-0 size-full object-cover transition duration-500 group-hover:scale-105" />}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
                      <div className="absolute inset-x-0 bottom-0 p-3">
                        <div className="flex items-center gap-1 text-lg leading-tight font-black text-white">
                          <span className="truncate">{p.name}</span>
                          {p.verified && <VerifiedCheck size={16} />}
                        </div>
                        <div className="truncate text-xs text-white/70">
                          @{p.handle}
                          {info?.followers != null && ` · ${fmtNum(info.followers)} ${t("followers")}`}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* watchlist releases */}
          <section>
            <div className="mb-2.5 flex items-center gap-2">
              <h2 className="nx-h">{t("New from your watchlist")}</h2>
              <BellRing className="size-4 text-sub" />
            </div>
            {watch.length > 0 && (
              <div className="no-scrollbar -mx-3 mb-3 flex gap-2 overflow-x-auto px-3 sm:-mx-5 sm:px-5">
                {watch.map((w) => (
                  <button key={w.spotify_id} onClick={() => musicGo({ view: "artist", id: w.spotify_id })} className="flex shrink-0 items-center gap-2 rounded-full bg-side py-1 pr-3 pl-1 text-sm hover:bg-hover">
                    {w.image_url ? <img src={w.image_url} alt="" className="size-7 rounded-full object-cover" /> : <span className="grid size-7 place-items-center rounded-full bg-rail">🎤</span>}
                    {w.name}
                  </button>
                ))}
              </div>
            )}
            {watch.length === 0 ? (
              <p className="nx-empty">{t("Search an artist and tap Watch releases — their new drops land here.")}</p>
            ) : releases === null ? (
              <p className="text-sm text-sub">{t("Loading releases…")}</p>
            ) : releases.length ? (
              <ReleaseGrid items={releases.slice(0, 12)} />
            ) : (
              <p className="text-sm text-sub">{configured ? t("No releases found yet.") : t("Releases appear once Spotify is connected.")}</p>
            )}
          </section>

          {/* posts */}
          {posts.length > 0 && (
            <section>
              <h2 className="nx-h mb-2.5">{t("Latest from artists")}</h2>
              <div className="space-y-3">
                {posts.map((p) => (
                  <PostCard key={p.id} post={p} page={pageById[p.page_id]} onRemoved={() => setPosts((l) => l.filter((x) => x.id !== p.id))} />
                ))}
              </div>
            </section>
          )}

          {fresh.length > 0 && (
            <section>
              <h2 className="nx-h mb-2.5">{t("Fresh on Spotify")}</h2>
              <ReleaseGrid items={fresh.slice(0, 12)} />
            </section>
          )}
        </>
      )}
    </div>
  );
}

function Tool({ icon, label, onClick, color }: { icon: React.ReactNode; label: string; onClick: () => void; color: string }) {
  const t = useT();
  return (
    <button onClick={onClick} className="nx-glass nx-press flex shrink-0 items-center gap-2.5 rounded-2xl py-2 pr-4 pl-2 text-sm font-semibold">
      <span className="nx-lens is-sm" style={{ "--c": color } as React.CSSProperties}>
        {icon}
      </span>
      {t(label)}
    </button>
  );
}

/** plan mark as a vector icon (1.74.0) — no emoji in the pill */
const PLAN_ICON: Record<string, React.ReactNode> = {
  lighting: <Zap className="size-3.5 shrink-0" />,
  premium: <Gem className="size-3.5 shrink-0" />,
  dist: <Music2 className="size-3.5 shrink-0" />,
  dist_pro: <Rocket className="size-3.5 shrink-0" />,
  dist_video: <Clapperboard className="size-3.5 shrink-0" />,
};

function PremiumPill({ compact }: { compact?: boolean }) {
  const plan = useApp((s) => activePlan(s.userId ? s.profiles[s.userId] : null));
  const label = plan ? (compact ? plan.short.split("+")[0].trim() : plan.short) : "Premium";
  return (
    <button
      type="button"
      onClick={() => openModal("premium", plan?.id ?? null)}
      title={plan?.name ?? "Premium"}
      className="flex max-w-[38vw] min-w-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-black whitespace-nowrap text-black active:scale-95 sm:max-w-none sm:px-3 sm:py-1.5 sm:text-sm"
      style={{ background: plan?.color ?? "linear-gradient(90deg,#ffd400,#ffb000)" }}
    >
      {(plan && PLAN_ICON[plan.id]) ?? <Zap className="size-3.5 shrink-0" />}
      <span className="truncate">{label}</span>
    </button>
  );
}
