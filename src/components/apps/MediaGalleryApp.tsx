"use client";

import { useEffect, useState } from "react";
import { FileText, Images, Link2 } from "lucide-react";
import AppFrame from "./AppFrame";
import { fetchMediaGallery, type GalleryMessage, type MediaKind } from "@/lib/mediaGallery";
import { useSignedUrl } from "@/lib/storage";
import { openConversation } from "@/lib/data";
import { useApp } from "@/store/app";
import { useChat } from "@/store/chat";
import { formatTime } from "@/lib/utils";
import { cn } from "@/lib/utils";

const TABS: { id: MediaKind; label: string }[] = [
  { id: "photos", label: "Photos" },
  { id: "videos", label: "Videos" },
  { id: "files", label: "Files" },
  { id: "links", label: "Links" },
];

export default function MediaGalleryApp({ onBack, mobile }: { onBack: () => void; mobile?: boolean }) {
  const profiles = useApp((s) => s.profiles);
  const [kind, setKind] = useState<MediaKind>("photos");
  const [items, setItems] = useState<GalleryMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let dead = false;
    setBusy(true);
    setError(null);
    fetchMediaGallery(kind)
      .then((rows) => {
        if (!dead) {
          setItems(rows);
          setBusy(false);
        }
      })
      .catch(() => {
        if (!dead) {
          setError("Couldn't load the gallery.");
          setBusy(false);
        }
      });
    return () => {
      dead = true;
    };
  }, [kind]);

  function openHit(m: GalleryMessage) {
    const s = useApp.getState();
    const inChats = s.chatList.some((c) => c.id === m.conversation_id);
    let spaceId: string | null = null;
    if (!inChats) {
      for (const [sid, list] of Object.entries(s.channels)) {
        if (list.some((c) => c.id === m.conversation_id)) spaceId = sid;
      }
    }
    useApp.setState({ hub: null, mobileTab: spaceId ? "spaces" : "chats" });
    openConversation(m.conversation_id, spaceId);
    window.setTimeout(() => useChat.setState({ jumpTo: m.id }), 350);
  }

  return (
    <AppFrame title="Media Gallery" Icon={Images} iconClass="text-[#38bdf8]" mobile={mobile} onBack={onBack} wide>
      <div className="flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setKind(t.id)}
            className={cn("rounded-full px-3 py-1.5 text-xs font-semibold", kind === t.id ? "bg-accent text-white" : "bg-hover text-sub hover:text-txt")}
          >
            {t.label}
          </button>
        ))}
      </div>
      {busy && <p className="py-8 text-center text-sm text-sub">Loading…</p>}
      {error && <p className="rounded-xl bg-dnd/15 px-3 py-2 text-sm text-[#ff8a8c]">{error}</p>}
      {!busy && !error && items.length === 0 && <p className="py-8 text-center text-sm text-sub">Nothing here yet</p>}
      {!busy && (kind === "photos" || kind === "videos") && (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {items.map((m) => (
            <GalleryThumb key={m.id} m={m} video={kind === "videos"} onOpen={() => openHit(m)} />
          ))}
        </div>
      )}
      {!busy && (kind === "files" || kind === "links") && (
        <div className="space-y-1">
          {items.map((m) => (
            <button key={m.id} onClick={() => openHit(m)} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-hover">
              {kind === "files" ? <FileText className="size-5 shrink-0 text-sub" /> : <Link2 className="size-5 shrink-0 text-sub" />}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{kind === "files" ? m.attachment_name || "File" : m.content}</span>
                <span className="block truncate text-xs text-sub">
                  {profiles[m.author_id]?.display_name ?? "Someone"} · {formatTime(m.created_at)}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
    </AppFrame>
  );
}

function GalleryThumb({ m, video, onOpen }: { m: GalleryMessage; video: boolean; onOpen: () => void }) {
  const { url } = useSignedUrl(m.attachment_url);
  return (
    <button onClick={onOpen} className="relative aspect-square overflow-hidden rounded-xl bg-side" title={m.attachment_name ?? ""}>
      {url ? (
        video ? (
          <video src={url} className="size-full object-cover" preload="metadata" muted playsInline />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={m.attachment_name ?? "Photo"} className="size-full object-cover" loading="lazy" />
        )
      ) : (
        <span className="grid size-full place-items-center text-xs text-sub">…</span>
      )}
      {video && <span className="absolute right-1.5 bottom-1.5 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-bold text-white">VIDEO</span>}
    </button>
  );
}
