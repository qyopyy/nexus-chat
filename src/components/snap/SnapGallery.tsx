"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, Copy, Download, LayoutGrid, MessageSquarePlus, Play, Radar, Send, Trash2, UserPlus } from "lucide-react";
import { toast, useApp, conversationTitle } from "@/store/app";
import { listVault, removeVault, uploadVault, vaultUrl, type VaultFile } from "@/lib/protect";
import { SNAP_FOLDER, formatDuration, isVideoMime } from "@/lib/snap";
import { captureDetails, collageLayout, memoryLabel, onThisDay } from "@/lib/snapPro";
import { snapLink, sendSnapToChat } from "@/lib/snapShare";
import { cn } from "@/lib/utils";
import SnapShareSheet from "./SnapShareSheet";
import DrivePhotoPresets from "../apps/DrivePhotoPresets";
import SnapDrop from "./SnapDrop";
import { Act, Sheet, copyText } from "./SnapUi";

type Filter = "all" | "photos" | "videos";
const isVid = (f: VaultFile) => isVideoMime(f.mime) || f.kind === "video" || /\.(mp4|webm|mov|m4v)$/i.test(f.name);

/** Everything you captured with Snap (vault folder "Snap"): photos and videos, full view, effects copy, share, delete. */
export default function SnapGallery({ onClose, expiry, chatId, onAttachFile }: { onClose: () => void; expiry: number | null; chatId?: string | null; onAttachFile?: (f: File) => void }) {
  const [files, setFiles] = useState<VaultFile[] | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<VaultFile | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [picking, setPicking] = useState(false); // collage selection mode
  const [picked, setPicked] = useState<VaultFile[]>([]);
  const [collaging, setCollaging] = useState(false);

  const memories = useMemo(() => (files ? onThisDay(files.filter((f) => !isVid(f)), new Date()) : []), [files]);

  const togglePick = (f: VaultFile) => {
    if (isVid(f)) return toast("Collages use photos — videos can't join yet");
    setPicked((p) => (p.some((x) => x.id === f.id) ? p.filter((x) => x.id !== f.id) : p.length >= 4 ? p : [...p, f]));
  };

  /** stitch the picked photos into one square collage and save it back to the Snap folder */
  const makeCollage = async () => {
    if (picked.length < 2 || collaging) return;
    setCollaging(true);
    try {
      const size = 1200;
      const { cells, gap } = collageLayout(picked.length, size);
      const cv = document.createElement("canvas");
      cv.width = size;
      cv.height = size;
      const g = cv.getContext("2d");
      if (!g) throw new Error("no canvas");
      g.fillStyle = "#0a0a10";
      g.fillRect(0, 0, size, size);
      for (let i = 0; i < picked.length; i++) {
        const u = await vaultUrl(picked[i]);
        if (!u) throw new Error("One photo couldn't load");
        const img = await new Promise<HTMLImageElement>((res, rej) => {
          const im = new Image();
          im.crossOrigin = "anonymous";
          im.onload = () => res(im);
          im.onerror = rej;
          im.src = u;
        });
        const cell = cells[i];
        // cover-fit the photo into its cell
        const scale = Math.max(cell.w / img.naturalWidth, cell.h / img.naturalHeight);
        const dw = img.naturalWidth * scale;
        const dh = img.naturalHeight * scale;
        g.save();
        g.beginPath();
        g.rect(cell.x, cell.y, cell.w, cell.h);
        g.clip();
        g.drawImage(img, cell.x + (cell.w - dw) / 2, cell.y + (cell.h - dh) / 2, dw, dh);
        g.restore();
        void gap;
      }
      const blob = await new Promise<Blob | null>((res) => cv.toBlob(res, "image/jpeg", 0.92));
      if (!blob) throw new Error("Couldn't build the collage");
      const name = `snap-collage-${new Date().toISOString().slice(0, 10)}.jpg`;
      const saved = await uploadVault(new File([blob], name, { type: "image/jpeg" }), SNAP_FOLDER, undefined, { kind: "artwork", note: "Nexus Snap collage" });
      setFiles((x) => [saved, ...(x ?? [])]);
      setPicked([]);
      setPicking(false);
      setOpen(saved);
      toast("Collage saved to your Drive", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't make the collage", "error");
    } finally {
      setCollaging(false);
    }
  };

  useEffect(() => {
    let live = true;
    void listVault()
      .then((all) => live && setFiles(all.filter((f) => f.folder === SNAP_FOLDER).slice(0, 300)))
      .catch((e) => {
        if (!live) return;
        setLoadErr(e instanceof Error ? e.message : "Couldn't load your snaps.");
        setFiles([]);
      });
    return () => {
      live = false;
    };
  }, []);

  const shown = useMemo(() => (files ?? []).filter((f) => (filter === "all" ? true : filter === "videos" ? isVid(f) : !isVid(f))), [files, filter]);
  const remove = useCallback(async (f: VaultFile) => {
    try {
      await removeVault(f);
      setFiles((x) => (x ?? []).filter((y) => y.id !== f.id));
      toast("Deleted from your vault");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't delete", "error");
    }
  }, []);

  return (
    <div className="absolute inset-0 z-50 flex flex-col bg-black">
      <header className="flex items-center gap-2 px-3 pb-2 pt-safe-3">
        <button type="button" onClick={onClose} aria-label="Back to camera" className="grid size-10 place-items-center rounded-full bg-white/10 hover:bg-white/20">
          <ChevronLeft className="size-5" />
        </button>
        <b className="flex-1 text-center text-sm tracking-wide">GALLERY</b>
        <button
          type="button"
          onClick={() => {
            setPicking((v) => !v);
            setPicked([]);
          }}
          aria-pressed={picking}
          className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold", picking ? "bg-white text-black" : "bg-white/10 hover:bg-white/20")}
        >
          <LayoutGrid className="size-4" /> Collage
        </button>
      </header>
      <div className="flex justify-center gap-1.5 pb-2 text-xs">
        {(["all", "photos", "videos"] as Filter[]).map((k) => (
          <button key={k} type="button" onClick={() => setFilter(k)} className={cn("rounded-full px-3.5 py-1.5 font-semibold capitalize", filter === k ? "bg-white text-black" : "bg-white/10 text-white/80")}>
            {k}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-6">
        {files === null && <p className="p-6 text-center text-sm text-white/60">Loading…</p>}
        {loadErr && <p className="p-6 text-center text-sm text-rose-300">{loadErr}</p>}
        {files && !loadErr && shown.length === 0 && <p className="p-6 text-center text-sm text-white/60">{files.length === 0 ? "Nothing yet. Take your first snap." : "Nothing in this filter."}</p>}
        {filter === "all" && !picking && memories.length > 0 && (
          <div className="mb-3 px-1">
            <div className="flex items-baseline gap-2 px-1 pb-1.5">
              <b className="text-xs tracking-wide">✨ ON THIS DAY</b>
              <span className="text-[10px] text-white/45">from your Snap vault</span>
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {memories.map((f) => (
                <span key={f.id} className="relative w-24 shrink-0">
                  <Tile f={f} onOpen={() => setOpen(f)} />
                  <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-1.5 pb-1 pt-4 text-[9px] font-bold">{memoryLabel(f.created_at, new Date())}</span>
                </span>
              ))}
            </div>
          </div>
        )}
        {picking && <p className="px-2 pb-2 text-center text-xs text-white/60">Tap 2–4 photos to stitch into one collage. {picked.length} picked.</p>}
        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 md:grid-cols-5">
          {shown.map((f) => (
            <span key={f.id} className="relative">
              <Tile f={f} onOpen={() => (picking ? togglePick(f) : setOpen(f))} />
              {picking && picked.some((x) => x.id === f.id) && (
                <span className="pointer-events-none absolute right-1 top-1 grid size-5 place-items-center rounded-full bg-white text-[11px] font-black text-black">{picked.findIndex((x) => x.id === f.id) + 1}</span>
              )}
            </span>
          ))}
        </div>
      </div>
      {picking && (
        <div className="flex gap-2 px-4 pb-safe-2 pt-2">
          <button type="button" onClick={() => void makeCollage()} disabled={picked.length < 2 || collaging} className="flex-1 rounded-full bg-white py-2.5 text-sm font-bold text-black disabled:opacity-40">
            {collaging ? "Building…" : `Make collage (${picked.length})`}
          </button>
          <button
            type="button"
            onClick={() => {
              setPicking(false);
              setPicked([]);
            }}
            className="rounded-full bg-white/10 px-4 py-2.5 text-sm font-bold"
          >
            Cancel
          </button>
        </div>
      )}
      {open && (
        <Viewer
          f={open}
          expiry={expiry}
          chatId={chatId}
          onAttachFile={onAttachFile}
          onClose={() => setOpen(null)}
          onDelete={async () => {
            await remove(open);
            setOpen(null);
          }}
          onSavedCopy={(v) => setFiles((x) => [v, ...(x ?? [])])}
        />
      )}
    </div>
  );
}

function Tile({ f, onOpen }: { f: VaultFile; onOpen: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const video = isVid(f);

  useEffect(() => {
    const el = ref.current;
    let live = true;
    const load = () => void vaultUrl(f).then((u) => live && u && setUrl(u));
    if (!el || typeof IntersectionObserver === "undefined") {
      load();
      return () => {
        live = false;
      };
    }
    const io = new IntersectionObserver(
      (e) => {
        if (e.some((x) => x.isIntersecting)) {
          io.disconnect();
          load();
        }
      },
      { rootMargin: "200px" },
    );
    io.observe(el);
    return () => {
      live = false;
      io.disconnect();
    };
  }, [f]);

  return (
    <button ref={ref} type="button" onClick={onOpen} aria-label={f.name} className="relative aspect-square overflow-hidden rounded-xl bg-white/5">
      {url &&
        (video ? (
          <video src={`${url}#t=0.1`} muted playsInline preload="metadata" className="h-full w-full object-cover" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="" loading="lazy" className="h-full w-full object-cover" />
        ))}
      {video && (
        <span className="absolute bottom-1 left-1 inline-flex items-center gap-1 rounded-full bg-black/60 px-1.5 py-0.5 text-[10px] font-bold">
          <Play className="size-3 fill-white" />
          {f.duration_ms ? formatDuration(f.duration_ms) : "Video"}
        </span>
      )}
    </button>
  );
}

function Viewer({
  f,
  expiry,
  chatId,
  onAttachFile,
  onClose,
  onDelete,
  onSavedCopy,
}: {
  f: VaultFile;
  expiry: number | null;
  chatId?: string | null;
  onAttachFile?: (f: File) => void;
  onClose: () => void;
  onDelete: () => Promise<void>;
  onSavedCopy: (v: VaultFile) => void;
}) {
  const video = isVid(f);
  const [url, setUrl] = useState<string | null>(null);
  const [share, setShare] = useState(false);
  const [drop, setDrop] = useState(false);
  const [picker, setPicker] = useState(false);
  const chats = useApp((s) => s.chatList);

  useEffect(() => {
    let live = true;
    void vaultUrl(f).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [f]);

  const copy = async () => {
    try {
      const l = await snapLink(f, expiry);
      toast((await copyText(l)) ? "Link copied" : l, "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't make a link", "error");
    }
  };
  const download = async () => {
    const u = await vaultUrl(f, true);
    if (u) window.open(u, "_blank");
  };
  const sendLink = async (convId: string) => {
    try {
      await sendSnapToChat(convId, f, expiry);
      toast("Sent", "success");
      setPicker(false);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't send", "error");
    }
  };
  const fetchFile = async () => {
    if (!url) throw new Error("Still loading");
    const blob = await (await fetch(url)).blob();
    return new File([blob], f.name, { type: f.mime || blob.type });
  };

  return (
    <div className="absolute inset-0 z-[60] flex flex-col bg-black">
      <header className="flex items-center gap-2 px-3 pb-2 pt-safe-3">
        <button type="button" onClick={onClose} aria-label="Back" className="grid size-10 place-items-center rounded-full bg-white/10 hover:bg-white/20">
          <ChevronLeft className="size-5" />
        </button>
        <div className="min-w-0 flex-1 text-center">
          <div className="truncate text-xs font-semibold">{new Date(f.created_at).toLocaleString()}</div>
          <div className="text-[10px] text-white/45">{(f.bytes / 1048576).toFixed(1)} MB</div>
        </div>
        <span className="size-10" />
      </header>
      <div className="relative flex min-h-0 flex-1 flex-col bg-[#0a0a10]">
        {!url && <div className="absolute inset-0 grid place-items-center text-sm text-white/50">Loading…</div>}
        {url &&
          (video ? (
            <video src={url} controls playsInline autoPlay className="h-full w-full object-contain" />
          ) : (
            <DrivePhotoPresets key={f.id} file={f} src={url} onSaved={onSavedCopy} />
          ))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-0.5 px-4 pt-2 text-[11px] text-white/50">
        {captureDetails({ name: f.name, bytes: f.bytes, mime: f.mime, when: f.created_at, durationMs: f.duration_ms }).map((r) => (
          <span key={r.label}>
            {r.label}: <b className="text-white/80">{r.value}</b>
          </span>
        ))}
        {f.note && (
          <span>
            Note: <b className="text-white/80">{f.note}</b>
          </span>
        )}
      </div>
      <div className="grid grid-cols-4 gap-2 px-4 pb-safe-2 pt-3 sm:grid-cols-7">
        <Act icon={<UserPlus className="size-5" />} label="To a user" onClick={() => setShare(true)} />
        <Act icon={<Radar className="size-5" />} label="Nexus Drop" onClick={() => setDrop(true)} />
        <Act icon={<Copy className="size-5" />} label="Copy link" onClick={() => void copy()} />
        {chatId ? (
          <Act icon={<Send className="size-5" />} label="Send here" onClick={() => void sendLink(chatId)} />
        ) : (
          <Act icon={<Send className="size-5" />} label="To a chat" onClick={() => setPicker(true)} />
        )}
        <Act icon={<Download className="size-5" />} label="Download" onClick={() => void download()} />
        {onAttachFile ? (
          <Act
            icon={<MessageSquarePlus className="size-5" />}
            label="Add to msg"
            onClick={() =>
              void fetchFile()
                .then((file) => {
                  onAttachFile(file);
                  onClose();
                })
                .catch(() => toast("Couldn't add it", "error"))
            }
          />
        ) : (
          <span />
        )}
        <Act icon={<Trash2 className="size-5" />} label="Delete" onClick={() => void onDelete()} />
      </div>
      {share && <SnapShareSheet file={f} expiry={expiry} onClose={() => setShare(false)} z="z-[70]" />}
      {drop && <SnapDrop file={f} expiry={expiry} getFile={fetchFile} onClose={() => setDrop(false)} z="z-[70]" />}
      {picker && (
        <Sheet title="Send link to…" onClose={() => setPicker(false)} z="z-[70]">
          {chats.length === 0 && <p className="p-4 text-sm text-white/60">No chats yet.</p>}
          {chats.map((c) => (
            <div key={c.id} className="flex items-center gap-2 border-b border-white/10 px-4 py-3">
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{conversationTitle(useApp.getState(), c.id) || "Chat"}</span>
              <button type="button" onClick={() => void sendLink(c.id)} className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-black">
                Send
              </button>
            </div>
          ))}
        </Sheet>
      )}
    </div>
  );
}
