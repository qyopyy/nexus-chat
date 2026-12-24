"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2, X } from "lucide-react";
import { toast, useApp } from "@/store/app";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import Avatar from "@/components/ui/Avatar";
import { followList, mediaUrl, type Story } from "@/lib/gram";
import {
  addToHighlight,
  applyHighlightOrder,
  createHighlight,
  deleteHighlight,
  highlightCover,
  listGramCloseFriends,
  listHighlights,
  loadHighlightOrder,
  myStoriesForArchive,
  removeHighlightItem,
  renameHighlight,
  saveHighlightOrder,
  setGramCloseFriend,
  type Highlight,
} from "@/lib/gramCircles";

/**
 * Story highlights archive + close-friends manager (1.52.0), shown on the
 * NexusGram profile. Highlights snapshot story media, so they outlive the
 * 24/48 h story expiry. Everything fails soft until the nightly23
 * migration is applied (lists just come back empty).
 */
export function HighlightsSection({ userId, mine }: { userId: string; mine: boolean }) {
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [viewing, setViewing] = useState<Highlight | null>(null);
  const [managing, setManaging] = useState(false);

  const load = useCallback(() => {
    void listHighlights(userId).then((h) => setHighlights(applyHighlightOrder(h, loadHighlightOrder())));
  }, [userId]);
  useEffect(load, [load]);

  if (!mine && highlights.length === 0) return null;
  return (
    <div className="mt-4 px-4">
      <div className="flex gap-3 overflow-x-auto pb-1 [scrollbar-width:none]">
        {highlights.map((h) => {
          const cover = highlightCover(h);
          return (
            <button key={h.id} onClick={() => setViewing(h)} className="flex w-[68px] shrink-0 flex-col items-center gap-1">
              <span className="grid size-14 place-items-center overflow-hidden rounded-full bg-hover ring-2 ring-white/20">
                {cover ? <img src={mediaUrl(cover.path)} alt="" className="size-full object-cover" /> : <span className="text-lg">✨</span>}
              </span>
              <span className="w-full truncate text-center text-[11px] text-sub">{h.title}</span>
            </button>
          );
        })}
        {mine && (
          <button onClick={() => setManaging(true)} className="flex w-[68px] shrink-0 flex-col items-center gap-1">
            <span className="grid size-14 place-items-center rounded-full border border-dashed border-[#463070] text-sub"><Plus className="size-5" /></span>
            <span className="w-full truncate text-center text-[11px] text-sub">New</span>
          </button>
        )}
      </div>
      {viewing && <HighlightViewer highlight={viewing} mine={mine} onClose={() => setViewing(null)} onChanged={() => { setViewing(null); load(); }} />}
      {managing && <HighlightManager onClose={() => { setManaging(false); load(); }} />}
    </div>
  );
}

function HighlightViewer({ highlight, mine, onClose, onChanged }: { highlight: Highlight; mine: boolean; onClose: () => void; onChanged: () => void }) {
  const [i, setI] = useState(0);
  const item = highlight.items[i];
  return (
    <div className="fixed inset-0 z-[90] flex flex-col bg-black/95" onClick={onClose}>
      <div className="flex items-center gap-2 px-4 py-3 text-white">
        <span className="font-bold">{highlight.title}</span>
        <span className="text-xs text-white/60">{highlight.items.length ? `${i + 1}/${highlight.items.length}` : "empty"}</span>
        <button className="ml-auto grid size-8 place-items-center rounded-full hover:bg-white/10" aria-label="Close"><X className="size-5" /></button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center" onClick={(e) => e.stopPropagation()}>
        {item ? (
          <>
            {item.media.type === "video" ? (
              <video src={mediaUrl(item.media.path)} poster={mediaUrl(item.media.poster)} controls autoPlay playsInline className="max-h-full max-w-full object-contain" />
            ) : (
              <img src={mediaUrl(item.media.path)} alt="" className="max-h-full max-w-full object-contain" />
            )}
            {item.caption && <p className="absolute bottom-6 left-1/2 w-full max-w-md -translate-x-1/2 px-4 text-center text-sm font-semibold text-white [text-shadow:0_1px_8px_rgba(0,0,0,.8)]">{item.caption}</p>}
            <button className="absolute inset-y-0 left-0 w-1/3" aria-label="Previous" onClick={() => setI((v) => Math.max(0, v - 1))} />
            <button className="absolute inset-y-0 right-0 w-1/3" aria-label="Next" onClick={() => setI((v) => Math.min(highlight.items.length - 1, v + 1))} />
            {mine && (
              <button
                className="absolute right-3 bottom-3 grid size-9 place-items-center rounded-full bg-black/60 text-white"
                aria-label="Remove from highlight"
                onClick={() => void removeHighlightItem(item.id).then(onChanged).catch((e: Error) => toast(e.message, "error"))}
              >
                <Trash2 className="size-4" />
              </button>
            )}
          </>
        ) : (
          <p className="text-sm text-white/60">Nothing in this highlight yet.</p>
        )}
      </div>
    </div>
  );
}

function HighlightManager({ onClose }: { onClose: () => void }) {
  const meId = useApp((s) => s.userId);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [stories, setStories] = useState<Story[]>([]);
  const [title, setTitle] = useState("");
  const [target, setTarget] = useState("");
  const load = useCallback(() => {
    if (!meId) return;
    void listHighlights(meId).then((raw) => {
      const h = applyHighlightOrder(raw, loadHighlightOrder());
      setHighlights(h);
      setTarget((cur) => cur || h[0]?.id || "");
    });
    void myStoriesForArchive().then(setStories);
  }, [meId]);

  /** Reorder (v1.66.0): the order is kept on this device (no position column server-side). */
  const move = (id: string, dir: -1 | 1) => {
    const i = highlights.findIndex((h) => h.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= highlights.length) return;
    const next = [...highlights];
    [next[i], next[j]] = [next[j], next[i]];
    setHighlights(next);
    saveHighlightOrder(next.map((h) => h.id));
  };

  const rename = (h: Highlight) => {
    const name = window.prompt("Rename highlight", h.title)?.trim();
    if (!name || name === h.title) return;
    void renameHighlight(h.id, name)
      .then(load)
      .catch((e: Error) => toast(e.message, "error"));
  };
  useEffect(load, [load]);
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/70 sm:items-center" onClick={onClose}>
      <div className="max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-chat p-4 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center">
          <span className="flex-1 font-bold">Story highlights</span>
          <button onClick={onClose} className="grid size-8 place-items-center rounded-full hover:bg-hover" aria-label="Close"><X className="size-5" /></button>
        </div>
        <p className="mt-1 text-xs text-sub">Highlights keep your stories after they expire. Pick stories below to file them into a highlight.</p>
        <div className="mt-3 flex gap-2">
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={30} placeholder="New highlight name" className="min-w-0 flex-1 rounded-xl bg-[#25123f] px-3 py-2 text-sm outline-none" />
          <button
            className="rounded-full bg-accent px-4 py-2 text-sm font-bold text-white"
            onClick={() => void createHighlight(title).then((h) => { setTitle(""); setTarget(h.id); load(); }).catch((e: Error) => toast(e.message, "error"))}
          >
            Create
          </button>
        </div>
        {highlights.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {highlights.map((h, i) => (
              <span key={h.id} className={cn("flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold", target === h.id ? "bg-accent text-white" : "bg-hover")}>
                <button onClick={() => setTarget(h.id)}>{h.title} ({h.items.length})</button>
                <button aria-label={`Rename ${h.title}`} onClick={() => rename(h)}><Pencil className="size-3.5" /></button>
                <button aria-label={`Move ${h.title} earlier`} disabled={i === 0} onClick={() => move(h.id, -1)} className="disabled:opacity-30"><ArrowUp className="size-3.5" /></button>
                <button aria-label={`Move ${h.title} later`} disabled={i === highlights.length - 1} onClick={() => move(h.id, 1)} className="disabled:opacity-30"><ArrowDown className="size-3.5" /></button>
                <button aria-label={`Delete ${h.title}`} onClick={() => void deleteHighlight(h.id).then(load).catch((e: Error) => toast(e.message, "error"))}><Trash2 className="size-3.5" /></button>
              </span>
            ))}
          </div>
        )}
        {highlights.length > 1 && <p className="mt-1.5 text-[11px] text-sub">Order is kept on this device.</p>}
        <div className="mt-3 grid grid-cols-3 gap-2">
          {stories.map((s) => {
            const filed = highlights.find((h) => h.id === target)?.items.some((i) => i.media.path === s.media.path && i.story_created_at === s.created_at);
            return (
              <button
                key={s.id}
                disabled={!target || filed}
                onClick={() => void addToHighlight(target, s).then(load).catch((e: Error) => toast(e.message, "error"))}
                className="relative overflow-hidden rounded-xl disabled:opacity-40"
              >
                <img src={mediaUrl(s.media.poster ?? s.media.path)} alt="" className="aspect-[3/4] w-full object-cover" />
                <span className="absolute inset-x-0 bottom-0 bg-black/60 px-1 py-0.5 text-[10px] text-white">{new Date(s.created_at).toLocaleDateString()}{filed ? " ✓" : ""}</span>
              </button>
            );
          })}
          {stories.length === 0 && <p className="col-span-3 text-sm text-sub">No stories yet — post one and it can be archived here, even after it expires.</p>}
        </div>
      </div>
    </div>
  );
}

/** Close-friends manager for your own Gram profile. */
export function CloseFriendsCard() {
  const meId = useApp((s) => s.userId);
  const profiles = useApp((s) => s.profiles);
  const [list, setList] = useState<string[]>([]);
  const [following, setFollowing] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const load = useCallback(() => {
    if (!meId) return;
    void listGramCloseFriends().then(setList);
    void followList(meId, "following").then(setFollowing);
  }, [meId]);
  useEffect(load, [load]);
  if (!meId) return null;
  return (
    <div className="mx-4 mt-4 rounded-2xl border border-[#37215c] bg-[#1a0c2c] p-3">
      <button className="flex w-full items-center gap-2 text-left" onClick={() => setOpen((v) => !v)}>
        <span className="text-sm font-bold">💚 Close friends</span>
        <span className="text-xs text-sub">{list.length} on your list — only they see your 💚 stories</span>
        <span className="ml-auto text-xs text-sub">{open ? "Hide" : "Manage"}</span>
      </button>
      {open && (
        <div className="mt-2 space-y-1">
          {following.length === 0 && <p className="text-sm text-sub">You don't follow anyone on NexusGram yet.</p>}
          {following.map((id) => {
            const on = list.includes(id);
            return (
              <div key={id} className="flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-[#1e0f33]">
                <Avatar userId={id} size={30} plain />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{profiles[id]?.display_name ?? profiles[id]?.username ?? "…"}</span>
                <button
                  onClick={() => void setGramCloseFriend(id, !on).then(load).catch((e: Error) => toast(e.message, "error"))}
                  className={cn("rounded-full px-3 py-1 text-xs font-bold", on ? "bg-emerald-500 text-white" : "bg-hover")}
                >
                  {on ? "Close friend ✓" : "Add"}
                </button>
              </div>
            );
          })}
          <p className="px-2 pt-1 text-[11px] text-sub">People aren't told when you add or remove them.</p>
        </div>
      )}
    </div>
  );
}

export async function gramCloseFriendsAvailable(): Promise<boolean> {
  const { error } = await supabase.from("gram_close_friends").select("friend_id").limit(1);
  return !error;
}
