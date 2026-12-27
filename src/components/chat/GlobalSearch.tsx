"use client";

import { useEffect, useMemo, useState } from "react";
import { Music2, Search, X } from "lucide-react";
import Modal from "@/components/ui/Modal";
import { searchAllMessages, type GlobalSearchKind } from "@/lib/chatDelight";
import { SPOTLIGHT_RELEASE, spotlightCredit, spotlightDismissKey, spotlightVisible } from "@/lib/spotlight";
import { hasActiveFilters, parseSearchQuery } from "@/lib/searchFilters";
import { openConversation } from "@/lib/data";
import { searchGeniusProfiles } from "@/lib/geniusTools";
import { openProfileCard, useApp } from "@/store/app";
import { useChat } from "@/store/chat";
import { formatTime } from "@/lib/utils";
import type { Message } from "@/lib/types";

export default function GlobalSearch({ open, onClose, initialQuery }: { open: boolean; onClose: () => void; initialQuery?: string }) {
  const profiles = useApp((s) => s.profiles);
  const chatList = useApp((s) => s.chatList);
  const channels = useApp((s) => s.channels);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<GlobalSearchKind>("all");
  const [authorId, setAuthorId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setQ("");
      setHits([]);
      setKind("all");
      setAuthorId(null);
    } else if (initialQuery) {
      setQ(initialQuery);
    }
  }, [open, initialQuery]);

  const parsed = useMemo(() => parseSearchQuery(q), [q]);
  const filtersOn = hasActiveFilters(parsed);
  const fromAuthorId = useMemo(() => {
    if (!parsed.from) return null;
    const want = parsed.from.toLowerCase();
    return Object.values(profiles).find((p) => p.username.toLowerCase() === want)?.id ?? null;
  }, [parsed.from, profiles]);
  const effectiveAuthorId = fromAuthorId ?? authorId;

  useEffect(() => {
    if (!open || (parsed.text.length < 2 && !filtersOn)) {
      setHits([]);
      return;
    }
    // A from: naming nobody we know can't match anything.
    if (parsed.from && !fromAuthorId) {
      setHits([]);
      return;
    }
    let dead = false;
    const t = setTimeout(() => {
      setBusy(true);
      void searchAllMessages(parsed.text, {
        kind,
        authorId: effectiveAuthorId ?? undefined,
        has: parsed.has,
        before: parsed.before,
        after: parsed.after,
      }).then((rows) => {
        if (!dead) {
          setHits(rows);
          setBusy(false);
        }
      });
    }, 240);
    return () => {
      dead = true;
      clearTimeout(t);
    };
  }, [q, open, kind, authorId, parsed, filtersOn, fromAuthorId, effectiveAuthorId]);

  /** Drop one filter token from the query string (chips edit the query). */
  function removeToken(match: (token: string) => boolean) {
    setQ(q.split(/\s+/).filter((t) => t && !match(t)).join(" "));
  }

  const needle = parsed.text.toLowerCase();
  const people =
    needle.length >= 2
      ? Object.values(profiles)
          .filter((p) => p.username.toLowerCase().includes(needle) || p.display_name.toLowerCase().includes(needle))
          .slice(0, 5)
      : [];
  // Genius pages of the profiles loaded on this device (1.76.0).
  const geniusHits = useMemo(
    () => searchGeniusProfiles(Object.values(profiles), parsed.text, 6),
    [profiles, parsed.text],
  );
  // Release spotlight (1.106.0): while the featured release is in its
  // window (and not dismissed on this device), a matching search gets
  // the spotlight card above everything.
  const spotDismissed = (() => {
    try {
      return localStorage.getItem(spotlightDismissKey()) === SPOTLIGHT_RELEASE.id;
    } catch {
      return false;
    }
  })();
  const showSpot =
    !spotDismissed &&
    spotlightVisible(SPOTLIGHT_RELEASE, null) &&
    parsed.text
      .toLowerCase()
      .split(/\s+/)
      .some((w) => w.length >= 3 && `${SPOTLIGHT_RELEASE.title} ${SPOTLIGHT_RELEASE.artists}`.toLowerCase().includes(w));

  function openPerson(userId: string) {
    const dm = chatList.find((c) => c.kind === "dm" && c.other_user_id === userId);
    if (dm) {
      onClose();
      useApp.setState({ hub: null, mobileTab: "chats" });
      openConversation(dm.id, null);
    } else {
      setAuthorId(userId);
    }
  }

  function openHit(m: Message) {
    onClose();
    const inChats = chatList.some((c) => c.id === m.conversation_id);
    let spaceId: string | null = null;
    if (!inChats) {
      for (const [sid, list] of Object.entries(channels)) {
        if (list.some((c) => c.id === m.conversation_id)) spaceId = sid;
      }
    }
    useApp.setState({ hub: null, mobileTab: spaceId ? "spaces" : "chats" });
    openConversation(m.conversation_id, spaceId);
    window.setTimeout(() => useChat.setState({ jumpTo: m.id }), 350);
  }

  return (
    <Modal open={open} onClose={onClose} title="Search messages" subtitle="Across your chats and channels" className="max-w-lg">
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-sub" />
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search all messages…"
          className="w-full rounded-xl border border-line bg-rail py-2.5 pr-10 pl-9 text-sm outline-none focus:border-accent"
        />
        {q && (
          <button onClick={() => setQ("")} className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full p-1 text-sub hover:text-txt" aria-label="Clear">
            <X className="size-4" />
          </button>
        )}
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {(
          [
            ["all", "All"],
            ["links", "Links"],
            ["files", "Files"],
          ] as [GlobalSearchKind, string][]
        ).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setKind(k)}
            className={`rounded-full px-3 py-1 text-xs font-semibold ${kind === k ? "bg-accent text-white" : "bg-hover text-sub hover:text-txt"}`}
          >
            {label}
          </button>
        ))}
        {authorId && (
          <button onClick={() => setAuthorId(null)} className="rounded-full bg-hover px-3 py-1 text-xs font-semibold text-txt" title="Clear person filter">
            From: {profiles[authorId]?.display_name ?? "someone"} ✕
          </button>
        )}
        {parsed.from && (
          <button onClick={() => removeToken((t) => /^from:/i.test(t))} className="rounded-full bg-accent/20 px-3 py-1 text-xs font-semibold text-txt" title="Remove filter">
            from:@{parsed.from} ✕
          </button>
        )}
        {(parsed.has ?? []).map((h) => (
          <button key={h} onClick={() => removeToken((t) => t.toLowerCase() === `has:${h}`)} className="rounded-full bg-accent/20 px-3 py-1 text-xs font-semibold text-txt" title="Remove filter">
            has:{h} ✕
          </button>
        ))}
        {parsed.before && (
          <button onClick={() => removeToken((t) => /^before:/i.test(t))} className="rounded-full bg-accent/20 px-3 py-1 text-xs font-semibold text-txt" title="Remove filter">
            before:{parsed.before} ✕
          </button>
        )}
        {parsed.after && (
          <button onClick={() => removeToken((t) => /^after:/i.test(t))} className="rounded-full bg-accent/20 px-3 py-1 text-xs font-semibold text-txt" title="Remove filter">
            after:{parsed.after} ✕
          </button>
        )}
      </div>
      <p className="mb-3 px-1 text-xs text-sub">Try from:@name has:image after:2026-01-01</p>
      {people.length > 0 && (
        <div className="mb-3 space-y-1">
          <p className="px-1 text-[11px] font-bold tracking-wide text-sub uppercase">People</p>
          {people.map((p) => (
            <button key={p.id} onClick={() => openPerson(p.id)} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left hover:bg-hover">
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{p.display_name}</span>
              <span className="shrink-0 text-xs text-sub">@{p.username}</span>
            </button>
          ))}
        </div>
      )}
      {showSpot && (
        <div className="mb-3">
          <p className="px-1 text-[11px] font-bold tracking-wide text-sub uppercase">Spotlight</p>
          <a
            href={SPOTLIGHT_RELEASE.spotifyUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-1 flex w-full items-center gap-3 rounded-xl bg-gradient-to-r from-[#14532d]/60 to-transparent px-3 py-2.5 text-left ring-1 ring-[#22c55e]/30 transition hover:ring-[#22c55e]/60"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#22c55e]/20 text-base" aria-hidden="true">🎄</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-extrabold">{SPOTLIGHT_RELEASE.title} — {SPOTLIGHT_RELEASE.artists}</span>
              <span className="block truncate text-xs text-sub">{spotlightCredit(SPOTLIGHT_RELEASE)} · ▶ Play on Spotify</span>
            </span>
          </a>
        </div>
      )}
      {geniusHits.length > 0 && (
        <div className="mb-3 space-y-1">
          <p className="px-1 text-[11px] font-bold tracking-wide text-sub uppercase">Genius — songs & lyrics</p>
          {geniusHits.map((h, i) => (
            <button
              key={`${h.userId}-${h.kind}-${i}`}
              onClick={(e) => {
                onClose();
                openProfileCard(h.userId, e);
              }}
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left hover:bg-hover"
            >
              <Music2 className="size-4 shrink-0 text-sub" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{h.title}{h.artist ? ` — ${h.artist}` : ""}</span>
                <span className="block truncate text-xs text-sub">
                  {h.kind === "lyric" ? `“${h.line}” · ` : h.kind === "showcase" ? "Showcase · " : "Profile song · "}
                  {profiles[h.userId]?.display_name ?? "Someone"}
                </span>
              </span>
            </button>
          ))}
          <p className="px-1 text-[11px] text-sub">Searches the Genius pages of people loaded on this device.</p>
        </div>
      )}
      <div className="max-h-[50dvh] space-y-1 overflow-y-auto">
        {busy && <p className="py-6 text-center text-sm text-sub">Searching…</p>}
        {!busy && (parsed.text.length >= 2 || filtersOn) && hits.length === 0 && <p className="py-6 text-center text-sm text-sub">No matches</p>}
        {!busy &&
          hits.map((m) => (
            <button key={m.id} onClick={() => openHit(m)} className="flex w-full flex-col gap-0.5 rounded-xl px-3 py-2.5 text-left hover:bg-hover">
              <div className="flex items-center gap-2 text-xs text-sub">
                <span className="font-semibold text-txt">{profiles[m.author_id]?.display_name ?? "Someone"}</span>
                <span>{formatTime(m.created_at)}</span>
              </div>
              <div className="line-clamp-2 text-sm">{m.content || m.attachment_name || "Attachment"}</div>
            </button>
          ))}
        {q.trim().length > 0 && parsed.text.length < 2 && !filtersOn && <p className="py-4 text-center text-xs text-sub">Type at least 2 characters</p>}
      </div>
    </Modal>
  );
}
