"use client";

/**
 * Thread summary UI (slate 2026-12-23) — a sheet that digests the loaded
 * thread on-device (see lib/threadSummary) and a slim pinned card that can
 * live at the top of the chat. No AI service is involved; the card says so.
 */
import { useEffect, useMemo, useState } from "react";
import { Pin, PinOff, ScrollText, X } from "lucide-react";
import { toast, useApp } from "@/store/app";
import { useChat } from "@/store/chat";
import { cn } from "@/lib/utils";
import { DIGEST_CHANGED_EVENT, buildDigest, digestToText, loadPinnedDigest, savePinnedDigest, type ThreadDigest } from "@/lib/threadSummary";

export function ThreadSummarySheet({ conversationId, title, onClose }: { conversationId: string; title: string; onClose: () => void }) {
  const messages = useChat((s) => s.messages);
  const reactions = useChat((s) => s.reactions);
  const profiles = useApp((s) => s.profiles);
  const [pinned, setPinned] = useState<string | null>(() => loadPinnedDigest(conversationId));

  const nameOf = (id: string) => profiles[id]?.display_name ?? "Someone";
  const digest: ThreadDigest = useMemo(
    () =>
      buildDigest(
        messages
          .filter((m) => m.conversation_id === conversationId && !m.deleted_at)
          .map((m) => ({
            id: m.id,
            author_id: m.author_id,
            content: m.content,
            created_at: m.created_at,
            attachment_name: m.attachment_name,
            reactions: (reactions[m.id] ?? []).length,
          })),
        nameOf,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [messages, reactions, conversationId],
  );
  const text = useMemo(() => digestToText(digest, title, nameOf), [digest, title]); // eslint-disable-line react-hooks/exhaustive-deps

  const section = (label: string, items: string[]) =>
    items.length ? (
      <div key={label}>
        <div className="mb-1 text-xs font-bold tracking-wide text-sub uppercase">{label}</div>
        <ul className="space-y-1">
          {items.map((t, i) => (
            <li key={i} className="rounded-lg bg-black/20 px-2.5 py-1.5 text-sm">
              {t}
            </li>
          ))}
        </ul>
      </div>
    ) : null;

  const clip = (s: string, n = 220) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/60 sm:items-center sm:p-6" onClick={onClose}>
      <div className="flex max-h-[86dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-menu shadow-2xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Thread summary">
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <ScrollText className="size-5 text-accent" />
          <div className="font-bold">Thread summary</div>
          <span className="truncate text-xs text-sub">{title}</span>
          <button onClick={onClose} className="ml-auto rounded-md p-1.5 hover:bg-hover" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          <p className="text-xs text-sub">
            {digest.messageCount} messages · {digest.rangeLabel} · Built on this device from the loaded messages — no AI service, nothing leaves your phone.
          </p>
          {digest.participants.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {digest.participants.slice(0, 6).map((p) => (
                <span key={p.userId} className="rounded-full bg-black/25 px-2 py-1 text-xs font-semibold">
                  {nameOf(p.userId)} · {p.count}
                </span>
              ))}
            </div>
          )}
          {section("⭐ Most reacted", digest.topReacted.map((m) => `${nameOf(m.author_id)}: ${clip(m.content ?? "")}`))}
          {section("📌 Key points", digest.keyPoints.map((m) => `${nameOf(m.author_id)}: ${clip(m.content ?? "")}`))}
          {section("✅ Decisions & plans", digest.decisions.map((m) => `${nameOf(m.author_id)}: ${clip(m.content ?? "")}`))}
          {section("❓ Possibly open questions", digest.openQuestions.map((m) => `${nameOf(m.author_id)}: ${clip(m.content ?? "")}`))}
          {section("🔗 Links shared", digest.links)}
          {digest.messageCount === 0 && <p className="py-6 text-center text-sm text-sub">Nothing to summarize yet — send a few messages first.</p>}
          {pinned && (
            <div className="rounded-xl border border-accent/40 bg-accent/10 p-3">
              <div className="mb-1 text-xs font-bold text-accent">📌 Pinned digest for this chat</div>
              <pre className="text-xs whitespace-pre-wrap">{pinned}</pre>
            </div>
          )}
        </div>
        <div className="flex gap-2 border-t border-line p-3">
          <button
            className="flex-1 rounded-xl bg-accent px-3 py-2 text-sm font-semibold text-white active:opacity-80"
            onClick={() => {
              void navigator.clipboard?.writeText(text);
              toast("Summary copied", "success");
            }}
          >
            Copy summary
          </button>
          {pinned ? (
            <button
              className="flex items-center gap-1.5 rounded-xl bg-black/25 px-3 py-2 text-sm font-semibold text-sub hover:text-white"
              onClick={() => {
                savePinnedDigest(conversationId, null);
                setPinned(null);
                toast("Digest unpinned", "success");
              }}
            >
              <PinOff className="size-4" /> Unpin
            </button>
          ) : (
            <button
              className="flex items-center gap-1.5 rounded-xl bg-black/25 px-3 py-2 text-sm font-semibold text-sub hover:text-white disabled:opacity-40"
              disabled={digest.messageCount === 0}
              onClick={() => {
                savePinnedDigest(conversationId, text);
                setPinned(text);
                toast("Digest pinned to the top of this chat (this device)", "success");
              }}
            >
              <Pin className="size-4" /> Pin digest
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** The pinned digest, slim, at the top of the chat (device-local). */
export function PinnedDigestCard({ conversationId }: { conversationId: string }) {
  const [text, setText] = useState<string | null>(() => loadPinnedDigest(conversationId));
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setText(loadPinnedDigest(conversationId));
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ conversationId: string }>).detail;
      if (d?.conversationId === conversationId) setText(loadPinnedDigest(conversationId));
    };
    window.addEventListener(DIGEST_CHANGED_EVENT, on);
    return () => window.removeEventListener(DIGEST_CHANGED_EVENT, on);
  }, [conversationId]);
  if (!text) return null;
  return (
    <div className={cn("mx-auto w-full max-w-4xl px-3 pt-2")}>
      <div className="rounded-xl border border-accent/30 bg-accent/10 px-3 py-2">
        <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2 text-left text-xs font-bold text-accent">
          <Pin className="size-3.5" /> Pinned thread digest {open ? "▴" : "▾"}
          <span className="ml-auto font-semibold text-sub">on-device summary</span>
        </button>
        {open && (
          <>
            <pre className="mt-1.5 max-h-40 overflow-y-auto text-xs whitespace-pre-wrap text-txt/90">{text}</pre>
            <button
              className="mt-1.5 text-[11px] font-semibold text-sub hover:text-txt"
              onClick={() => {
                savePinnedDigest(conversationId, null);
                setText(null);
              }}
            >
              Remove digest
            </button>
          </>
        )}
      </div>
    </div>
  );
}
