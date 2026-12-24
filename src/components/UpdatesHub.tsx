"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, GitCommitHorizontal, Rocket, ServerCrash } from "lucide-react";
import { useApp } from "@/store/app";
import { useAppearance } from "@/store/appearance";
import { supabase } from "@/lib/supabase";
import { NEXUS_RELEASE } from "@/lib/releaseNotes";
import { connectionHints, effectiveDataSaver } from "@/lib/dataSaver";
import { relTime, type UpdateCommit, type UpdatesFeedBody } from "@/lib/updatesFeed";
import { cn } from "@/lib/utils";

type Health = { ok?: boolean; at?: string; build?: string; db?: string; processUptimeSec?: number | null };
type DbRelease = { version: string; at: string | null; titles: string[] };

/**
 * Updates (1.49.0) — a public, top-level destination, separate from Apps and
 * visible to everyone (no rank gate): is the live site healthy, what shipped
 * (release timeline), and what is being worked on right now (the public
 * GitHub commits feed via /api/updates). Auto-refreshes every minute while
 * open (every 5 minutes under Data Saver). If GitHub is unreachable the
 * commits section steps aside and the timeline remains — nothing invented.
 */
export default function UpdatesHub({ mobile }: { mobile?: boolean }) {
  const saver = useAppearance((s) => effectiveDataSaver(s.dataSaverChoice, connectionHints()));
  const [health, setHealth] = useState<Health | null>(null);
  const [feed, setFeed] = useState<UpdatesFeedBody | null>(null);
  const [dbReleases, setDbReleases] = useState<DbRelease[]>([]);
  const [loadedAt, setLoadedAt] = useState<number | null>(null);

  const load = useCallback(async () => {
    const [h, f] = await Promise.all([
      fetch("/api/health", { cache: "no-store" }).then((r) => (r.ok ? (r.json() as Promise<Health>) : null)).catch(() => null),
      fetch("/api/updates", { cache: "no-store" }).then((r) => (r.ok ? (r.json() as Promise<UpdatesFeedBody>) : null)).catch(() => null),
    ]);
    if (h) setHealth(h);
    if (f) setFeed(f);
    setLoadedAt(Date.now());
  }, []);

  useEffect(() => {
    void load();
    const ms = saver ? 300_000 : 60_000;
    const t = window.setInterval(() => {
      if (!document.hidden) void load();
    }, ms);
    const onVis = () => {
      if (!document.hidden) void load();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [load, saver]);

  // Release rows recorded in app_releases (deploy hook) — best effort: the
  // built-in release notes always carry the current version, DB rows add
  // history when the table is readable.
  useEffect(() => {
    let dead = false;
    void (async () => {
      try {
        const { data, error } = await supabase.from("app_releases").select("*").order("created_at", { ascending: false }).limit(12);
        if (dead || error || !Array.isArray(data)) return;
        const rows: DbRelease[] = [];
        for (const raw of data as Record<string, unknown>[]) {
          const version = typeof raw.version === "string" ? raw.version : typeof raw.name === "string" ? raw.name : "";
          if (!version || version === NEXUS_RELEASE.version) continue;
          const items = Array.isArray(raw.items) ? (raw.items as { title?: unknown }[]) : [];
          const titles = items.map((i) => (typeof i?.title === "string" ? i.title : "")).filter(Boolean).slice(0, 6);
          const at = typeof raw.created_at === "string" ? raw.created_at : null;
          rows.push({ version, at, titles });
        }
        if (!dead) setDbReleases(rows);
      } catch {
        /* timeline falls back to the built-in release notes */
      }
    })();
    return () => {
      dead = true;
    };
  }, []);

  const live = !!health?.ok;
  const commits: UpdateCommit[] = feed?.commits ?? [];

  return (
    <div className="flex h-full min-h-0 flex-col bg-chat text-txt">
      <header className={cn("flex shrink-0 items-center gap-2 border-b border-line px-3", mobile ? "pt-safe-3 pb-2" : "h-14")}>
        <button
          onClick={() => useApp.setState(mobile ? { hub: null, mobileTab: "chats" } : { hub: null })}
          className="grid size-9 place-items-center rounded-full hover:bg-hover"
          aria-label="Back"
        >
          <ArrowLeft className="size-5" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 font-semibold tracking-tight">
            <Rocket className="size-4 text-accent" /> Updates
          </div>
          <div className="truncate text-[11px] text-sub">Live progress, releases & commits — for everyone</div>
        </div>
        <span className="flex items-center gap-1.5 rounded-full bg-rail px-2.5 py-1 text-[11px] font-bold text-sub" title={saver ? "Auto-refresh every 5 min (Data Saver)" : "Auto-refresh every minute"}>
          <span className={cn("size-1.5 rounded-full", live ? "animate-pulse bg-[#63d36a]" : "bg-sub/50")} />
          {live ? "Live" : "Checking…"}
        </span>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-4 pb-10">
          {/* status card */}
          <section className="rounded-2xl bg-rail p-4" aria-label="Live status">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {live ? <CheckCircle2 className="size-5 text-[#63d36a]" /> : <ServerCrash className="size-5 text-dnd" />}
              <span className="text-lg font-black">Nexus {NEXUS_RELEASE.version}</span>
              <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", live ? "bg-[#63d36a]/15 text-[#63d36a]" : "bg-dnd/15 text-dnd")}>{live ? "Live & healthy" : "Unreachable"}</span>
              {loadedAt && <span className="text-xs text-sub">checked {relTime(new Date(loadedAt).toISOString())}</span>}
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-xl bg-menu px-3 py-2">
                <dt className="text-[0.65rem] tracking-wide text-sub uppercase">Build</dt>
                <dd className="truncate font-mono text-sm font-bold" title={health?.build ?? undefined}>{health?.build ? health.build.slice(0, 7) : "—"}</dd>
              </div>
              <div className="rounded-xl bg-menu px-3 py-2">
                <dt className="text-[0.65rem] tracking-wide text-sub uppercase">Database</dt>
                <dd className="text-sm font-bold">{health?.db === "ok" ? "OK" : health?.db ? health.db : "—"}</dd>
              </div>
              <div className="rounded-xl bg-menu px-3 py-2">
                <dt className="text-[0.65rem] tracking-wide text-sub uppercase">Deployed</dt>
                <dd className="text-sm font-bold">{health?.at ? relTime(health.at) : "—"}</dd>
              </div>
              <div className="rounded-xl bg-menu px-3 py-2">
                <dt className="text-[0.65rem] tracking-wide text-sub uppercase">Feed</dt>
                <dd className="text-sm font-bold">{feed == null ? "…" : feed.githubOk ? "GitHub" : "Releases only"}</dd>
              </div>
            </dl>
          </section>

          {/* commits feed */}
          <section aria-label="Latest commits">
            <h2 className="flex items-center gap-2 text-sm font-bold tracking-wide text-sub uppercase">
              <GitCommitHorizontal className="size-4" /> Latest work on GitHub
            </h2>
            {feed != null && !feed.githubOk && (
              <p className="mt-2 rounded-xl bg-rail px-3 py-2 text-xs text-sub">The GitHub feed is unavailable right now — showing the release timeline only. Nothing is hidden; it retries on the next refresh.</p>
            )}
            {feed == null ? (
              <p className="mt-2 text-sm text-sub">Loading commits…</p>
            ) : commits.length === 0 && feed.githubOk ? (
              <p className="mt-2 text-sm text-sub">No commits returned.</p>
            ) : (
              <ol className="mt-2 divide-y divide-white/5 rounded-2xl bg-rail px-3">
                {commits.map((c) => (
                  <li key={c.sha} className="flex items-baseline gap-2 py-2">
                    <a href={c.url} target="_blank" rel="noreferrer" className="shrink-0 font-mono text-xs font-bold text-accent hover:underline" title={`Open commit ${c.shortSha} on GitHub`}>
                      {c.shortSha}
                    </a>
                    <span className="min-w-0 flex-1 truncate text-sm" title={c.title}>{c.title}</span>
                    <span className="hidden shrink-0 text-xs text-sub sm:inline">{c.author}</span>
                    <span className="shrink-0 text-xs whitespace-nowrap text-sub">{relTime(c.at)}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>

          {/* release timeline */}
          <section aria-label="Release timeline">
            <h2 className="flex items-center gap-2 text-sm font-bold tracking-wide text-sub uppercase">
              <Rocket className="size-4" /> Releases
            </h2>
            <div className="mt-2 space-y-2">
              <article className="rounded-2xl bg-rail p-4 ring-1 ring-accent/40">
                <div className="flex flex-wrap items-baseline gap-2">
                  <h3 className="font-black">Nexus {NEXUS_RELEASE.version}</h3>
                  <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-white">Current</span>
                  {health?.at && <span className="text-xs text-sub">live since {relTime(health.at)}</span>}
                </div>
                <ul className="mt-2 space-y-2.5">
                  {NEXUS_RELEASE.items.map((item) => (
                    <li key={item.title} className="text-sm">
                      <span className="font-semibold">{item.title}</span>
                      <p className="mt-0.5 text-sub">{item.body}</p>
                    </li>
                  ))}
                </ul>
              </article>
              {dbReleases.map((r) => (
                <article key={r.version} className="rounded-2xl bg-rail p-4">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <h3 className="font-black">Nexus {r.version}</h3>
                    {r.at && <span className="text-xs text-sub">{relTime(r.at)}</span>}
                  </div>
                  {r.titles.length > 0 && (
                    <ul className="mt-2 space-y-1.5">
                      {r.titles.map((t) => (
                        <li key={t} className="text-sm font-semibold">{t}</li>
                      ))}
                    </ul>
                  )}
                </article>
              ))}
            </div>
          </section>

          <p className="text-center text-[11px] text-faint">This page refreshes itself while open ({saver ? "every 5 min on Data Saver" : "every minute"}). Commits come from the public Nexus repo on GitHub.</p>
        </div>
      </div>
    </div>
  );
}
