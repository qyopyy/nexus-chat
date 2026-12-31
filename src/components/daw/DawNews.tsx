"use client";

// 999 Studio (1.111.0) — the "New" card on the projects screen and the list behind it (lib/dawNews.ts).

import { useState } from "react";
import { AudioLines, ChevronRight, Clapperboard, CloudUpload, Gauge, Headphones, Layers, LockKeyhole, Mic, MicVocal, ScrollText, ShieldPlus, Sparkles, X } from "lucide-react";
import { NEWS, NEWS_LINE, type NewsItem, newsSeen, newsWaiting } from "@/lib/dawNews";
import { Sheet } from "./DawDialogs";

const ICONS: Record<NewsItem["icon"], typeof Layers> = { hear: Headphones, tune: AudioLines, level: Mic, words: ScrollText, takes: Layers, clean: MicVocal, beat: AudioLines, video: Clapperboard, loud: Gauge, lock: LockKeyhole, drive: CloudUpload, shield: ShieldPlus };
const shelf = () => (typeof localStorage === "undefined" ? null : localStorage);

export function NewsCard({ hasSongs, guest }: { hasSongs: boolean; guest: boolean }) {
  const [gone, setGone] = useState(false);
  const [open, setOpen] = useState(false);
  if (gone || (!open && !newsWaiting(hasSongs, shelf()))) return null;
  const done = () => {
    newsSeen(shelf());
    setGone(true);
  };
  return (
    <>
      <div className="dw-news" data-news>
        <button type="button" className="dw-news-main" onClick={() => setOpen(true)}>
          <Sparkles size={18} />
          <span>
            <b>New in 999 Studio</b>
            <small>{NEWS_LINE}</small>
          </span>
          <ChevronRight size={17} />
        </button>
        <button type="button" className="dw-ibtn dw-ibtn-sm" onClick={done} aria-label="Hide this">
          <X size={16} />
        </button>
      </div>
      {open ? (
        <Sheet title="New in 999 Studio" onClose={done}>
          <ul className="dw-news-list">
            {NEWS.filter((n) => !guest || (n.icon !== "drive" && n.icon !== "shield")).map((n) => {
              const Icon = ICONS[n.icon];
              return (
                <li key={n.title}>
                  <Icon size={20} />
                  <span>
                    <b>{n.title}</b>
                    <span>{n.text}</span>
                    <small>{n.where}</small>
                  </span>
                </li>
              );
            })}
          </ul>
        </Sheet>
      ) : null}
    </>
  );
}
