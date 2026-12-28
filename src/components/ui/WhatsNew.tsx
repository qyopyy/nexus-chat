"use client";

import { useEffect, useState } from "react";
import { releaseHasMore, releaseHighlights, type ReleaseNote } from "@/lib/releaseNotes";
import { LAUNCH_CARD_KEY, launchCardDismissed, launchCardFor } from "@/lib/launchCard";

/**
 * One-time sheet for a release, plus a window event so Settings can open it again.
 * On open it shows only the release highlights (the first few items); the full
 * change log is one tap away via "See all changes" — `onSeeAll` when the host
 * provides one (Nexus opens the Updates tab, where the full log lives), or an
 * in-place expansion as a fallback.
 */
export default function WhatsNew({
  release,
  storageKey,
  openEvent,
  onSeeAll,
}: {
  release: ReleaseNote;
  storageKey: string;
  openEvent: string;
  onSeeAll?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  // Launch card (1.110.0): Nexus-only, dismissed on its own key so
  // closing the card never swallows the release notes themselves.
  const card = launchCardFor(release);
  const [cardGone, setCardGone] = useState<boolean>(() => {
    try {
      return launchCardDismissed(localStorage.getItem(LAUNCH_CARD_KEY), card);
    } catch {
      return false;
    }
  });
  const dismissCard = () => {
    if (card) {
      try {
        localStorage.setItem(LAUNCH_CARD_KEY, card.id);
      } catch {
        /* private mode */
      }
    }
    setCardGone(true);
  };

  useEffect(() => {
    try {
      if (localStorage.getItem(storageKey) !== release.version) setOpen(true);
    } catch {
      setOpen(true);
    }
  }, [release.version, storageKey]);

  useEffect(() => {
    const show = () => {
      setExpanded(false);
      setOpen(true);
    };
    window.addEventListener(openEvent, show);
    return () => window.removeEventListener(openEvent, show);
  }, [openEvent]);

  const dismiss = () => {
    try {
      localStorage.setItem(storageKey, release.version);
    } catch {
      /* private mode */
    }
    setOpen(false);
  };

  const seeAll = () => {
    if (onSeeAll) {
      dismiss();
      onSeeAll();
    } else {
      setExpanded(true);
    }
  };

  if (!open) return null;
  const hasMore = releaseHasMore(release);
  const items = expanded ? release.items : releaseHighlights(release);
  return (
    <div className="fixed inset-0 z-[80] grid place-items-end bg-black/60 p-3 sm:place-items-center" onClick={dismiss}>
      <div
        role="dialog"
        aria-labelledby="whats-new-title"
        className="max-h-[86dvh] w-full max-w-md overflow-y-auto rounded-3xl bg-chat p-5 text-txt shadow-2xl ring-1 ring-white/10"
        onClick={(event) => event.stopPropagation()}
      >
        <p className="text-xs font-bold tracking-[0.16em] text-accent uppercase">What's new</p>
        <h2 id="whats-new-title" className="mt-1 text-2xl font-black">
          {release.app} {release.version}
        </h2>
        <ul className="mt-4 space-y-3">
          {items.map((item) => (
            <li key={item.title}>
              <p className="font-semibold">{item.title}</p>
              <p className="mt-0.5 text-sm text-sub">{item.body}</p>
            </li>
          ))}
        </ul>
        {card && !cardGone && (
          <div className="relative mt-4 rounded-2xl bg-accent/10 p-3.5 ring-1 ring-accent/30">
            <button type="button" onClick={dismissCard} aria-label="Dismiss launch card" className="absolute top-2 right-2 rounded-md px-1.5 py-0.5 text-sm text-sub hover:bg-white/10">
              ✕
            </button>
            <p className="pr-6 font-semibold">{card.title}</p>
            <p className="mt-0.5 text-sm text-sub">{card.body}</p>
            <a href={card.href} target="_blank" rel="noreferrer" className="mt-2.5 inline-block rounded-full bg-accent px-4 py-2 text-sm font-bold text-white">
              {card.cta}
            </a>
          </div>
        )}
        <div className="mt-5 space-y-2">
          {hasMore && !expanded && (
            <button
              type="button"
              onClick={seeAll}
              className="w-full rounded-full py-2.5 text-sm font-semibold text-accent ring-1 ring-white/10"
            >
              See all changes
            </button>
          )}
          <button type="button" onClick={dismiss} className="w-full rounded-full bg-accent py-2.5 text-sm font-bold text-white">
            Continue
          </button>
        </div>
      </div>
    </div>
  );
}
