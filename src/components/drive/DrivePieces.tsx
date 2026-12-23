"use client";

/**
 * Shared Drive UI pieces (1.57.0) — one design language for both Drive
 * surfaces (Studio Vault + the Drive app), Proton Drive style: calm rows,
 * FULL file names, thumbnails (cover art first), and every row action in a
 * single ⋯ overflow menu. Details live in a side sheet, not in the row.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ImagePlus, Loader2, RefreshCw, Sparkles, Trash2, X } from "lucide-react";
import { toast } from "@/store/app";
import { cn } from "@/lib/utils";
import { fmtBytes, uploadVault, vaultUrl, type VaultFile } from "@/lib/protect";
import { mimeMismatchNote } from "@/lib/driveRound2";
import { uploadHashFor } from "@/lib/driveHashes";
import { coverUrl, removeFileCover, setFileCover } from "@/lib/driveCoverActions";
import { embedMp3Cover, isMp3File } from "@/lib/mp3Cover";

// ---------------------------------------------------------------- thumbnails
const thumbCache = new Map<string, string>();

/** Lazy signed-URL thumbnail: cover art → the file's own image → video first frame → fallback. */
export function DriveThumb({
  f,
  cover,
  className,
  imgClassName,
  fallback,
}: {
  f: VaultFile;
  cover?: VaultFile | null;
  className?: string;
  imgClassName?: string;
  fallback: ReactNode;
}) {
  const source = cover ?? f;
  const kind = cover ? "image" : f.mime?.startsWith("image/") ? "image" : f.mime?.startsWith("video/") ? "video" : "other";
  const cacheKey = source.id;
  const [url, setUrl] = useState<string | null>(() => thumbCache.get(cacheKey) ?? null);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (url || kind === "other") return;
    const el = ref.current;
    if (!el) return;
    let dead = false;
    const io = new IntersectionObserver(
      (es) => {
        if (!es.some((e) => e.isIntersecting)) return;
        io.disconnect();
        void (async () => {
          const u = await vaultUrl(source);
          if (!dead && u) {
            thumbCache.set(cacheKey, u);
            setUrl(u);
          }
        })();
      },
      { rootMargin: "240px" },
    );
    io.observe(el);
    return () => {
      dead = true;
      io.disconnect();
    };
  }, [cacheKey, kind, source, url]);
  return (
    <span ref={ref} className={cn("grid shrink-0 place-items-center overflow-hidden bg-hover", className ?? "size-11 rounded-xl")}>
      {url && kind === "image" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className={cn("size-full object-cover", imgClassName)} loading="lazy" />
      ) : url && kind === "video" ? (
        <video src={`${url}#t=0.1`} muted preload="metadata" playsInline className="size-full object-cover" aria-hidden />
      ) : (
        fallback
      )}
    </span>
  );
}

// ---------------------------------------------------------------- overflow menu
export type DriveMenuItem = { icon: ReactNode; label: string; danger?: boolean; onClick: () => void };

/**
 * The one ⋯ menu (rewritten 1.58.0). The old version rendered `absolute`
 * inside the row: ancestors clipped it, its panel could land off-screen,
 * and on mobile it painted as a see-through strip over the list while its
 * full-screen backdrop button swallowed every scroll gesture — the page
 * looked stuck. Now it portals to <body>:
 *  - phones get a solid bottom sheet (own internal scroll, safe-area
 *    padding, dim backdrop, body scroll locked only while open and always
 *    restored);
 *  - larger screens get a solid popover anchored to the button, clamped to
 *    the viewport, flipping above the button when space below runs out.
 * The panel carries an explicit solid background so no theme or wallpaper
 * can ever show through it.
 */
export function DriveMenu({ anchor, items, onClose }: { anchor: HTMLElement | null; items: DriveMenuItem[]; onClose: () => void }) {
  const [place, setPlace] = useState<{ sheet: boolean; left: number; top: number; maxH: number; theme?: string; calm?: string } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!anchor) return;
    const r = anchor.getBoundingClientRect();
    const scope = anchor.closest<HTMLElement>("[data-drive-theme],[data-drive-calm]");
    const theme = scope?.dataset.driveTheme;
    const calm = scope?.dataset.driveCalm;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (vw < 640) {
      setPlace({ sheet: true, left: 0, top: 0, maxH: Math.round(vh * 0.78), theme, calm });
      return;
    }
    const W = 224;
    const estH = Math.min(items.length * 44 + 10, Math.round(vh * 0.7));
    const left = Math.max(8, Math.min(r.right - W, vw - W - 8));
    let top = r.bottom + 4;
    if (top + estH > vh - 8) top = Math.max(8, r.top - 4 - estH);
    setPlace({ sheet: false, left, top, maxH: Math.round(vh * 0.7), theme, calm });
  }, [anchor, items.length]);

  // sheet mode: lock body scroll while open, restore it exactly on close
  useEffect(() => {
    if (!place?.sheet) return;
    const body = document.body;
    const prevOverflow = body.style.overflow;
    const prevTouch = body.style.touchAction;
    body.style.overflow = "hidden";
    body.style.touchAction = "none";
    return () => {
      body.style.overflow = prevOverflow;
      body.style.touchAction = prevTouch;
    };
  }, [place?.sheet]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // desktop popover: close if the page scrolls or resizes (the anchor moved)
  useEffect(() => {
    if (!place || place.sheet) return;
    const onScroll = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) return;
      onClose();
    };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onClose);
    };
  }, [place, onClose]);

  if (!place) return null;
  const panel = (
    <div data-drive-theme={place.theme} data-drive-calm={place.calm} className="fixed inset-0 z-[95]">
      <button aria-hidden tabIndex={-1} className={cn("absolute inset-0 cursor-default", place.sheet ? "bg-black/60" : "bg-transparent")} onClick={onClose} />
      <div
        ref={menuRef}
        role="menu"
        aria-label="File actions"
        className={cn(
          "absolute overflow-y-auto overscroll-contain py-1.5 text-sm shadow-2xl ring-1 ring-line",
          place.sheet ? "inset-x-0 bottom-0 animate-sheet rounded-t-3xl pb-safe-2" : "animate-pop rounded-2xl",
        )}
        style={{
          backgroundColor: "var(--color-panel)",
          ...(place.sheet ? { maxHeight: place.maxH } : { left: place.left, top: place.top, width: 224, maxHeight: place.maxH }),
        }}
      >
        {place.sheet && <div className="mx-auto mb-1 h-1 w-10 rounded-full bg-white/25" aria-hidden />}
        {items.map((it) => (
          <button
            key={it.label}
            role="menuitem"
            onClick={() => {
              onClose();
              it.onClick();
            }}
            className={cn("flex w-full items-center gap-2.5 px-4 text-left hover:bg-hover", place.sheet ? "py-3" : "py-2.5", it.danger && "text-dnd")}
          >
            <span className="grid size-4 shrink-0 place-items-center">{it.icon}</span>
            <span className="min-w-0 flex-1 truncate">{it.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
  return createPortal(panel, document.body);
}

// ---------------------------------------------------------------- details sheet
export function DriveDetailsSheet({
  f,
  cover,
  sharedLabel,
  onClose,
  children,
}: {
  f: VaultFile;
  cover?: VaultFile | null;
  sharedLabel?: string | null;
  onClose: () => void;
  children?: ReactNode;
}) {
  const name = f.title?.trim() || f.name;
  const mismatch = mimeMismatchNote(f.name, f.mime);
  const hash = uploadHashFor(f.id);
  const rows: [string, string][] = [
    ["Name", f.name],
    ["Size", fmtBytes(f.bytes)],
    ["Type", f.mime || "Unknown"],
    ["Folder", f.folder || "Drive (root)"],
    ["Added", new Date(f.created_at).toLocaleString()],
    ...(f.updated_at ? [["Modified", new Date(f.updated_at).toLocaleString()] as [string, string]] : []),
    ...(f.artist ? [["Artist", f.artist] as [string, string]] : []),
    ["Sharing", sharedLabel ?? "Private — no links"],
  ];
  return (
    <div className="fixed inset-0 z-[80] flex justify-end bg-black/60" onClick={onClose} role="dialog" aria-label={`Details for ${name}`}>
      <div className="h-full w-full max-w-sm overflow-y-auto bg-chat p-5 shadow-2xl max-sm:mt-14 max-sm:h-auto max-sm:rounded-t-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-2">
          <h3 className="min-w-0 flex-1 text-base font-bold break-words">{name}</h3>
          <button onClick={onClose} className="grid size-8 shrink-0 place-items-center rounded-full hover:bg-hover" aria-label="Close details">
            <X className="size-5" />
          </button>
        </div>
        <div className="mt-4 flex justify-center">
          <DriveThumb
            f={f}
            cover={cover}
            className="size-40 rounded-2xl text-6xl"
            fallback={<span className="text-6xl">{f.mime?.startsWith("audio/") ? "🎵" : f.mime?.startsWith("video/") ? "🎬" : f.mime?.startsWith("image/") ? "🖼️" : f.mime?.includes("pdf") ? "📕" : "📄"}</span>}
          />
        </div>
        <dl className="mt-5 space-y-2.5 text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="flex gap-3">
              <dt className="w-20 shrink-0 text-sub">{k}</dt>
              <dd className="min-w-0 flex-1 font-medium break-words">{v}</dd>
            </div>
          ))}
          {f.note && (
            <div className="flex gap-3">
              <dt className="w-20 shrink-0 text-sub">Notes</dt>
              <dd className="min-w-0 flex-1 break-words whitespace-pre-wrap">{f.note}</dd>
            </div>
          )}
          {mismatch && (
            <div className="flex gap-3">
              <dt className="w-20 shrink-0 text-sub">Type check</dt>
              <dd className="min-w-0 flex-1 break-words text-amber-300">{mismatch}</dd>
            </div>
          )}
          {hash && (
            <div className="flex gap-3">
              <dt className="w-20 shrink-0 text-sub">SHA-256</dt>
              <dd className="min-w-0 flex-1">
                <span className="font-mono text-[11px] break-all text-sub">{hash}</span>
                <span className="mt-0.5 block text-[11px] text-faint">Recorded at upload, on this device — the file&apos;s fingerprint.</span>
              </dd>
            </div>
          )}
        </dl>
        {children}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- cover editor
export function CoverEditor({
  f,
  cover,
  images,
  onChanged,
}: {
  f: VaultFile;
  cover?: VaultFile | null;
  /** image files the user can pick from (Photos first) */
  images: VaultFile[];
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState("");
  const [picking, setPicking] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const mp3 = isMp3File(f.name, f.mime);

  const applyBlob = async (blob: Blob) => {
    setBusy("Saving cover…");
    try {
      await setFileCover(f, blob, cover);
      toast("Cover saved", "success");
      onChanged();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't save that cover", "error");
    }
    setBusy("");
    setPicking(false);
  };

  const embed = async () => {
    if (!cover) return;
    setBusy("Embedding cover into a new MP3…");
    try {
      const [mp3Url, imgUrl] = await Promise.all([vaultUrl(f), coverUrl(cover)]);
      if (!mp3Url || !imgUrl) throw new Error("Couldn't read the file or its cover.");
      const [mp3Buf, imgBuf] = await Promise.all([
        fetch(mp3Url).then((r) => r.arrayBuffer()),
        fetch(imgUrl).then((r) => r.arrayBuffer()),
      ]);
      const out = embedMp3Cover(new Uint8Array(mp3Buf), new Uint8Array(imgBuf), "image/jpeg");
      const base = f.name.replace(/\.mp3$/i, "");
      const file = new File([out.buffer as ArrayBuffer], `${base} (cover).mp3`, { type: "audio/mpeg" });
      await uploadVault(file, f.folder, undefined, { kind: f.kind ?? undefined, artist: f.artist ?? undefined, title: f.title ?? undefined });
      toast("Created a copy with the cover embedded", "success");
      onChanged();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't embed the cover", "error");
    }
    setBusy("");
  };

  return (
    <div className="mt-6 border-t border-line/60 pt-4">
      <div className="text-xs font-bold tracking-wide text-sub uppercase">Cover art</div>
      <div className="mt-3 flex items-center gap-3">
        <DriveThumb f={f} cover={cover} className="size-16 rounded-xl text-2xl" fallback={<span className="text-2xl">🎵</span>} />
        <div className="min-w-0 flex-1 text-xs text-sub">
          {cover ? "This track has a cover. It shows in Drive and in the player." : "No cover yet. Add one and it shows in Drive and in the player."}
        </div>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void applyBlob(file);
        }}
      />
      <div className="mt-3 flex flex-wrap gap-2">
        <button disabled={!!busy} onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-2 text-xs font-bold text-white disabled:opacity-50">
          <ImagePlus className="size-3.5" /> {cover ? "Change cover" : "Add cover"}
        </button>
        {images.length > 0 && (
          <button disabled={!!busy} onClick={() => setPicking((v) => !v)} className="inline-flex items-center gap-1.5 rounded-full bg-hover px-3.5 py-2 text-xs font-bold hover:bg-active disabled:opacity-50">
            <Sparkles className="size-3.5" /> From Drive photos
          </button>
        )}
        {cover && (
          <button
            disabled={!!busy}
            onClick={async () => {
              setBusy("Removing cover…");
              if (await removeFileCover(cover)) {
                toast("Cover removed", "success");
                onChanged();
              }
              setBusy("");
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-dnd/15 px-3.5 py-2 text-xs font-bold text-dnd disabled:opacity-50"
          >
            <Trash2 className="size-3.5" /> Remove
          </button>
        )}
        {cover && mp3 && (
          <button disabled={!!busy} onClick={() => void embed()} className="inline-flex items-center gap-1.5 rounded-full bg-hover px-3.5 py-2 text-xs font-bold hover:bg-active disabled:opacity-50">
            <RefreshCw className="size-3.5" /> Embed into MP3 copy
          </button>
        )}
      </div>
      {busy && (
        <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-sub">
          <Loader2 className="size-3.5 animate-spin" /> {busy}
        </p>
      )}
      {picking && (
        <div className="mt-3">
          <div className="mb-1.5 text-xs text-sub">Tap a photo to use it as the cover:</div>
          <div className="grid grid-cols-4 gap-1.5">
            {images.slice(0, 24).map((img) => (
              <button
                key={img.id}
                disabled={!!busy}
                onClick={async () => {
                  setBusy("Saving cover…");
                  try {
                    const u = await vaultUrl(img);
                    if (!u) throw new Error("Couldn't open that photo.");
                    const blob = await fetch(u).then((r) => r.blob());
                    await applyBlob(blob);
                  } catch (e) {
                    toast(e instanceof Error ? e.message : "Couldn't use that photo", "error");
                    setBusy("");
                  }
                }}
                className="overflow-hidden rounded-lg disabled:opacity-50"
                aria-label={`Use ${img.title || img.name} as cover`}
              >
                <DriveThumb f={img} className="aspect-square w-full rounded-lg" fallback={<span>🖼️</span>} />
              </button>
            ))}
          </div>
        </div>
      )}
      {mp3 && cover && <p className="mt-2 text-[11px] text-faint">“Embed into MP3 copy” writes the cover into the file itself (ID3) as a new file — the original stays untouched.</p>}
    </div>
  );
}
