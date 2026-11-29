"use client";

import { Copy, Share2 } from "lucide-react";
import { toast } from "@/store/app";
import { liveLink } from "@/lib/liveCore";

/** The public watch link with Copy and Share buttons. */
export default function LiveShare({ streamId, title }: { streamId: string; title: string }) {
  const url = liveLink(typeof window !== "undefined" ? window.location.origin : undefined, streamId);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast("Link copied", "success");
    } catch {
      toast(url);
    }
  };
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title, text: `Watch me live: ${title}`, url });
      else await copy();
    } catch {
      /* cancelled */
    }
  };
  return (
    <div className="flex items-center gap-2 rounded-2xl bg-white/12 p-2 pl-3">
      <span className="min-w-0 flex-1 truncate text-sm text-white/90" title={url}>
        {url.replace(/^https?:\/\//, "")}
      </span>
      <button type="button" onClick={() => void copy()} aria-label="Copy link" className="grid size-10 place-items-center rounded-full bg-white/20 text-white active:scale-95">
        <Copy className="size-4.5" />
      </button>
      <button type="button" onClick={() => void share()} className="flex h-10 items-center gap-1.5 rounded-full bg-white px-4 text-sm font-bold text-black active:scale-95">
        <Share2 className="size-4" /> Share
      </button>
    </div>
  );
}
