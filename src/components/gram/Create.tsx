"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, X } from "lucide-react";
import { toast, useApp } from "@/store/app";
import Avatar from "@/components/ui/Avatar";
import { cn } from "@/lib/utils";
import { createPost, createStory, GRAM_GENRES, GRAM_MOODS, gramHome, mediaKind, uploadMedia, useGram, type GramGenre, type GramMood, type Media } from "@/lib/gram";
import { can } from "@/lib/privileges";
import { loadDrafts, saveDrafts } from "@/lib/gramPlus";
import { CaptionAssistant } from "./GramTrio";

const TABS = [
  ["post", "Post", "Photos or a video for your profile grid"],
  ["short", "Short", "A vertical video up to 3 minutes"],
  ["story", "Story", "Disappears after 24 or 48 hours"],
] as const;

export default function Create() {
  const meId = useApp((s) => s.userId);
  const mode = useGram((s) => s.create);
  const remixOf = useGram((s) => s.remixOf);
  const [kind, setKind] = useState<"post" | "short" | "story">("post");
  const [files, setFiles] = useState<File[]>([]);
  const [urls, setUrls] = useState<string[]>([]);
  const [caption, setCaption] = useState("");
  const [alt, setAlt] = useState("");
  const [mood, setMood] = useState<GramMood | null>(null);
  const [genre, setGenre] = useState<GramGenre | null>(null);
  const [hours, setHours] = useState<24 | 48>(can.longStories() ? 48 : 24);
  const [audience, setAudience] = useState<"public" | "close">("public");
  const [busy, setBusy] = useState<string | null>(null);
  const pick = useRef<HTMLInputElement>(null);
  // Draft autosave (v1.66.0): the composer text is kept in a dedicated
  // "autosave" draft slot on this device and offered back next time.
  const [restoreOffer, setRestoreOffer] = useState<{ caption: string; mood: GramMood | null; genre: GramGenre | null; kind: "post" | "short" } | null>(null);

  useEffect(() => {
    if (mode) {
      setKind(mode);
      setFiles([]);
      setCaption(remixOf ? "Remix ✨ " : "");
      setAlt("");
      setMood(null);
      setGenre(null);
      setHours(can.longStories() ? 48 : 24);
      const auto = !remixOf ? loadDrafts().find((d) => d.id === "autosave") : undefined;
      setRestoreOffer(auto && auto.caption.trim() ? { caption: auto.caption, mood: (auto.mood as GramMood | null) ?? null, genre: (auto.genre as GramGenre | null) ?? null, kind: auto.kind } : null);
    }
  }, [mode, remixOf]);

  // Debounced autosave of the composer (caption text only — picked files
  // can't be persisted, and the offer says so).
  useEffect(() => {
    if (!mode || remixOf || kind === "story") return;
    const t = window.setTimeout(() => {
      const rest = loadDrafts().filter((d) => d.id !== "autosave");
      if (caption.trim()) {
        saveDrafts([{ id: "autosave", kind, caption, mood: mood ?? null, genre: genre ?? null, updatedAt: Date.now() }, ...rest]);
      } else if (rest.length !== loadDrafts().length) {
        saveDrafts(rest);
      }
    }, 800);
    return () => window.clearTimeout(t);
  }, [mode, remixOf, kind, caption, mood, genre]);

  const clearAutosave = () => saveDrafts(loadDrafts().filter((d) => d.id !== "autosave"));
  useEffect(() => {
    const u = files.map((f) => URL.createObjectURL(f));
    setUrls(u);
    return () => u.forEach((x) => URL.revokeObjectURL(x));
  }, [files]);

  if (!mode) return null;
  const close = () => {
    if (busy) return;
    useGram.setState({ create: null, remixOf: null });
  };
  const accept = kind === "short" ? "video/*" : kind === "story" ? "image/*,video/*" : "image/*,video/*";
  const multi = kind === "post" && !remixOf;

  const choose = (list: FileList | null) => {
    if (!list?.length) return;
    let arr = [...list];
    if (kind === "short") arr = arr.filter((f) => mediaKind(f) === "video").slice(0, 1);
    else if (kind === "story") arr = arr.filter((f) => mediaKind(f)).slice(0, 1);
    else arr = arr.filter((f) => mediaKind(f)).slice(0, 10);
    if (!arr.length) return toast(kind === "short" ? "Shorts are videos — pick a video" : "Pick a photo or video", "error");
    const big = arr.find((f) => f.size > 1024 * 1024 * 1024);
    if (big) return toast(`${big.name} is over 1 GB`, "error");
    setFiles(multi ? [...files, ...arr].slice(0, 10) : arr);
  };

  const share = async () => {
    if (!files.length) return toast("Add a photo or video first", "error");
    setBusy("Starting…");
    try {
      const media: Media[] = [];
      for (const [k, f] of files.entries()) {
        media.push(await uploadMedia(f, (s) => setBusy(files.length > 1 ? `${s} (${k + 1}/${files.length})` : s)));
      }
      if (kind === "short" && media[0].dur && media[0].dur > 185) throw new Error("Shorts can be up to 3 minutes");
      setBusy("Sharing…");
      if (kind === "story") {
        const posted = await createStory(media[0], caption, hours, audience);
        if ((posted as { closeFallback?: boolean }).closeFallback) {
          toast("Close-friends stories need the latest Nexus update on the server — posted publicly this time", "info");
        } else {
          toast(audience === "close" ? `Close-friends story shared for ${hours} hours` : `Story shared for ${hours} hours`, "success");
        }
      } else {
        await createPost(kind, media, caption, { mood, remixOf, alt: alt.trim() || null, genre });
        toast(remixOf ? "Remix posted" : kind === "short" ? "Short posted" : "Posted", "success");
      }
      clearAutosave();
      useGram.setState({ create: null, remixOf: null });
      gramHome(kind === "short" ? { view: "shorts" } : { view: "home" });
    } catch (e) {
      toast((e as Error).message, "error");
    }
    setBusy(null);
  };

  return (
    <div className="fixed inset-0 z-[88] flex items-end justify-center bg-black/70 sm:items-center" onClick={close}>
      <div className="flex max-h-[94dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-chat sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center border-b border-line/60 px-4 py-3">
          <div className="flex-1 font-bold">{remixOf ? "Remix" : "Create"}</div>
          <button onClick={close} className="grid size-8 place-items-center rounded-full hover:bg-hover" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        {!remixOf && (
          <div className="flex gap-1 p-2.5 sm:p-3">
            {TABS.map(([k, l]) => (
              <button key={k} onClick={() => (setKind(k), setFiles([]))} className={cn("min-h-11 flex-1 rounded-full px-2 py-2 text-sm font-bold", kind === k ? "bg-[#f3efff] text-[#170b2a]" : "bg-hover text-[#a794c9]")}>
                {l}
              </button>
            ))}
          </div>
        )}
        <p className="-mt-1 px-4 pb-2 text-xs text-sub">{remixOf ? "Add your take on this post" : TABS.find((t) => t[0] === kind)![2]}</p>
        {restoreOffer && (
          <div className="mx-4 mb-2 flex items-center gap-2 rounded-xl bg-accent/15 px-3 py-2 text-xs">
            <span className="min-w-0 flex-1">
              <span className="font-bold">Unsent draft autosaved</span> — “<span className="line-clamp-1">{restoreOffer.caption}</span>” (caption only; re-pick your media)
            </span>
            <button
              onClick={() => {
                setKind(restoreOffer.kind);
                setCaption(restoreOffer.caption);
                setMood(restoreOffer.mood);
                setGenre(restoreOffer.genre);
                setRestoreOffer(null);
              }}
              className="shrink-0 rounded-full bg-accent px-2.5 py-1 font-bold text-white"
            >
              Restore
            </button>
            <button
              onClick={() => {
                clearAutosave();
                setRestoreOffer(null);
              }}
              className="shrink-0 rounded-full bg-hover px-2.5 py-1 font-bold"
            >
              Discard
            </button>
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto px-4">
          {/* OG composer: avatar + big borderless text first, media below */}
          <div className="flex gap-3 pt-1">
            {meId && <Avatar userId={meId} size={40} plain className="shrink-0" />}
            <textarea
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              maxLength={kind === "story" ? 200 : 2200}
              autoFocus
              placeholder={kind === "story" ? "Add text (optional)" : "What's happening?"}
              className="min-h-24 min-w-0 flex-1 resize-none bg-transparent pt-2 text-[17px] outline-none placeholder:text-[#a794c9]"
            />
          </div>
          <input ref={pick} type="file" accept={accept} multiple={multi} hidden onChange={(e) => (choose(e.target.files), (e.target.value = ""))} />
          {files.length === 0 ? (
            <button
              onClick={() => pick.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => (e.preventDefault(), choose(e.dataTransfer.files))}
              className={cn("mt-2 grid w-full place-items-center rounded-2xl border-2 border-dashed border-line text-sub hover:border-accent hover:text-txt", kind === "post" ? "h-44" : "aspect-[9/14] max-h-[40dvh]")}
            >
              <span className="flex flex-col items-center gap-2">
                <ImagePlus className="size-12" />
                <span className="font-semibold">{kind === "short" ? "Choose a video" : multi ? "Choose photos or a video" : "Choose a photo or video"}</span>
                <span className="text-xs">or drop it here · compressed on upload · up to 100 MB</span>
              </span>
            </button>
          ) : (
            <div className={cn("grid gap-2", files.length > 1 ? "grid-cols-3" : "grid-cols-1")}>
              {files.map((f, k) => (
                <div key={k} className={cn("relative overflow-hidden rounded-xl bg-black", files.length > 1 ? "aspect-square" : kind === "post" ? "max-h-[50dvh]" : "mx-auto aspect-[9/16] max-h-[50dvh]")}>
                  {mediaKind(f) === "video" ? (
                    <video src={urls[k]} muted autoPlay loop playsInline className="h-full w-full object-contain" />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={urls[k]} alt="" className="h-full w-full object-contain" />
                  )}
                  {!busy && (
                    <button onClick={() => setFiles(files.filter((_, j) => j !== k))} className="absolute top-1.5 right-1.5 grid size-7 place-items-center rounded-full bg-black/60 text-white" aria-label="Remove">
                      <X className="size-4" />
                    </button>
                  )}
                </div>
              ))}
              {multi && files.length < 10 && !busy && (
                <button onClick={() => pick.current?.click()} className="grid aspect-square place-items-center rounded-xl border-2 border-dashed border-line text-sub">
                  <ImagePlus className="size-7" />
                </button>
              )}
            </div>
          )}

          <p className="mt-1 text-right text-[11px] text-sub">
            {caption.length}/{kind === "story" ? 200 : 2200}
          </p>

          {kind !== "story" && (
            <div className="mt-1">
              <CaptionAssistant caption={caption} onInsert={(text) => setCaption((c) => (c + text).slice(0, 2200))} />
            </div>
          )}

          {kind !== "story" && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {["nexus", "newmusic", "fyp", "producer", "release", ...(mood ? [mood] : []), ...(genre ? [GRAM_GENRES.find((g) => g.id === genre)?.tag || genre] : [])].map((tag) => {
                const hash = `#${tag}`;
                const on = caption.toLowerCase().includes(hash.toLowerCase());
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => {
                      if (on) setCaption((c) => c.replace(new RegExp(`\\s*${hash}\\b`, "gi"), "").replace(/\s{2,}/g, " ").trim());
                      else setCaption((c) => `${c.trim()}${c.trim() ? " " : ""}${hash}`.slice(0, 2200));
                    }}
                    className={cn("rounded-full px-2.5 py-1 text-[11px] font-bold", on ? "bg-accent text-white" : "bg-[#25123f] text-[#a794c9] hover:bg-[#37215c]")}
                  >
                    {hash}
                  </button>
                );
              })}
            </div>
          )}

          {kind !== "story" && (
            <>
              <div className="mt-3">
                <p className="mb-1.5 text-xs font-semibold text-sub">Genre / style</p>
                <div className="flex flex-wrap gap-1.5">
                  {GRAM_GENRES.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setGenre(genre === g.id ? null : g.id)}
                      className={cn("rounded-full px-3 py-1 text-xs font-semibold", genre === g.id ? "text-black" : "bg-[#25123f] text-[#a794c9] hover:bg-[#37215c]")}
                      style={genre === g.id ? { background: g.hue } : undefined}
                      title={`#${g.tag}`}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
                {genre && <p className="mt-1 text-[11px] text-sub">Adds #{GRAM_GENRES.find((x) => x.id === genre)?.tag} and boosts For you ranking</p>}
              </div>
              <div className="mt-3">
                <p className="mb-1.5 text-xs font-semibold text-sub">Mood</p>
                <div className="flex flex-wrap gap-1.5">
                  {GRAM_MOODS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMood(mood === m.id ? null : m.id)}
                      className={cn("rounded-full px-3 py-1 text-xs font-semibold", mood === m.id ? "text-black" : "bg-[#25123f] text-[#a794c9] hover:bg-[#37215c]")}
                      style={mood === m.id ? { background: m.hue } : undefined}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
              <label className="mt-3 block">
                <span className="mb-1 block text-xs font-semibold text-sub">Alt text (SEO &amp; accessibility)</span>
                <input value={alt} onChange={(e) => setAlt(e.target.value)} maxLength={200} placeholder="Describe the image or video" className="w-full rounded-xl border border-line bg-transparent px-3 py-2 text-sm outline-none focus:border-accent" />
              </label>
            </>
          )}

          {kind === "story" && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <span className="text-sub">Visible for</span>
              {([24, 48] as const).map((h) => {
                const locked = h === 48 && !can.longStories();
                return (
                  <button
                    key={h}
                    disabled={locked}
                    title={locked ? "48-hour stories are for VIP, premium and staff" : undefined}
                    onClick={() => setHours(h)}
                    className={cn("rounded-full px-4 py-1.5 font-bold disabled:opacity-40", hours === h ? "bg-accent text-white" : "bg-hover")}
                  >
                    {h} hours
                  </button>
                );
              })}
              {can.longStories() ? (
                <span className="text-[11px] font-semibold text-[#eb459e]">48h unlocked</span>
              ) : (
                <span className="text-[11px] text-sub">48h: VIP, premium & staff</span>
              )}
              <span className="ml-2 text-sub">Audience</span>
              {(["public", "close"] as const).map((a) => (
                <button
                  key={a}
                  onClick={() => setAudience(a)}
                  className={cn("rounded-full px-4 py-1.5 font-bold", audience === a ? (a === "close" ? "bg-emerald-500 text-white" : "bg-accent text-white") : "bg-hover")}
                >
                  {a === "public" ? "Everyone" : "Close friends"}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 border-t border-[#37215c] p-3 pb-safe-3">
          {kind !== "story" && caption.trim().length > 0 && (
            <button
              type="button"
              disabled={!!busy}
              onClick={() => {
                const next = [{ id: `draft-${Date.now()}`, kind: kind as "post" | "short", caption, mood: mood ?? null, genre: genre ?? null, updatedAt: Date.now() }, ...loadDrafts()];
                saveDrafts(next);
                toast("Draft saved on this device — find it in Gram → Stats → Gram Plus", "success");
              }}
              className="rounded-full border border-[#463070] px-4 py-2 text-sm font-bold transition hover:bg-[#1e0f33] disabled:opacity-50"
            >
              Save draft
            </button>
          )}
          <button disabled={!!busy || !files.length} onClick={() => void share()} className="ml-auto rounded-full bg-[#1d9bf0] px-6 py-2 text-[15px] font-bold text-white transition hover:bg-[#1a8cd8] disabled:opacity-50">
            {busy ?? (kind === "story" ? `Share story · ${hours}h` : kind === "short" ? "Post Short" : remixOf ? "Post remix" : "Post")}
          </button>
        </div>
      </div>
    </div>
  );
}
