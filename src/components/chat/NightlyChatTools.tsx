"use client";

import { useEffect, useState } from "react";
import { openConversation } from "@/lib/data";
import { useApp } from "@/store/app";
import { useChat } from "@/store/chat";
import {
  PIN_HISTORY_KEY, QUICK_PHRASES_KEY,
  collectDrafts, draftPreview, parsePinHistory, parseQuickPhrases,
  addQuickPhrase, removeQuickPhrase,
  type DraftRow, type PinHistoryRow, type QuickPhrase,
} from "@/lib/nightly25Chat";

function readDrafts(): DraftRow[] {
  try {
    const entries: [string, string | null][] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k) entries.push([k, localStorage.getItem(k)]);
    }
    return collectDrafts(entries);
  } catch {
    return [];
  }
}

/**
 * v1.87.0 chat tools card (home sidebar, under Kept drafts):
 * Drafts Manager (real composer drafts across chats), Pin History and
 * Quick Phrases. Everything is device-local.
 */
export default function NightlyChatTools() {
  const profiles = useApp((s) => s.profiles);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"drafts" | "pins" | "phrases">("drafts");
  const [drafts, setDrafts] = useState<DraftRow[]>([]);
  const [pins, setPins] = useState<PinHistoryRow[]>([]);
  const [phrases, setPhrases] = useState<QuickPhrase[]>([]);
  const [label, setLabel] = useState("");
  const [text, setText] = useState("");
  const [note, setNote] = useState("");

  const refresh = () => {
    setDrafts(readDrafts());
    try {
      setPins(parsePinHistory(localStorage.getItem(PIN_HISTORY_KEY)));
      setPhrases(parseQuickPhrases(localStorage.getItem(QUICK_PHRASES_KEY)));
    } catch {
      /* private mode */
    }
  };

  useEffect(() => {
    if (open) refresh();
  }, [open ]);

  const savePhrases = (next: QuickPhrase[]) => {
    setPhrases(next);
    try {
      localStorage.setItem(QUICK_PHRASES_KEY, JSON.stringify(next));
    } catch {
      /* private mode */
    }
  };

  const jumpToChat = (conversationId: string, messageId?: string) => {
    openConversation(conversationId, null);
    if (messageId) setTimeout(() => useChat.setState({ jumpTo: messageId }), 350);
  };

  return (
    <section className="mx-3 mb-3 rounded-xl bg-white/5 px-3 py-2 text-sm">
      <button type="button" className="flex w-full items-center justify-between font-semibold" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        Chat tools
        <span className="text-xs text-sub">{drafts.length} drafts · {pins.length} pins seen</span>
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          <div className="flex gap-1" role="tablist" aria-label="Chat tools">
            {(
              [
                ["drafts", "Drafts"],
                ["pins", "Pin history"],
                ["phrases", "Phrases"],
              ] as const
            ).map(([id, labelText]) => (
              <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`rounded-full px-3 py-1 text-xs font-bold ${tab === id ? "bg-accent text-white" : "bg-white/5 text-sub"}`}>
                {labelText}
              </button>
            ))}
            <button onClick={refresh} className="ml-auto rounded-full bg-white/5 px-3 py-1 text-xs font-semibold text-sub">Refresh</button>
          </div>

          {tab === "drafts" && (
            <div className="space-y-1.5">
              <p className="text-xs text-sub">Every unsent composer draft on this device, across all chats. Jump in to finish it, or delete it here.</p>
              {drafts.length === 0 && <p className="text-xs text-sub">No drafts right now — start typing in any chat and it will show up here.</p>}
              {drafts.map((d) => (
                <div key={d.conversationId} className="flex items-center gap-2 rounded-lg bg-black/30 px-2 py-1.5">
                  <button className="min-w-0 flex-1 text-left" onClick={() => jumpToChat(d.conversationId)}>
                    <span className="block truncate text-sm">{draftPreview(d.text)}</span>
                    <span className="block text-[11px] text-sub">{d.chars} characters — tap to open the chat</span>
                  </button>
                  <button
                    className="shrink-0 rounded-full bg-white/5 px-2 py-1 text-xs font-semibold text-red-300"
                    onClick={() => {
                      try {
                        localStorage.removeItem(`nexus.draft.${d.conversationId}`);
                      } catch { /* ignore */ }
                      refresh();
                    }}
                  >
                    Delete
                  </button>
                </div>
              ))}
            </div>
          )}

          {tab === "pins" && (
            <div className="space-y-1.5">
              <p className="text-xs text-sub">Pins this device has seen — they stay here even after someone unpins them. Kept on this device only.</p>
              {pins.length === 0 && <p className="text-xs text-sub">No pins seen yet — open a chat with pinned messages and they will be remembered here.</p>}
              {pins.slice(0, 30).map((p) => (
                <button key={`${p.conversationId}:${p.messageId}`} className="block w-full rounded-lg bg-black/30 px-2 py-1.5 text-left" onClick={() => jumpToChat(p.conversationId, p.messageId)}>
                  <span className="block truncate text-sm">{p.preview}</span>
                  <span className="block text-[11px] text-sub">
                    {profiles[p.author]?.display_name ?? "Someone"} · first seen {new Date(p.pinnedAt).toLocaleDateString()}
                  </span>
                </button>
              ))}
              {pins.length > 0 && (
                <button
                  className="rounded-full bg-white/5 px-3 py-1 text-xs font-semibold text-red-300"
                  onClick={() => {
                    try {
                      localStorage.removeItem(PIN_HISTORY_KEY);
                    } catch { /* ignore */ }
                    refresh();
                  }}
                >
                  Clear pin history
                </button>
              )}
            </div>
          )}

          {tab === "phrases" && (
            <div className="space-y-1.5">
              <p className="text-xs text-sub">Quick phrases live on this device. Tap one to copy it, then paste it into any composer.</p>
              <div className="flex flex-wrap gap-1.5">
                {phrases.map((p) => (
                  <span key={p.id} className="inline-flex items-center gap-1 rounded-full bg-black/30 py-1 pr-1 pl-3 text-xs font-semibold">
                    <button
                      onClick={() => {
                        void navigator.clipboard?.writeText(p.text).catch(() => {});
                        setNote(`Copied “${p.label}”`);
                      }}
                    >
                      {p.label}
                    </button>
                    <button aria-label={`Delete phrase ${p.label}`} className="grid size-5 place-items-center rounded-full bg-white/10 text-red-300" onClick={() => savePhrases(removeQuickPhrase(phrases, p.id))}>
                      ×
                    </button>
                  </span>
                ))}
              </div>
              {note && <p className="text-xs text-emerald-300">{note}</p>}
              <div className="flex gap-1.5">
                <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Label" className="w-24 rounded-lg bg-black/30 px-2 py-1 text-sm" />
                <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Phrase text" className="min-w-0 flex-1 rounded-lg bg-black/30 px-2 py-1 text-sm" />
                <button
                  className="shrink-0 rounded-lg bg-accent px-3 py-1 text-sm font-bold text-white disabled:opacity-40"
                  disabled={!label.trim() || !text.trim()}
                  onClick={() => {
                    savePhrases(addQuickPhrase(phrases, label, text, `p${Date.now()}`));
                    setLabel("");
                    setText("");
                  }}
                >
                  Add
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
