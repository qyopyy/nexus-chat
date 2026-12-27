"use client";

// Cutroom — the list of your cuts (reworked in 1.109.0).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ClipboardList, Disc3, EyeOff, FileDown, Globe, LayoutGrid, List, Lock, MoreHorizontal, Pencil, Pin, PinOff, Play, Plus, RefreshCw, Search, Trash2, X } from "lucide-react";
import { toast } from "@/store/app";
import { cn } from "@/lib/utils";
import { duplicateTitles } from "@/lib/pack35";
import { cutListText, uniqueCutTitle } from "@/lib/untitledCuts";
import { createProject, deleteProject, listMyProjects, listTracks, playTrack, untitledGo, updateProject, type UntitledProject, type Visibility } from "@/lib/untitled";
import { CUT_SORTS, DEFAULT_HOME_PREFS, VISIBILITY, cutStats, cutsCsv, filterCuts, plural, sortCuts, timeAgo, type CutSort, type HomePrefs, type RecentPlay, type VisibilityFilter } from "@/lib/cutroomKit";
import { forgetRecent, readHomePrefs, readLast, readPins, readRecent, writeHomePrefs, writeLast, writePins } from "@/lib/cutroomDevice";
import WorkloadCard from "./WorkloadCard";
import { Btn, Chip, ConfirmSheet, Cover, Empty, IconBtn, LoadError, MenuSheet, PromptSheet, SkeletonRows, Stat, VisBadge, copyOut, focusRing, inputClass, keyIsTaken, selectClass, useNow, type MenuItem } from "./CutUi";

type Sheet = null | { kind: "new" } | { kind: "more" } | { kind: "menu" | "rename" | "delete"; cut: UntitledProject };

export function openCut(id: string) {
  writeLast(id);
  untitledGo({ view: "project", id });
}

const VIS_ICON = { private: Lock, unlisted: EyeOff, public: Globe } as const;

export default function CutHome() {
  const [projects, setProjects] = useState<UntitledProject[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [prefs, setPrefs] = useState<HomePrefs>(DEFAULT_HOME_PREFS);
  const [pins, setPins] = useState<string[]>([]);
  const [lastId, setLastId] = useState<string | null>(null);
  const [recent, setRecent] = useState<RecentPlay[]>([]);
  const [sheet, setSheet] = useState<Sheet>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const now = useNow();

  useEffect(() => {
    setPins(readPins());
    setLastId(readLast());
    setPrefs(readHomePrefs());
    setRecent(readRecent());
  }, []);

  const load = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      setProjects(await listMyProjects());
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    } finally {
      setRefreshing(false);
    }
  }, []);
  useEffect(() => void load(), [load]);

  const setPref = (patch: Partial<HomePrefs>) => {
    setPrefs((p) => {
      const next = { ...p, ...patch };
      writeHomePrefs(next);
      return next;
    });
  };

  // "/" goes to the search box, "N" starts a new cut
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (keyIsTaken(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "/") {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key.toLowerCase() === "n" && !e.shiftKey) {
        e.preventDefault();
        setSheet({ kind: "new" });
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  const all = useMemo(() => projects ?? [], [projects]);
  const stats = useMemo(() => cutStats(all), [all]);
  const shown = useMemo(() => sortCuts(filterCuts(all, { query, visibility: prefs.visibility, unheard: prefs.unheard }), prefs.sort, pins), [all, query, prefs, pins]);
  const filtered = !!query.trim() || prefs.visibility !== "all" || prefs.unheard;
  const dupes = useMemo(() => duplicateTitles(all.map((p) => p.title)), [all]);
  const last = lastId ? all.find((p) => p.id === lastId) : undefined;
  const recentMine = recent.filter((r) => all.some((p) => p.id === r.projectId)).slice(0, 4);

  const clearFilters = () => {
    setQuery("");
    setPref({ visibility: "all", unheard: false });
  };

  const togglePin = (id: string) => {
    const next = pins.includes(id) ? pins.filter((pin) => pin !== id) : [id, ...pins];
    setPins(next);
    if (!writePins(next)) toast("This device is not saving pins (storage is off or full).", "error");
  };

  const create = async (title: string) => {
    try {
      const p = await createProject(title);
      setProjects((list) => [p, ...(list ?? [])]);
      openCut(p.id);
    } catch (e) {
      toast(String((e as Error)?.message ?? e), "error");
      return false;
    }
  };

  const patchCut = async (cut: UntitledProject, patch: Partial<Pick<UntitledProject, "title" | "visibility">>, done: string) => {
    if (!(await updateProject(cut.id, patch))) return false;
    setProjects((list) => (list ?? []).map((p) => (p.id === cut.id ? { ...p, ...patch, updated_at: new Date().toISOString() } : p)));
    toast(done, "success");
  };

  const remove = async (cut: UntitledProject) => {
    if (!(await deleteProject(cut.id))) return;
    setProjects((list) => (list ?? []).filter((p) => p.id !== cut.id));
    if (pins.includes(cut.id)) togglePin(cut.id);
    toast(`"${cut.title}" deleted`);
  };

  const playRecent = async (r: RecentPlay) => {
    try {
      const tracks = await listTracks(r.projectId);
      const track = tracks.find((t) => t.id === r.trackId);
      if (!track) {
        forgetRecent(r.trackId);
        setRecent(readRecent());
        return toast("That track is no longer in the cut.", "error");
      }
      await playTrack(r.projectId, track, tracks, all.find((p) => p.id === r.projectId)?.title);
    } catch (e) {
      toast(String((e as Error)?.message ?? e), "error");
    }
  };

  const menuFor = (cut: UntitledProject): MenuItem[] => [
    { id: "open", label: "Open", icon: <Disc3 className="size-4.5" />, onSelect: () => openCut(cut.id) },
    { id: "rename", label: "Rename", icon: <Pencil className="size-4.5" />, onSelect: () => setSheet({ kind: "rename", cut }) },
    pins.includes(cut.id)
      ? { id: "pin", label: "Unpin", icon: <PinOff className="size-4.5" />, onSelect: () => togglePin(cut.id) }
      : { id: "pin", label: "Pin to the top", icon: <Pin className="size-4.5" />, hint: "Pins are kept on this device", onSelect: () => togglePin(cut.id) },
    ...(["private", "unlisted", "public"] as Visibility[]).map((v, i): MenuItem => {
      const Icon = VIS_ICON[v];
      return {
        id: `vis-${v}`,
        label: `Make it ${VISIBILITY[v].label.toLowerCase()}`,
        hint: VISIBILITY[v].blurb,
        icon: <Icon className="size-4.5" />,
        checked: cut.visibility === v,
        disabled: cut.visibility === v,
        divider: i === 0,
        onSelect: () => void patchCut(cut, { visibility: v }, `"${cut.title}" is now ${VISIBILITY[v].label.toLowerCase()}`),
      };
    }),
    { id: "delete", label: "Delete this cut", icon: <Trash2 className="size-4.5" />, danger: true, divider: true, onSelect: () => setSheet({ kind: "delete", cut }) },
  ];

  const moreItems: MenuItem[] = [
    { id: "copy", label: "Copy the list as text", icon: <ClipboardList className="size-4.5" />, disabled: !shown.length, onSelect: () => void copyOut(cutListText(shown), `${plural(shown.length, "cut")} copied`) },
    {
      id: "csv",
      label: "Download the list as a spreadsheet",
      hint: "A .csv file: title, tracks, listens, visibility, last change",
      icon: <FileDown className="size-4.5" />,
      disabled: !shown.length,
      onSelect: () =>
        void import("@/lib/saveFile").then(({ saveBlob }) => saveBlob(new Blob([cutsCsv(shown)], { type: "text/csv" }), "cutroom-cuts.csv")).then(
          (result) => result !== "cancelled" && toast("List saved", "success"),
          () => toast("The list could not be saved on this device.", "error"),
        ),
    },
    { id: "refresh", label: "Refresh", icon: <RefreshCw className="size-4.5" />, onSelect: () => void load() },
  ];

  const sub = (p: UntitledProject) => `${plural(p.track_count, "track")}, ${plural(p.listen_count, "listen")}, changed ${timeAgo(p.updated_at, now)}`;

  return (
    <div className="mx-auto max-w-2xl py-6" data-cut-home>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="font-serif text-5xl tracking-tight text-[#f4f1ea]">Cutroom</h1>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-[#8a8478]">Unfinished music, kept in order. Upload takes, keep every version, and send a link to the people who should hear it.</p>
        </div>
        <Btn variant="primary" size="md" icon={<Plus className="size-4" />} onClick={() => setSheet({ kind: "new" })} title="New cut (N)" data-cut-new>
          New cut
        </Btn>
      </div>

      {all.length > 0 && (
        <div className="mt-6 grid grid-cols-4 gap-2" data-cut-stats>
          <Stat value={stats.cuts} label={stats.cuts === 1 ? "cut" : "cuts"} />
          <Stat value={stats.tracks} label={stats.tracks === 1 ? "track" : "tracks"} />
          <Stat value={stats.listens} label={stats.listens === 1 ? "listen" : "listens"} />
          <Stat value={stats.unheard} label="not heard yet" active={prefs.unheard} onClick={() => setPref({ unheard: !prefs.unheard })} />
        </div>
      )}

      {(last || recentMine.length > 0) && (
        <section className="mt-5" aria-label="Jump back in" data-cut-jump>
          {last && (
            <button type="button" onClick={() => openCut(last.id)} className={cn("flex w-full items-center gap-3 rounded-2xl border border-[#c4a574]/30 bg-[#c4a574]/[0.08] p-2.5 text-left transition hover:bg-[#c4a574]/[0.13] motion-reduce:transition-none", focusRing)} data-cut-continue>
              <Cover title={last.title} color={last.color} className="size-11 text-sm" />
              <span className="min-w-0 flex-1">
                <span className="block text-xs text-[#c4a574]">Carry on where you were</span>
                <span className="block truncate font-semibold">{last.title}</span>
              </span>
              <span className="pr-2 text-sm font-semibold text-[#c4a574]">Open</span>
            </button>
          )}
          {recentMine.length > 0 && (
            <div className="mt-2 flex items-center gap-1.5 overflow-x-auto pb-1">
              <span className="shrink-0 text-xs text-[#8a8478]">Played lately</span>
              {recentMine.map((r) => (
                <Chip key={r.trackId} active={false} icon={<Play className="size-3 fill-current" />} onClick={() => void playRecent(r)} data-recent={r.trackId}>
                  <span className="max-w-36 truncate">{r.title}</span>
                </Chip>
              ))}
            </div>
          )}
        </section>
      )}

      {projects === null ? (
        <div className="mt-8">{error ? <LoadError what="Your cuts" error={error} onRetry={() => void load()} /> : <SkeletonRows rows={4} label="Loading your cuts" />}</div>
      ) : all.length === 0 ? (
        <div className="mt-8">
          <Empty icon={<Disc3 className="size-6" />} title="No cuts yet" body="A cut holds the takes of one song. Make one, then drop your audio into it." testId="cut-home-empty">
            <Btn variant="primary" icon={<Plus className="size-4" />} onClick={() => setSheet({ kind: "new" })}>
              Make your first cut
            </Btn>
          </Empty>
        </div>
      ) : (
        <>
          <div className="mt-6 flex items-center gap-2">
            <label className="relative min-w-0 flex-1">
              <span className="sr-only">Search your cuts</span>
              <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[#8a8478]" />
              <input ref={searchRef} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Escape" && (setQuery(""), e.currentTarget.blur())} placeholder="Search titles and notes" enterKeyHint="search" className={cn(inputClass, "rounded-full py-2 pr-10 pl-10")} data-cut-search />
              {query && (
                <IconBtn label="Clear the search" size="sm" className="absolute top-1/2 right-1 -translate-y-1/2 max-md:size-9" onClick={() => (setQuery(""), searchRef.current?.focus())}>
                  <X className="size-4" />
                </IconBtn>
              )}
            </label>
            <IconBtn label={prefs.view === "grid" ? "Show as a list" : "Show as a grid"} onClick={() => setPref({ view: prefs.view === "grid" ? "list" : "grid" })} data-cut-view={prefs.view}>
              {prefs.view === "grid" ? <List className="size-5" /> : <LayoutGrid className="size-5" />}
            </IconBtn>
            <IconBtn label="More: copy, download, refresh" busy={refreshing} onClick={() => setSheet({ kind: "more" })} data-cut-more>
              <MoreHorizontal className="size-5" />
            </IconBtn>
          </div>

          <div className="mt-2 flex items-center gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Filter your cuts">
            {(["all", "private", "unlisted", "public"] as VisibilityFilter[]).map((v) => (
              <Chip key={v} active={prefs.visibility === v} count={v === "all" ? stats.cuts : stats[v]} onClick={() => setPref({ visibility: v })} data-filter={v}>
                {v === "all" ? "All" : VISIBILITY[v].label}
              </Chip>
            ))}
            <Chip active={prefs.unheard} count={stats.unheard} onClick={() => setPref({ unheard: !prefs.unheard })} data-filter="unheard">
              Not heard yet
            </Chip>
          </div>

          <div className="mt-1.5 flex items-center gap-2 text-xs text-[#8a8478]">
            <span role="status" data-cut-count>
              {filtered ? `${shown.length} of ${plural(all.length, "cut")}` : plural(all.length, "cut")}
            </span>
            {filtered && (
              <Btn variant="ghost" onClick={clearFilters} data-cut-clear>
                Clear filters
              </Btn>
            )}
            <label className="ml-auto flex shrink-0 items-center gap-2">
              <span>Sort</span>
              <select value={prefs.sort} onChange={(e) => setPref({ sort: e.target.value as CutSort })} className={selectClass} data-cut-sort>
                {CUT_SORTS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {dupes.length > 0 && !filtered && <p className="mt-2 text-xs text-[#c4a574]">Two cuts share a title: {dupes.join(", ")}</p>}

          {shown.length === 0 ? (
            <div className="mt-4">
              <Empty icon={<Search className="size-6" />} title="No cuts match" body="Nothing fits that search and those filters." testId="cut-home-nomatch">
                <Btn variant="outline" onClick={clearFilters}>
                  Clear filters
                </Btn>
              </Empty>
            </div>
          ) : prefs.view === "grid" ? (
            <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3" data-cut-grid>
              {shown.map((p) => (
                <li key={p.id} className="relative" data-cut={p.id}>
                  <button type="button" onClick={() => openCut(p.id)} className={cn("block w-full rounded-2xl text-left", focusRing)}>
                    <Cover title={p.title} color={p.color} className="aspect-square w-full rounded-2xl text-4xl shadow-lg" />
                    <span className="mt-2 block truncate text-sm font-semibold" data-cut-name>{p.title}</span>
                    <span className="block truncate text-xs text-[#8a8478]">
                      {plural(p.track_count, "track")}, {timeAgo(p.updated_at, now)}
                    </span>
                  </button>
                  {pins.includes(p.id) && (
                    <span className="absolute top-2 left-2 grid size-7 place-items-center rounded-full bg-black/55 text-[#c4a574]" title="Pinned">
                      <Pin className="size-3.5 fill-current" />
                    </span>
                  )}
                  <IconBtn label={`More for ${p.title}`} size="sm" className="absolute top-1.5 right-1.5 bg-black/55 text-white max-md:size-10" onClick={() => setSheet({ kind: "menu", cut: p })} data-cut-menu>
                    <MoreHorizontal className="size-4.5" />
                  </IconBtn>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="mt-3 space-y-2" data-cut-list>
              {shown.map((p) => {
                const pinned = pins.includes(p.id);
                return (
                  <li key={p.id} className="flex items-center gap-0.5 rounded-2xl border border-white/[0.06] bg-white/[0.03] pr-1 transition hover:bg-white/[0.06] motion-reduce:transition-none" data-cut={p.id}>
                    <button type="button" onClick={() => openCut(p.id)} className={cn("flex min-w-0 flex-1 items-center gap-3 rounded-2xl p-2.5 text-left", focusRing)}>
                      <Cover title={p.title} color={p.color} className="size-12 text-base" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold" data-cut-name>{p.title}</span>
                        <span className="block truncate text-xs text-[#8a8478]" data-cut-sub>{sub(p)}</span>
                      </span>
                      <VisBadge visibility={p.visibility} className="max-sm:hidden" />
                    </button>
                    <IconBtn label={pinned ? `Unpin ${p.title}` : `Pin ${p.title} to the top`} pressed={pinned} onClick={() => togglePin(p.id)} data-cut-pin>
                      <Pin className={cn("size-4.5", pinned && "fill-current")} />
                    </IconBtn>
                    <IconBtn label={`More for ${p.title}`} onClick={() => setSheet({ kind: "menu", cut: p })} data-cut-menu>
                      <MoreHorizontal className="size-5" />
                    </IconBtn>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="mt-8">
            <WorkloadCard projects={all} />
          </div>
        </>
      )}

      {projects !== null && error && <p className="mt-3 text-xs text-[#eaa9a9]">Refreshing did not work: {error}</p>}

      <PromptSheet
        open={sheet?.kind === "new"}
        title="New cut"
        label="What is it called?"
        initial={uniqueCutTitle(all.map((p) => p.title))}
        placeholder="Night drive"
        confirmLabel="Create and open"
        note="You can rename it any time."
        onSubmit={create}
        onClose={() => setSheet(null)}
        testId="cut-new-sheet"
      />
      <MenuSheet open={sheet?.kind === "more"} title="Your cuts" items={moreItems} onClose={() => setSheet(null)} testId="cut-more-sheet" />
      <MenuSheet open={sheet?.kind === "menu"} title={sheet?.kind === "menu" ? sheet.cut.title : ""} items={sheet?.kind === "menu" ? menuFor(sheet.cut) : []} onClose={() => setSheet(null)} testId="cut-menu-sheet" />
      <PromptSheet
        open={sheet?.kind === "rename"}
        title="Rename the cut"
        label="Title"
        initial={sheet?.kind === "rename" ? sheet.cut.title : ""}
        confirmLabel="Rename"
        onSubmit={(title) => (sheet?.kind === "rename" ? patchCut(sheet.cut, { title }, "Renamed") : undefined)}
        onClose={() => setSheet(null)}
        testId="cut-rename-sheet"
      />
      <ConfirmSheet
        open={sheet?.kind === "delete"}
        title="Delete this cut?"
        danger
        confirmLabel="Delete for good"
        typeToConfirm={sheet?.kind === "delete" && sheet.cut.track_count > 0 ? "delete" : undefined}
        body={
          sheet?.kind === "delete" ? (
            <>
              <strong className="text-[#f4f1ea]">{sheet.cut.title}</strong> goes, with {sheet.cut.track_count === 0 ? "no tracks in it" : `its ${plural(sheet.cut.track_count, "track")} and every earlier version of them`}. Its share links stop working. This cannot be undone.
            </>
          ) : null
        }
        onConfirm={() => (sheet?.kind === "delete" ? remove(sheet.cut) : undefined)}
        onClose={() => setSheet(null)}
        testId="cut-delete-sheet"
      />
    </div>
  );
}
