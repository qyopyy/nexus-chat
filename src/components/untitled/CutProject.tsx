"use client";

// Cutroom — one cut: its tracks, share links and listens (reworked in 1.109.0).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  Check,
  ClipboardList,
  Copy,
  Disc3,
  Download,
  FolderInput,
  FolderOpen,
  History,
  ListPlus,
  MessageSquareText,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  Search,
  Share2,
  Shuffle,
  SquareCheckBig,
  StickyNote,
  Trash2,
  Upload,
} from "lucide-react";
import { useApp, toast } from "@/store/app";
import { cn } from "@/lib/utils";
import { loadProfiles } from "@/lib/data";
import {
  deleteProject,
  getProject,
  isUntitledAudioFile,
  listListens,
  listShares,
  listTrackVersions,
  listTracks,
  playNextUp,
  playTrack,
  removeTrack,
  removeTracks,
  renameTrack,
  reorderTracks,
  replaceTrackAudio,
  restoreTrackVersion,
  setShuffle,
  setTrackNote,
  setTracksFolder,
  snapshotAudioFiles,
  syncPlayingTracks,
  togglePlayback,
  trackUrl,
  untitledGo,
  untitledHome,
  updateProject,
  uploadAll,
  useUntitled,
  type UntitledListen,
  type UntitledProject,
  type UntitledShare,
  type UntitledTrack,
  type UntitledTrackVersion,
  type Visibility,
} from "@/lib/untitled";
import { TRACK_SORTS, VISIBILITY, downloadName, filterTracks, fmtClock, fmtLength, fmtSize, folderCounts, plural, reorder, sortTracks, timeAgo, trackNumber, trackTotals, type TrackSort } from "@/lib/cutroomKit";
import { cueCounts } from "@/lib/cutroomDevice";
import { ActivityPanel, SharePanel } from "./CutShare";
import { Btn, Chip, ConfirmSheet, Cover, CutSheet, Empty, IconBtn, LoadError, MenuSheet, PromptSheet, Segmented, SkeletonRows, VisBadge, copyOut, focusRing, inputClass, selectClass, useNow, type MenuItem } from "./CutUi";

type ProjectTab = "tracks" | "share" | "activity";

const COLORS: { hex: string; name: string }[] = [
  { hex: "#c4a574", name: "Brass" },
  { hex: "#7aa2a0", name: "Sea glass" },
  { hex: "#b07a8a", name: "Rosewood" },
  { hex: "#8a9a6a", name: "Moss" },
  { hex: "#6a8ab0", name: "Dusk blue" },
  { hex: "#a08a6a", name: "Sand" },
  { hex: "#9a7ab8", name: "Heather" },
  { hex: "#c27a55", name: "Copper" },
];

const AUDIO_ACCEPT = "audio/*,video/mp4,video/*,audio/mp4,.mp3,.wav,.flac,.m4a,.mp4,.aac,.ogg,.opus,.webm,.caf,application/octet-stream";

type Sheet =
  | null
  | { kind: "more" | "deleteCut" | "removeMany" }
  | { kind: "track" | "rename" | "note" | "removeTrack"; track: UntitledTrack }
  | { kind: "folder"; ids: string[]; current: string }
  | { kind: "versions"; track: UntitledTrack; versions: UntitledTrackVersion[] | null }
  | { kind: "failed"; list: { name: string; reason: string }[] };

export default function CutProject({ id }: { id: string }) {
  const me = useApp((s) => s.userId);
  const owner = useApp((s) => s.profiles);
  const playingId = useUntitled((s) => (s.playing?.projectId === id ? s.playing.trackId : null));
  const paused = useUntitled((s) => s.paused);
  const [project, setProject] = useState<UntitledProject | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [tracks, setTracks] = useState<UntitledTrack[]>([]);
  const [shares, setShares] = useState<UntitledShare[]>([]);
  const [listens, setListens] = useState<UntitledListen[]>([]);
  const [tab, setTab] = useState<ProjectTab>("tracks");
  const [upload, setUpload] = useState<{ index: number; total: number; name: string; fraction: number } | null>(null);
  const [uploadFolder, setUploadFolder] = useState("");
  const [folderFilter, setFolderFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<TrackSort>("order");
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [dragDepth, setDragDepth] = useState(0);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [savedMark, setSavedMark] = useState<"" | "title" | "note">("");
  const [moving, setMoving] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [cues, setCues] = useState<Record<string, number>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const replaceTarget = useRef<UntitledTrack | null>(null);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const now = useNow();

  const reload = useCallback(async () => {
    setError(null);
    try {
      const p = await getProject(id);
      setProject(p);
      if (!p) return;
      // a refresh must not wipe what is being typed
      const typing = document.activeElement as HTMLElement | null;
      if (!typing?.hasAttribute("data-cut-title")) setTitle(p.title);
      if (!typing?.hasAttribute("data-cut-note")) setNote(p.note ?? "");
      const isMine = me === p.owner_id;
      const [t, s, l] = await Promise.all([listTracks(id), isMine ? listShares(id) : Promise.resolve([]), isMine ? listListens(id) : Promise.resolve([])]);
      setTracks(t);
      syncPlayingTracks(id, t);
      setShares(s);
      setListens(l);
      setCues(cueCounts());
      void loadProfiles([p.owner_id, ...(l.map((x) => x.listener_id).filter(Boolean) as string[])]);
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    }
  }, [id, me]);

  useEffect(() => void reload(), [reload]);
  useEffect(
    () => () => {
      if (savedTimer.current) clearTimeout(savedTimer.current);
    },
    [],
  );

  const mine = !!project && project.owner_id === me;
  const { folders, loose } = useMemo(() => folderCounts(tracks), [tracks]);
  const totals = useMemo(() => trackTotals(tracks), [tracks]);
  const visible = useMemo(() => sortTracks(filterTracks(tracks, query, folderFilter), sort), [tracks, query, folderFilter, sort]);
  // moving a track up or down only means something in the person's own order, with every track in view
  const canReorder = mine && sort === "order" && !query.trim() && folderFilter === "all" && tracks.length > 1;

  // a folder that no longer exists cannot stay the filter
  useEffect(() => {
    if (folderFilter !== "all" && folderFilter !== "" && !folders.some((f) => f.name === folderFilter)) setFolderFilter("all");
  }, [folders, folderFilter]);

  if (project === undefined) {
    return <div className="mx-auto max-w-2xl py-8">{error ? <LoadError what="This cut" error={error} onRetry={() => void reload()} /> : <SkeletonRows rows={5} label="Loading the cut" />}</div>;
  }
  if (!project) {
    return (
      <div className="mx-auto max-w-2xl py-8">
        <Empty icon={<Disc3 className="size-6" />} title="This cut is not here" body="It was deleted, or it is private and belongs to someone else." testId="cut-missing">
          <Btn variant="outline" onClick={() => untitledHome()}>
            Back to your cuts
          </Btn>
        </Empty>
      </div>
    );
  }

  const ownerProfile = owner[project.owner_id];
  const flashSaved = (what: "title" | "note") => {
    setSavedMark(what);
    if (savedTimer.current) clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setSavedMark(""), 2000);
  };

  const commitTitle = async () => {
    const next = title.trim().slice(0, 120);
    if (!next) {
      setTitle(project.title);
      return toast("A cut needs a title.", "error");
    }
    if (next === project.title) return setTitle(next);
    if (await updateProject(project.id, { title: next })) {
      setProject({ ...project, title: next });
      setTitle(next);
      flashSaved("title");
    } else setTitle(project.title);
  };

  const commitNote = async () => {
    const next = note.trim().slice(0, 500);
    if (next === (project.note ?? "")) return;
    if (await updateProject(project.id, { note: next || null })) {
      setProject({ ...project, note: next || null });
      flashSaved("note");
    } else setNote(project.note ?? "");
  };

  const setVisibility = async (visibility: Visibility) => {
    if (visibility === project.visibility) return;
    const before = project.visibility;
    setProject({ ...project, visibility });
    if (await updateProject(project.id, { visibility })) toast(`This cut is now ${VISIBILITY[visibility].label.toLowerCase()}`, "success");
    else setProject({ ...project, visibility: before });
  };

  const setColor = async (color: string) => {
    if (color === project.color) return;
    const before = project.color;
    setProject({ ...project, color });
    if (!(await updateProject(project.id, { color }))) setProject({ ...project, color: before });
  };

  const doUpload = async (files: FileList | File[]) => {
    if (upload) return toast("An upload is already running.", "error");
    const picked = [...files];
    if (!picked.length) return;
    setUpload({ index: 0, total: picked.length, name: picked[0].name, fraction: 0 });
    try {
      const snapped = await snapshotAudioFiles(picked);
      const list = snapped.filter(isUntitledAudioFile);
      const skipped = picked.length - list.length;
      if (!list.length) {
        const raw = picked[0];
        return toast(`Pick audio: mp3, wav, m4a, flac or mp4. That was ${raw.type || "an unknown type"} (${raw.name || "no name"}).`, "error");
      }
      const result = await uploadAll(project.id, list, uploadFolder.trim() || null, setUpload);
      if (result.tracks.length) toast(`${plural(result.tracks.length, "track")} uploaded${skipped ? `, ${plural(skipped, "file")} skipped (not audio)` : ""}`, "success");
      if (result.failed.length) setSheet({ kind: "failed", list: result.failed });
      await reload();
    } catch (err) {
      toast(String((err as Error)?.message ?? err), "error");
    } finally {
      setUpload(null);
    }
  };

  const playFrom = (track: UntitledTrack, queue: UntitledTrack[] = visible) => {
    if (track.id === playingId) return togglePlayback();
    void playTrack(project.id, track, queue.length ? queue : [track], project.title);
  };

  const playAll = (shuffled: boolean) => {
    if (!visible.length) return;
    setShuffle(shuffled);
    const first = shuffled ? visible[Math.floor(Math.random() * visible.length)] : visible[0];
    void playTrack(project.id, first, visible, project.title);
  };

  const move = async (track: UntitledTrack, to: "up" | "down" | "top" | "bottom") => {
    if (!canReorder || moving) return;
    const ids = tracks.map((t) => t.id);
    const from = ids.indexOf(track.id);
    const target = to === "up" ? from - 1 : to === "down" ? from + 1 : to === "top" ? 0 : ids.length - 1;
    if (from < 0 || target < 0 || target >= ids.length || target === from) return;
    const order = reorder(ids, from, target);
    const byId = new Map(tracks.map((t) => [t.id, t]));
    const before = tracks;
    setTracks(order.map((tid, i) => ({ ...byId.get(tid)!, position: i + 1 }))); // shown at once; put back if the save fails
    setMoving(true);
    const ok = await reorderTracks(project.id, order);
    setMoving(false);
    if (ok) await reload();
    else setTracks(before);
  };

  const download = async (track: UntitledTrack, path = track.path, label = track.title) => {
    const name = downloadName(label, path, track.mime);
    const url = await trackUrl(path, name);
    if (!url) return toast("The file could not be fetched. Try again.", "error");
    try {
      const { saveUrl } = await import("@/lib/saveFile");
      const result = await saveUrl(url, name);
      if (result === "saved") toast(`Saved ${name}`, "success");
      else if (result === "ready") toast("Ready. Tap Download once more to save it.");
    } catch {
      toast("The file could not be saved on this device.", "error");
    }
  };

  const openVersions = async (track: UntitledTrack) => {
    setSheet({ kind: "versions", track, versions: null });
    try {
      const versions = await listTrackVersions(track.id);
      setSheet((s) => (s?.kind === "versions" && s.track.id === track.id ? { ...s, versions } : s));
    } catch (e) {
      toast(String((e as Error)?.message ?? e), "error");
      setSheet(null);
    }
  };

  const toggleSelected = (tid: string) => {
    setSelected((set) => {
      const next = new Set(set);
      if (next.has(tid)) next.delete(tid);
      else next.add(tid);
      return next;
    });
  };
  const stopSelecting = () => {
    setSelecting(false);
    setSelected(new Set());
  };
  const picked = tracks.filter((t) => selected.has(t.id));

  const trackMenu = (t: UntitledTrack): MenuItem[] => {
    const at = tracks.findIndex((x) => x.id === t.id);
    const why = canReorder ? undefined : "Switch to Your order, with no search or folder filter";
    const items: MenuItem[] = [
      { id: "play", label: t.id === playingId && !paused ? "Pause" : "Play", icon: t.id === playingId && !paused ? <Pause className="size-4.5" /> : <Play className="size-4.5" />, onSelect: () => playFrom(t) },
      { id: "next", label: "Play next", hint: "Right after the track that is playing", icon: <ListPlus className="size-4.5" />, onSelect: () => void playNextUp(project.id, t, project.title).then((ok) => ok && toast(`"${t.title}" plays next`)) },
      { id: "copy", label: "Copy the title", icon: <Copy className="size-4.5" />, onSelect: () => void copyOut(t.title, "Title copied") },
    ];
    if (!mine) return items;
    return [
      ...items,
      { id: "rename", label: "Rename", icon: <Pencil className="size-4.5" />, divider: true, onSelect: () => setSheet({ kind: "rename", track: t }) },
      { id: "note", label: t.note ? "Edit the note" : "Add a note", hint: t.note ?? undefined, icon: <MessageSquareText className="size-4.5" />, onSelect: () => setSheet({ kind: "note", track: t }) },
      { id: "folder", label: t.folder ? `Move out of "${t.folder}"…` : "Move to a folder…", icon: <FolderInput className="size-4.5" />, onSelect: () => setSheet({ kind: "folder", ids: [t.id], current: t.folder ?? "" }) },
      { id: "up", label: "Move up", hint: why, icon: <ArrowUp className="size-4.5" />, disabled: !canReorder || at <= 0, divider: true, onSelect: () => void move(t, "up") },
      { id: "down", label: "Move down", hint: why, icon: <ArrowDown className="size-4.5" />, disabled: !canReorder || at === tracks.length - 1, onSelect: () => void move(t, "down") },
      { id: "top", label: "Move to the top", icon: <ArrowUpToLine className="size-4.5" />, disabled: !canReorder || at <= 0, onSelect: () => void move(t, "top") },
      { id: "bottom", label: "Move to the bottom", icon: <ArrowDownToLine className="size-4.5" />, disabled: !canReorder || at === tracks.length - 1, onSelect: () => void move(t, "bottom") },
      {
        id: "replace",
        label: "Replace the audio",
        hint: `Keeps the title. The audio now becomes version ${t.version} in the history`,
        icon: <RefreshCw className="size-4.5" />,
        divider: true,
        onSelect: () => {
          replaceTarget.current = t;
          replaceRef.current?.click();
        },
      },
      { id: "versions", label: "Version history", hint: t.version > 1 ? `${plural(t.version - 1, "earlier version")}` : "No earlier versions yet", icon: <History className="size-4.5" />, onSelect: () => void openVersions(t) },
      { id: "download", label: "Download", hint: fmtSize(t.bytes), icon: <Download className="size-4.5" />, onSelect: () => void download(t) },
      { id: "delete", label: "Delete this track", icon: <Trash2 className="size-4.5" />, danger: true, divider: true, onSelect: () => setSheet({ kind: "removeTrack", track: t }) },
    ];
  };

  const moreItems: MenuItem[] = [
    { id: "copy", label: "Copy the track list", icon: <ClipboardList className="size-4.5" />, disabled: !tracks.length, onSelect: () => void copyOut([project.title, ...tracks.map((t, i) => `${trackNumber(i + 1)}  ${t.title}  ${fmtClock(t.duration)}`)].join("\n"), "Track list copied") },
    ...(mine
      ? ([
          { id: "select", label: "Select tracks", hint: "Move or delete several at once", icon: <SquareCheckBig className="size-4.5" />, disabled: !tracks.length, onSelect: () => (setTab("tracks"), setSelecting(true)) },
          { id: "refresh", label: "Refresh", icon: <RefreshCw className="size-4.5" />, onSelect: () => void reload() },
          { id: "delete", label: "Delete this cut", icon: <Trash2 className="size-4.5" />, danger: true, divider: true, onSelect: () => setSheet({ kind: "deleteCut" }) },
        ] as MenuItem[])
      : ([{ id: "refresh", label: "Refresh", icon: <RefreshCw className="size-4.5" />, onSelect: () => void reload() }] as MenuItem[])),
  ];

  const summary = [plural(tracks.length, "track"), totals.seconds > 0 ? `${totals.unknown ? "over " : ""}${fmtLength(totals.seconds)}` : null, tracks.length ? fmtSize(totals.bytes) : null, plural(project.listen_count, "listen")].filter(Boolean).join(", ");
  const tabs: { id: ProjectTab; label: string; count: number }[] = mine
    ? [
        { id: "tracks", label: "Tracks", count: tracks.length },
        { id: "share", label: "Share links", count: shares.length },
        { id: "activity", label: "Listens", count: listens.length },
      ]
    : [{ id: "tracks", label: "Tracks", count: tracks.length }];

  return (
    <div
      className="mx-auto max-w-2xl py-5"
      data-cut-project={project.id}
      onDragEnter={(e) => {
        if (!mine || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragDepth((d) => d + 1);
      }}
      onDragOver={(e) => {
        if (mine && e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDragLeave={(e) => {
        if (mine && e.dataTransfer.types.includes("Files")) setDragDepth((d) => Math.max(0, d - 1));
      }}
      onDrop={(e) => {
        if (!mine || !e.dataTransfer.files.length) return;
        e.preventDefault();
        setDragDepth(0);
        void doUpload(e.dataTransfer.files);
      }}
    >
      {dragDepth > 0 && (
        <div className="pointer-events-none fixed inset-4 z-30 grid place-items-center rounded-3xl border-2 border-dashed border-[#c4a574]/70 bg-[#12100e]/85 text-sm font-semibold text-[#c4a574]" data-cut-drop>
          Drop the audio to add it to {project.title}
        </div>
      )}

      <div className="flex items-start gap-4">
        <Cover title={project.title} color={project.color} className="size-20 rounded-2xl text-3xl max-sm:size-16 max-sm:text-2xl" />
        <div className="min-w-0 flex-1">
          {mine ? (
            <div className="flex items-center gap-2">
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value.slice(0, 120))}
                onBlur={() => void commitTitle()}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                  else if (e.key === "Escape") {
                    setTitle(project.title);
                    requestAnimationFrame(() => (document.activeElement as HTMLElement | null)?.blur());
                  }
                }}
                aria-label="Cut title"
                enterKeyHint="done"
                className={cn("-ml-1.5 min-w-0 flex-1 rounded-lg bg-transparent px-1.5 py-0.5 font-serif text-3xl tracking-tight hover:bg-white/[0.04] focus:bg-white/[0.06] max-sm:text-2xl", focusRing)}
                data-cut-title
              />
              {savedMark === "title" && (
                <span role="status" className="inline-flex shrink-0 items-center gap-1 text-xs text-[#9fc3a0]">
                  <Check className="size-3.5" /> Saved
                </span>
              )}
            </div>
          ) : (
            <h1 className="font-serif text-3xl tracking-tight max-sm:text-2xl">{project.title}</h1>
          )}
          <p className="mt-1 text-xs text-[#8a8478]" data-cut-summary>
            {summary}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[#8a8478]">
            <VisBadge visibility={project.visibility} />
            <span>changed {timeAgo(project.updated_at, now)}</span>
            {!mine && ownerProfile && (
              <button type="button" onClick={() => untitledGo({ view: "profile", username: ownerProfile.username })} className={cn("rounded font-semibold text-[#c4a574] hover:underline", focusRing)}>
                by @{ownerProfile.username}
              </button>
            )}
          </p>
        </div>
        <IconBtn label="More for this cut" className="-mr-1.5" onClick={() => setSheet({ kind: "more" })} data-cut-more>
          <MoreHorizontal className="size-5" />
        </IconBtn>
      </div>

      {!mine && project.note && <p className="mt-4 rounded-2xl bg-white/[0.04] px-4 py-3 text-sm whitespace-pre-wrap text-[#cfc8ba]">{project.note}</p>}

      <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center" data-cut-actions>
        <Btn variant="primary" size="md" icon={<Play className="size-4 fill-current" />} disabled={!visible.length} onClick={() => playAll(false)} data-cut-playall>
          Play all
        </Btn>
        <Btn variant="soft" size="md" icon={<Shuffle className="size-4" />} disabled={visible.length < 2} onClick={() => playAll(true)} data-cut-shuffleall>
          Shuffle
        </Btn>
        {mine && (
          <>
            <Btn variant="soft" size="md" icon={<Upload className="size-4" />} busy={!!upload} onClick={() => fileRef.current?.click()} data-cut-upload>
              Upload
            </Btn>
            <Btn variant="soft" size="md" icon={<Share2 className="size-4" />} onClick={() => setTab("share")} data-cut-share>
              Share
            </Btn>
          </>
        )}
      </div>

      {mine && (
        <details className="group mt-3 rounded-2xl border border-white/[0.07] bg-white/[0.025]" data-cut-settings>
          <summary className={cn("flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-2xl px-4 text-sm font-semibold text-[#cfc8ba] [&::-webkit-details-marker]:hidden", focusRing)}>
            Details: who can open it, note, colour
            <span className="ml-auto text-xs font-normal text-[#8a8478] group-open:hidden">Show</span>
            <span className="ml-auto hidden text-xs font-normal text-[#8a8478] group-open:inline">Hide</span>
          </summary>
          <div className="space-y-4 px-4 pt-1 pb-4">
            <div>
              <p className="mb-1.5 text-xs text-[#8a8478]">Who can open it</p>
              <Segmented label="Who can open this cut" value={project.visibility} onChange={(v) => void setVisibility(v)} options={(["private", "unlisted", "public"] as Visibility[]).map((v) => ({ id: v, label: VISIBILITY[v].label }))} testId="cut-visibility" />
              <p className="mt-1.5 text-xs text-[#8a8478]">{VISIBILITY[project.visibility].blurb}</p>
            </div>
            <label className="block text-xs text-[#8a8478]">
              <span className="flex items-center justify-between gap-2">
                <span>Note for listeners. People who open a share link see it.</span>
                {savedMark === "note" ? (
                  <span role="status" className="inline-flex items-center gap-1 text-[#9fc3a0]">
                    <Check className="size-3.5" /> Saved
                  </span>
                ) : (
                  <span className="tabular-nums">{note.length}/500</span>
                )}
              </span>
              <textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 500))} onBlur={() => void commitNote()} placeholder="Rough mix. The second verse is a placeholder." rows={2} className={cn(inputClass, "mt-1.5 resize-y text-sm")} data-cut-note />
            </label>
            <div>
              <p className="mb-1.5 text-xs text-[#8a8478]">Cover colour</p>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Cover colour">
                {COLORS.map((c) => (
                  <button key={c.hex} type="button" role="radio" aria-checked={project.color === c.hex} aria-label={c.name} title={c.name} onClick={() => void setColor(c.hex)} className={cn("grid size-9 place-items-center rounded-full transition active:scale-95 max-md:size-11 motion-reduce:transition-none", focusRing)} style={{ background: c.hex }} data-color={c.hex}>
                    {project.color === c.hex && <Check className="size-4 text-black/80" />}
                  </button>
                ))}
              </div>
            </div>
            <label className="block text-xs text-[#8a8478]">
              Put new uploads in a folder (leave empty for none)
              <input value={uploadFolder} onChange={(e) => setUploadFolder(e.target.value.slice(0, 80))} placeholder="Vocals" list="cut-folders" className={cn(inputClass, "mt-1.5 text-sm")} data-cut-upload-folder />
              <datalist id="cut-folders">
                {folders.map((f) => (
                  <option key={f.name} value={f.name} />
                ))}
              </datalist>
            </label>
          </div>
        </details>
      )}

      <input
        ref={fileRef}
        type="file"
        accept={AUDIO_ACCEPT}
        multiple
        className="hidden"
        data-cut-file
        onChange={(e) => {
          const input = e.currentTarget;
          const files = input.files;
          if (files?.length) void doUpload(files).finally(() => (input.value = ""));
          else input.value = "";
        }}
      />
      <input
        ref={replaceRef}
        type="file"
        accept={AUDIO_ACCEPT}
        className="hidden"
        data-cut-replace-file
        onChange={async (e) => {
          const input = e.currentTarget;
          const raw = input.files?.[0];
          const track = replaceTarget.current;
          if (!raw || !track) return void (input.value = "");
          setUpload({ index: 0, total: 1, name: raw.name, fraction: 0 });
          try {
            const [f] = await snapshotAudioFiles([raw]);
            input.value = "";
            if (!f || !isUntitledAudioFile(f)) return toast(`Pick audio: mp3, wav, m4a, flac or mp4. That was ${raw.type || "an unknown type"}.`, "error");
            await replaceTrackAudio(track, f, (fraction) => setUpload({ index: 0, total: 1, name: raw.name, fraction }));
            toast(`"${track.title}" is now version ${track.version + 1}`, "success");
            await reload();
          } catch (err) {
            input.value = "";
            toast(String((err as Error)?.message ?? err), "error");
          } finally {
            setUpload(null);
          }
        }}
      />

      {upload && (
        <div className="mt-3 rounded-2xl border border-[#c4a574]/30 bg-[#c4a574]/[0.07] px-4 py-3" data-cut-uploading>
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="min-w-0 truncate text-[#f4f1ea]">
              Uploading {upload.total > 1 ? `${upload.index + 1} of ${upload.total}: ` : ""}
              {upload.name}
            </span>
            <span className="tabular-nums text-[#c4a574]">{Math.round(upload.fraction * 100)}%</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label="Upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(upload.fraction * 100)}>
            <div className="h-full rounded-full bg-[#c4a574] transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${Math.round(upload.fraction * 100)}%` }} />
          </div>
          <p className="mt-1.5 text-[11px] text-[#8a8478]">Keep this screen open until it finishes.</p>
        </div>
      )}

      {tabs.length > 1 && (
        <div className="mt-5 flex gap-1 border-b border-white/[0.07]" role="tablist" aria-label="Parts of this cut">
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" id={`cut-tab-${t.id}`} aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={cn("-mb-px inline-flex min-h-11 items-center gap-1.5 border-b-2 px-3 text-sm font-semibold", tab === t.id ? "border-[#c4a574] text-[#c4a574]" : "border-transparent text-[#8a8478] hover:text-[#cfc8ba]", focusRing)} data-cut-tab={t.id}>
              {t.label}
              <span className="text-xs font-normal tabular-nums opacity-70">{t.count}</span>
            </button>
          ))}
        </div>
      )}

      {tab === "tracks" && (
        <div className="mt-4" role={tabs.length > 1 ? "tabpanel" : undefined} aria-labelledby={tabs.length > 1 ? "cut-tab-tracks" : undefined}>
          {tracks.length > 3 && (
            <div className="mb-2 flex items-center gap-2">
              <label className="relative min-w-0 flex-1">
                <span className="sr-only">Search the tracks of this cut</span>
                <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[#8a8478]" />
                <input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setQuery("")} placeholder="Search tracks" enterKeyHint="search" className={cn(inputClass, "rounded-full py-2 pr-3 pl-10 text-sm")} data-track-search />
              </label>
              <label className="shrink-0">
                <span className="sr-only">Sort the tracks</span>
                <select value={sort} onChange={(e) => setSort(e.target.value as TrackSort)} className={selectClass} data-track-sort>
                  {TRACK_SORTS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          {folders.length > 0 && (
            <div className="mb-2 flex items-center gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Folders">
              <Chip active={folderFilter === "all"} count={tracks.length} onClick={() => setFolderFilter("all")} data-folder="all">
                All
              </Chip>
              {folders.map((f) => (
                <Chip key={f.name} active={folderFilter === f.name} count={f.count} icon={<FolderOpen className="size-3.5" />} onClick={() => setFolderFilter(f.name)} data-folder={f.name}>
                  <span className="max-w-32 truncate">{f.name}</span>
                </Chip>
              ))}
              {loose > 0 && (
                <Chip active={folderFilter === ""} count={loose} onClick={() => setFolderFilter("")} data-folder="">
                  No folder
                </Chip>
              )}
            </div>
          )}

          {selecting && (
            <div className="sticky top-0 z-10 mb-2 flex flex-wrap items-center gap-2 rounded-2xl border border-[#c4a574]/40 bg-[#1b1712] px-3 py-2" data-select-bar>
              <span className="text-sm font-semibold" role="status">
                {selected.size} selected
              </span>
              <Btn variant="ghost" onClick={() => setSelected(selected.size === visible.length ? new Set() : new Set(visible.map((t) => t.id)))} data-select-all>
                {selected.size === visible.length ? "Select none" : "Select all"}
              </Btn>
              <span className="ml-auto flex flex-wrap gap-2">
                <Btn variant="soft" icon={<FolderInput className="size-3.5" />} disabled={!selected.size} onClick={() => setSheet({ kind: "folder", ids: [...selected], current: "" })} data-select-folder>
                  Folder
                </Btn>
                <Btn variant="danger" icon={<Trash2 className="size-3.5" />} disabled={!selected.size} onClick={() => setSheet({ kind: "removeMany" })} data-select-delete>
                  Delete
                </Btn>
                <Btn variant="outline" onClick={stopSelecting} data-select-done>
                  Done
                </Btn>
              </span>
            </div>
          )}

          {tracks.length === 0 ? (
            <Empty icon={<Upload className="size-6" />} title={mine ? "No tracks yet" : "Nothing in this cut yet"} body={mine ? "Upload a take, or drag audio files onto this screen. mp3, wav, m4a, flac and mp4 all work, up to 1 GB each." : undefined} testId="cut-empty">
              {mine && (
                <Btn variant="primary" icon={<Upload className="size-4" />} onClick={() => fileRef.current?.click()}>
                  Upload audio
                </Btn>
              )}
            </Empty>
          ) : visible.length === 0 ? (
            <Empty icon={<Search className="size-6" />} title="No tracks match" testId="cut-nomatch">
              <Btn variant="outline" onClick={() => (setQuery(""), setFolderFilter("all"))}>
                Show all tracks
              </Btn>
            </Empty>
          ) : (
            <ol className="space-y-0.5" data-track-list>
              {visible.map((t, i) => {
                const current = t.id === playingId;
                const isPlaying = current && !paused;
                const at = tracks.indexOf(t);
                return (
                  <li key={t.id} className={cn("group flex items-center gap-1.5 rounded-2xl py-1 pr-1 pl-1.5 transition-colors motion-reduce:transition-none", current ? "bg-[#c4a574]/[0.09]" : "hover:bg-white/[0.045]")} data-track={t.id} data-current={current || undefined}>
                    {selecting ? (
                      <label className="grid size-11 shrink-0 cursor-pointer place-items-center">
                        <span className="sr-only">Select {t.title}</span>
                        <input type="checkbox" checked={selected.has(t.id)} onChange={() => toggleSelected(t.id)} className="size-5 accent-[#c4a574]" data-track-check />
                      </label>
                    ) : (
                      <button type="button" onClick={() => playFrom(t)} aria-label={isPlaying ? `Pause ${t.title}` : `Play ${t.title}`} className={cn("grid size-11 shrink-0 place-items-center rounded-full transition active:scale-95 motion-reduce:transition-none", current ? "bg-[#c4a574] text-black" : "bg-white/[0.07] text-[#c4a574] hover:bg-white/[0.12]", focusRing)} data-track-play>
                        {isPlaying ? <Pause className="size-4 fill-current" /> : <Play className="size-4 translate-x-px fill-current" />}
                      </button>
                    )}
                    <div onClick={() => (selecting ? toggleSelected(t.id) : playFrom(t))} className="min-w-0 flex-1 cursor-pointer py-1" data-track-body>
                      <span className={cn("block truncate text-sm font-semibold", current && "text-[#c4a574]")} data-track-name>{t.title}</span>
                      <span className="flex flex-wrap items-center gap-x-2 text-[11px] tabular-nums text-[#8a8478]">
                        <span>{trackNumber(sort === "order" && at >= 0 ? at + 1 : i + 1)}</span>
                        <span>{fmtClock(t.duration)}</span>
                        <span>{fmtSize(t.bytes)}</span>
                        {t.version > 1 && <span className="rounded bg-white/[0.08] px-1 text-[#cfc8ba]">v{t.version}</span>}
                        {t.folder && (
                          <span className="inline-flex max-w-28 items-center gap-0.5 truncate">
                            <FolderOpen className="size-3 shrink-0" />
                            {t.folder}
                          </span>
                        )}
                        <span>{plural(t.listen_count, "listen")}</span>
                        {cues[t.id] ? (
                          <span className="inline-flex items-center gap-0.5 text-[#c4a574]">
                            <StickyNote className="size-3" />
                            {cues[t.id]}
                          </span>
                        ) : null}
                      </span>
                      {t.note && <span className="mt-0.5 block truncate text-xs text-[#cfc8ba]/80 italic">{t.note}</span>}
                    </div>
                    {canReorder && !selecting && (
                      <span className="flex max-md:hidden md:opacity-0 md:transition-opacity md:group-focus-within:opacity-100 md:group-hover:opacity-100">
                        <IconBtn label={`Move ${t.title} up`} size="sm" disabled={at <= 0 || moving} onClick={() => void move(t, "up")} data-track-up>
                          <ArrowUp className="size-4" />
                        </IconBtn>
                        <IconBtn label={`Move ${t.title} down`} size="sm" disabled={at === tracks.length - 1 || moving} onClick={() => void move(t, "down")} data-track-down>
                          <ArrowDown className="size-4" />
                        </IconBtn>
                      </span>
                    )}
                    {!selecting && (
                      <IconBtn label={`More for ${t.title}`} onClick={() => setSheet({ kind: "track", track: t })} data-track-menu>
                        <MoreHorizontal className="size-5" />
                      </IconBtn>
                    )}
                  </li>
                );
              })}
            </ol>
          )}

          {mine && tracks.length > 0 && !selecting && <p className="mt-4 text-center text-xs text-[#8a8478]">Drag audio files onto this screen to add them.</p>}
        </div>
      )}

      {tab === "share" && mine && (
        <div className="mt-4" role="tabpanel" aria-labelledby="cut-tab-share">
          <SharePanel project={project} shares={shares} onChange={() => void reload()} />
        </div>
      )}
      {tab === "activity" && mine && (
        <div className="mt-4" role="tabpanel" aria-labelledby="cut-tab-activity">
          <ActivityPanel listens={listens} tracks={tracks} onRefresh={reload} onShare={() => setTab("share")} />
        </div>
      )}

      <MenuSheet open={sheet?.kind === "more"} title={project.title} items={moreItems} onClose={() => setSheet(null)} testId="cut-project-more" />
      <MenuSheet open={sheet?.kind === "track"} title={sheet?.kind === "track" ? sheet.track.title : ""} items={sheet?.kind === "track" ? trackMenu(sheet.track) : []} onClose={() => setSheet(null)} testId="track-menu-sheet" />
      <PromptSheet
        open={sheet?.kind === "rename"}
        title="Rename the track"
        label="Title"
        maxLength={200}
        initial={sheet?.kind === "rename" ? sheet.track.title : ""}
        confirmLabel="Rename"
        onSubmit={async (value) => {
          if (sheet?.kind !== "rename") return;
          if (value === sheet.track.title) return;
          if (!(await renameTrack(sheet.track.id, value))) return false;
          await reload();
        }}
        onClose={() => setSheet(null)}
        testId="track-rename-sheet"
      />
      <PromptSheet
        open={sheet?.kind === "note"}
        title="Note on this track"
        label={sheet?.kind === "note" ? sheet.track.title : ""}
        maxLength={500}
        allowEmpty
        initial={sheet?.kind === "note" ? (sheet.track.note ?? "") : ""}
        placeholder="Needs a new bass take"
        confirmLabel="Save the note"
        note="Shows under the track here. If the cut is public, visitors see it too."
        onSubmit={async (value) => {
          if (sheet?.kind !== "note") return;
          if (!(await setTrackNote(sheet.track.id, value))) return false;
          await reload();
        }}
        onClose={() => setSheet(null)}
        testId="track-note-sheet"
      />
      <PromptSheet
        open={sheet?.kind === "folder"}
        title={sheet?.kind === "folder" && sheet.ids.length > 1 ? `Move ${sheet.ids.length} tracks to a folder` : "Move to a folder"}
        label="Folder name (leave empty for no folder)"
        maxLength={80}
        allowEmpty
        initial={sheet?.kind === "folder" ? sheet.current : ""}
        placeholder="Vocals"
        suggestions={folders.map((f) => f.name)}
        confirmLabel="Move"
        onSubmit={async (value) => {
          if (sheet?.kind !== "folder") return;
          if (!(await setTracksFolder(sheet.ids, value || null))) return false;
          toast(value ? `Moved to "${value}"` : "Moved out of its folder", "success");
          stopSelecting();
          await reload();
        }}
        onClose={() => setSheet(null)}
        testId="track-folder-sheet"
      />
      <ConfirmSheet
        open={sheet?.kind === "removeTrack"}
        title="Delete this track?"
        danger
        confirmLabel="Delete the track"
        body={
          sheet?.kind === "removeTrack" ? (
            <>
              <strong className="text-[#f4f1ea]">{sheet.track.title}</strong> and its audio go{sheet.track.version > 1 ? `, with ${plural(sheet.track.version - 1, "earlier version")}` : ""}. This cannot be undone.
            </>
          ) : null
        }
        onConfirm={async () => {
          if (sheet?.kind !== "removeTrack") return;
          if (await removeTrack(sheet.track)) toast(`"${sheet.track.title}" deleted`);
          await reload();
        }}
        onClose={() => setSheet(null)}
        testId="track-delete-sheet"
      />
      <ConfirmSheet
        open={sheet?.kind === "removeMany"}
        title={`Delete ${plural(picked.length, "track")}?`}
        danger
        confirmLabel={`Delete ${plural(picked.length, "track")}`}
        body={
          <>
            <span className="block">Their audio and earlier versions go too. This cannot be undone.</span>
            <span className="mt-2 block text-[#f4f1ea]">
              {picked.slice(0, 6).map((t) => t.title).join(", ")}
              {picked.length > 6 ? ` and ${picked.length - 6} more` : ""}
            </span>
          </>
        }
        onConfirm={async () => {
          const removed = await removeTracks(picked);
          toast(`${plural(removed, "track")} deleted`);
          stopSelecting();
          await reload();
        }}
        onClose={() => setSheet(null)}
        testId="tracks-delete-sheet"
      />
      <ConfirmSheet
        open={sheet?.kind === "deleteCut"}
        title="Delete this cut?"
        danger
        confirmLabel="Delete for good"
        typeToConfirm={tracks.length > 0 ? "delete" : undefined}
        body={
          <>
            <strong className="text-[#f4f1ea]">{project.title}</strong> goes, with {tracks.length === 0 ? "no tracks in it" : `its ${plural(tracks.length, "track")} and every earlier version of them`}. Its share links stop working. This cannot be undone.
          </>
        }
        onConfirm={async () => {
          if (await deleteProject(project.id)) {
            toast(`"${project.title}" deleted`);
            untitledHome();
          }
        }}
        onClose={() => setSheet(null)}
        testId="cut-delete-sheet"
      />
      <CutSheet open={sheet?.kind === "failed"} title="Some files did not upload" onClose={() => setSheet(null)} testId="upload-failed-sheet">
        <p className="text-sm text-[#cfc8ba]">The rest are in the cut. These were left out:</p>
        <ul className="mt-3 space-y-2">
          {(sheet?.kind === "failed" ? sheet.list : []).map((f, i) => (
            <li key={i} className="rounded-xl bg-white/[0.04] px-3 py-2 text-sm">
              <span className="block truncate font-semibold">{f.name}</span>
              <span className="block text-xs text-[#eaa9a9]">{f.reason}</span>
            </li>
          ))}
        </ul>
      </CutSheet>
      <VersionsSheet
        state={sheet?.kind === "versions" ? sheet : null}
        onClose={() => setSheet(null)}
        onDownload={(track, v) => void download(track, v.path, `${track.title} v${v.version}`)}
        onRestore={async (track, v) => {
          if (await restoreTrackVersion(track, v)) {
            toast(`"${track.title}" is back on version ${v.version}'s audio`, "success");
            setSheet(null);
            await reload();
          }
        }}
      />
    </div>
  );
}

function VersionsSheet({
  state,
  onClose,
  onRestore,
  onDownload,
}: {
  state: { track: UntitledTrack; versions: UntitledTrackVersion[] | null } | null;
  onClose: () => void;
  onRestore: (track: UntitledTrack, v: UntitledTrackVersion) => Promise<void>;
  onDownload: (track: UntitledTrack, v: UntitledTrackVersion) => void;
}) {
  const [preview, setPreview] = useState<{ id: string; url: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const now = useNow();
  useEffect(() => {
    if (!state) {
      setPreview(null);
      setAsking(null);
    }
  }, [state]);
  const track = state?.track;
  return (
    <CutSheet open={!!state} title={track ? `Versions: ${track.title}` : ""} onClose={onClose} testId="versions-sheet" wide>
      {track && (
        <>
          <p className="text-sm text-[#cfc8ba]">
            Playing now: version {track.version} ({fmtClock(track.duration)}, {fmtSize(track.bytes)}).
          </p>
          {state.versions === null ? (
            <div className="mt-3">
              <SkeletonRows rows={2} label="Loading versions" />
            </div>
          ) : state.versions.length === 0 ? (
            <p className="mt-4 text-sm text-[#8a8478]">No earlier versions yet. Replace the audio of this track and the old take is kept here.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {state.versions.map((v) => (
                <li key={v.id} className="rounded-2xl border border-white/[0.07] p-3" data-version={v.version}>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold">Version {v.version}</div>
                      <div className="text-xs tabular-nums text-[#8a8478]">
                        {fmtClock(v.duration)}, {fmtSize(v.bytes)}, replaced {timeAgo(v.created_at, now)}
                      </div>
                    </div>
                    <Btn
                      variant="soft"
                      icon={<Play className="size-3.5 fill-current" />}
                      busy={busy === `p${v.id}`}
                      onClick={async () => {
                        if (preview?.id === v.id) return setPreview(null);
                        setBusy(`p${v.id}`);
                        const url = await trackUrl(v.path);
                        setBusy(null);
                        if (!url) return toast("That version could not be fetched.", "error");
                        if (!useUntitled.getState().paused) togglePlayback(); // one sound at a time
                        setPreview({ id: v.id, url });
                      }}
                    >
                      {preview?.id === v.id ? "Hide" : "Listen"}
                    </Btn>
                    <IconBtn label={`Download version ${v.version}`} size="sm" onClick={() => onDownload(track, v)}>
                      <Download className="size-4" />
                    </IconBtn>
                    <Btn variant="outline" onClick={() => setAsking(asking === v.id ? null : v.id)} data-version-restore>
                      Restore
                    </Btn>
                  </div>
                  {preview?.id === v.id && <audio controls autoPlay src={preview.url} className="mt-3 h-10 w-full" />}
                  {asking === v.id && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-white/[0.05] px-3 py-2 text-xs text-[#cfc8ba]">
                      <span className="min-w-0 flex-1">Use this audio again? The audio playing now is kept as a version, so nothing is lost.</span>
                      <Btn
                        variant="primary"
                        busy={busy === `r${v.id}`}
                        onClick={async () => {
                          setBusy(`r${v.id}`);
                          await onRestore(track, v);
                          setBusy(null);
                        }}
                        data-version-confirm
                      >
                        Yes, restore
                      </Btn>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </CutSheet>
  );
}
