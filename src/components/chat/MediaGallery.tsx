"use client";

/**
 * Chat media gallery (v1.66.0) — Photos / Files / Links tabs for the open
 * conversation, built from the messages the client can already read.
 * Tapping an item jumps to the message in the thread.
 */

import { useEffect, useState } from "react";
import { FileText, Link2 } from "lucide-react";
import Modal from "@/components/ui/Modal";
import { listConversationMedia, type MediaRow } from "@/lib/chatDelight";
import { useSignedUrl } from "@/lib/storage";
import { useApp } from "@/store/app";
import { useChat } from "@/store/chat";
import { cn, formatTime } from "@/lib/utils";

type Tab = "photos" | "files" | "links";

function PhotoThumb({ row, onJump }: { row: MediaRow; onJump: (id: string) => void }) {
  const { url } = useSignedUrl(row.attachment_url);
  const [loaded, setLoaded] = useState(false);
  return (
    <button type="button" onClick={() => onJump(row.id)} className="relative aspect-square overflow-hidden rounded-xl bg-black/20" title={row.attachment_name ?? "Photo"}>
      {url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={row.attachment_name ?? "Photo"}
          loading="lazy"
          onLoad={() => setLoaded(true)}
          className={cn("size-full object-cover transition duration-500", loaded ? "blur-0 scale-100" : "blur-md scale-105")}
        />
      )}
    </button>
  );
}

export default function MediaGallery({ conversationId, open, onClose }: { conversationId: string; open: boolean; onClose: () => void }) {
  const profiles = useApp((s) => s.profiles);
  const [tab, setTab] = useState<Tab>("photos");
  const [data, setData] = useState<{ photos: MediaRow[]; files: MediaRow[]; links: MediaRow[] } | null>(null);

  useEffect(() => {
    if (!open) {
      setData(null);
      setTab("photos");
      return;
    }
    let dead = false;
    void listConversationMedia(conversationId).then((d) => {
      if (!dead) setData(d);
    });
    return () => {
      dead = true;
    };
  }, [open, conversationId]);

  const jump = (id: string) => {
    useChat.setState({ jumpTo: id });
    onClose();
  };

  const rows = data ? data[tab] : [];
  return (
    <Modal open={open} onClose={onClose} title="Media, files & links" subtitle="Everything shared in this conversation" className="max-w-lg">
      <div className="mb-3 flex gap-1.5">
        {(["photos", "files", "links"] as Tab[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={cn("rounded-full px-3 py-1.5 text-xs font-bold capitalize", tab === t ? "bg-accent text-white" : "bg-rail text-sub hover:text-txt")}
          >
            {t} {data ? `· ${data[t].length}` : ""}
          </button>
        ))}
      </div>
      <div className="max-h-[55dvh] overflow-y-auto">
        {!data && <p className="py-6 text-center text-sm text-sub">Loading…</p>}
        {data && rows.length === 0 && <p className="py-6 text-center text-sm text-sub">Nothing here yet — {tab === "photos" ? "photos" : tab === "files" ? "files" : "links"} shared in this chat will appear here.</p>}
        {data && tab === "photos" && (
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
            {rows.map((r) => (
              <PhotoThumb key={r.id} row={r} onJump={jump} />
            ))}
          </div>
        )}
        {data && tab !== "photos" && (
          <div className="space-y-1">
            {rows.map((r) => (
              <button key={`${r.id}-${r.link ?? ""}`} type="button" onClick={() => jump(r.id)} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left hover:bg-hover">
                {tab === "files" ? <FileText className="size-4 shrink-0 text-sub" /> : <Link2 className="size-4 shrink-0 text-sub" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{tab === "files" ? r.attachment_name ?? "File" : r.link}</span>
                  <span className="block text-xs text-sub">
                    {profiles[r.author_id]?.display_name ?? "Someone"} · {formatTime(r.created_at)}
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
      <p className="mt-3 px-1 text-[11px] text-sub">Shows the most recent 400 messages in this conversation.</p>
    </Modal>
  );
}
