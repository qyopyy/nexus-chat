"use client";

import { useEffect, useRef, useState } from "react";
import { Archive, File, FileText, Film, Image as ImageIcon, Music2, Pin, PinOff, Satellite, type LucideIcon } from "lucide-react";
import { useApp, toast } from "@/store/app";
import { DROP_MAX_FILES, agoText, batchPercent, dropKind, etaText, fmtSize, formatRate, timeLeft, type DropKind } from "@/lib/dropKit";
import Button from "@/components/ui/Button";
import { DropBoard } from "@/components/round/DeskCards";
import {
  cancelItem,
  clearFinished,
  dismissDrop,
  enqueue,
  refreshHub,
  retryItem,
  saveAll,
  saveDrop,
  searchPeople,
  startDropHub,
  thumbUrl,
  unsendDrop,
  useDropHub,
  type PersonHit,
  type QItem,
} from "@/lib/dropHub";
import type { NexusDrop } from "@/lib/nexusDrop";
import { expiringWithin } from "@/lib/pack35";
import { clearDropLog, loadDropLog, loadDropPins, sortPinnedFirst, syncDropLog, toggleDropPin, type DropLogEntry } from "@/lib/dropLog";

type Tab = "inbox" | "received" | "sent" | "history";

const HISTORY_STATUS: Record<DropLogEntry["status"], string> = {
  waiting: "Waiting to be saved",
  saved: "Saved",
  sent: "Sent",
  opened: "Opened by the receiver",
  expired: "Expired before it was saved",
};

const KIND_ICON: Record<DropKind, LucideIcon> = { image: ImageIcon, video: Film, audio: Music2, pdf: FileText, archive: Archive, doc: FileText, file: File };

function Thumb({ row }: { row: NexusDrop }) {
  const [url, setUrl] = useState<string | null>(null);
  const kind = dropKind(row.mime, row.name);
  const Icon = KIND_ICON[kind];
  useEffect(() => {
    let live = true;
    if (kind === "image") void thumbUrl(row).then((u) => live && setUrl(u)).catch(() => undefined);
    return () => { live = false; };
  }, [row, kind]);
  return (
    <div className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#26262A] text-[#A7A7AD]" aria-hidden>
      {url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={url} alt="" className="size-full object-cover" loading="lazy" onError={() => setUrl(null)} /> : <Icon className="size-6" strokeWidth={1.8} />}
    </div>
  );
}

function Bar({ value, error }: { value: number; error?: boolean }) {
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}>
      <div className={`h-full rounded-full transition-[width] duration-200 ${error ? "bg-[#ff8a8a]" : "bg-[#7C5CFF]"}`} style={{ width: `${Math.max(3, Math.round(value * 100))}%` }} />
    </div>
  );
}

function PinButton({ pinned, name, onToggle }: { pinned: boolean; name: string; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={pinned}
      aria-label={pinned ? `Unpin ${name}` : `Pin ${name} to the top`}
      title={pinned ? "Pinned — tap to unpin" : "Pin to the top of this list"}
      onClick={onToggle}
      className={`grid size-9 shrink-0 place-items-center rounded-full ${pinned ? "bg-[#7C5CFF] text-white" : "bg-white/10 text-[#A7A7AD]"}`}
    >
      {pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
    </button>
  );
}

function QueueRow({ item }: { item: QItem }) {
  const rate = item.status === "sending" ? formatRate(item.rate) : "";
  const eta = item.status === "sending" ? etaText(item.file.size * (1 - item.progress), item.rate) : "";
  const label =
    item.status === "queued" ? "Waiting…" :
    item.status === "sending" ? `Sending ${Math.round(item.progress * 100)}%${rate ? ` · ${rate}` : ""}${eta ? ` · ${eta}` : ""}` :
    item.status === "done" ? "Sent ✓" :
    item.status === "cancelled" ? "Cancelled" : item.error || "Failed";
  return (
    <li className="rounded-2xl bg-[#26262A] p-3">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{item.file.name}</div>
          <div className={`text-xs ${item.status === "error" ? "text-[#ff8a8a]" : "text-[#8E8E93]"}`}>
            {fmtSize(item.file.size)} · {item.to ? `to @${item.to}` : "to your other devices"} · {label}
          </div>
        </div>
        {(item.status === "sending" || item.status === "queued") && (
          <button type="button" onClick={() => cancelItem(item.id)} className="shrink-0 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold">Cancel</button>
        )}
        {(item.status === "error" || item.status === "cancelled") && (
          <Button variant="white" size="sm" onClick={() => retryItem(item.id)}>Retry</Button>
        )}
      </div>
      {(item.status === "sending" || item.status === "done" || item.status === "error") && <div className="mt-2"><Bar value={item.progress} error={item.status === "error"} /></div>}
    </li>
  );
}

function Recipient({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [mode, setMode] = useState<"mine" | "friend">(value ? "friend" : "mine");
  const [hits, setHits] = useState<PersonHit[]>([]);
  useEffect(() => {
    if (mode !== "friend" || value.trim().length < 2) { setHits([]); return; }
    let live = true;
    const t = setTimeout(() => void searchPeople(value).then((h) => live && setHits(h)).catch(() => undefined), 220);
    return () => { live = false; clearTimeout(t); };
  }, [value, mode]);
  const exact = hits.some((h) => h.username.toLowerCase() === value.trim().replace(/^@/, "").toLowerCase());
  return (
    <div>
      <div className="inline-flex rounded-full bg-white/[.07] p-1 text-sm" role="tablist" aria-label="Send to">
        <button type="button" role="tab" aria-selected={mode === "mine"} onClick={() => { setMode("mine"); onChange(""); }} className={`rounded-full px-4 py-1.5 font-semibold ${mode === "mine" ? "bg-[#7C5CFF] text-white" : "text-[#D8D8DE]"}`}>My devices</button>
        <button type="button" role="tab" aria-selected={mode === "friend"} onClick={() => setMode("friend")} className={`rounded-full px-4 py-1.5 font-semibold ${mode === "friend" ? "bg-[#7C5CFF] text-white" : "text-[#D8D8DE]"}`}>A friend</button>
      </div>
      {mode === "friend" && (
        <div className="mt-2">
          <input value={value} onChange={(e) => onChange(e.target.value)} placeholder="@username" aria-label="Friend's username" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="w-full rounded-full bg-[#26262A] px-4 py-2.5 text-sm outline-none ring-1 ring-white/10 focus:ring-[#7C5CFF]" />
          {hits.length > 0 && !exact && (
            <ul className="mt-1 overflow-hidden rounded-2xl bg-[#26262A] ring-1 ring-white/10">
              {hits.map((h) => (
                <li key={h.id}>
                  <button type="button" onClick={() => { onChange(h.username); setHits([]); }} className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-white/[.06]">
                    <span className="grid size-7 shrink-0 place-items-center overflow-hidden rounded-full bg-white/10 text-xs">
                      {h.avatar_url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={h.avatar_url} alt="" className="size-full object-cover" /> : h.username.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{h.display_name || h.username}</span>
                    <span className="text-xs text-[#8E8E93]">@{h.username}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/** The whole Nexus Drop experience in one card: send (drag, paste or pick), queue with progress, live inbox, received, sent. */
export default function DropCenter({ showTitle = true }: { showTitle?: boolean }) {
  const userId = useApp((s) => s.userId);
  const { queue, incoming, received, sent, loading, error, verified } = useDropHub();
  const [to, setTo] = useState("");
  const [tab, setTab] = useState<Tab>("inbox");
  const [query, setQuery] = useState("");
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [ready, setReady] = useState<Set<string>>(new Set());
  const [, tick] = useState(0);
  const pick = useRef<HTMLInputElement>(null);
  // Pins + history are kept on this device only (dropLog.ts) — a pin keeps a
  // live drop at the top of its list; it never extends the drop's 24 hours.
  const [pins, setPins] = useState<string[]>(() => loadDropPins());
  const [history, setHistory] = useState<DropLogEntry[]>(() => loadDropLog());

  useEffect(() => {
    if (!userId) return;
    return startDropHub(userId);
  }, [userId]);

  useEffect(() => {
    setHistory(syncDropLog({ incoming, received, sent }, Date.now()));
  }, [incoming, received, sent]);

  const togglePin = (id: string) => setPins(toggleDropPin(id));

  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  // Paste a screenshot or file anywhere on the page (not while typing in a field).
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      const files = [...(e.clipboardData?.files ?? [])];
      if (!files.length) return;
      e.preventDefault();
      enqueue(files, to);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [to]);

  if (!userId) return <p className="text-sm text-[#A7A7AD]">Sign in to send and receive drops.</p>;

  const needle = query.trim().toLowerCase();
  const matchDrop = (row: NexusDrop) => !needle || row.name.toLowerCase().includes(needle);
  const inboxRows = sortPinnedFirst(incoming.filter(matchDrop), pins);
  const receivedRows = sortPinnedFirst(received.filter(matchDrop), pins);
  const sentRows = sortPinnedFirst(sent.filter(matchDrop), pins);
  const historyRows = history.filter((e) => !needle || e.name.toLowerCase().includes(needle));
  const active = queue.filter((q) => q.status === "sending" || q.status === "queued");
  const finished = queue.length - active.length;
  const overall = batchPercent(active.map((q) => (q.status === "sending" ? q.progress : 0)).concat(queue.filter((q) => q.status === "done").map(() => 1)));

  const save = async (row: NexusDrop, claim: boolean) => {
    setBusy(row.id);
    try {
      const result = await saveDrop(row, claim);
      if (result === "ready") {
        setReady((s) => new Set(s).add(row.id));
        toast("Downloaded. Tap Save once more to open the share sheet.", "info");
      } else {
        setReady((s) => { const n = new Set(s); n.delete(row.id); return n; });
        toast(claim ? "Saved" : "Download started", "success");
      }
    } catch (e) {
      toast((e as Error).message, "error");
    }
    setBusy(null);
  };

  const tabBtn = (id: Tab, label: string, n: number) => (
    <button type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`rounded-full px-4 py-2 text-sm font-semibold ${tab === id ? "bg-[#7C5CFF] text-white" : "bg-white/[.07] text-[#D8D8DE]"}`}>
      {label}{n > 0 ? ` · ${n}` : ""}
    </button>
  );

  const integrity = (row: NexusDrop) =>
    verified[row.id] === true ? <span className="text-[#B7A6FF]"> · SHA-256 verified</span>
    : verified[row.id] === false ? <span className="text-[#ff8a8a]"> · integrity check failed</span>
    : null;

  return (
    <div className="space-y-4">
      <section
        className={`rounded-3xl p-5 ring-1 transition ${over ? "bg-[rgba(124,92,255,.12)] ring-[#7C5CFF]" : "bg-[#1C1C1E] ring-white/[.09]"}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); const files = [...e.dataTransfer.files]; if (files.length) enqueue(files, to); }}
      >
        {showTitle && <h2 className="text-2xl font-semibold tracking-tight">Send a drop</h2>}
        <p className="mt-1 text-sm text-[#A7A7AD]">Works on any network. Up to 50 MB each, {DROP_MAX_FILES} files at a time, deleted after 24 hours. Files upload exactly as they are — never re-encoded. Drag files here, paste a screenshot, or pick them.</p>
        <input ref={pick} type="file" multiple className="hidden" onChange={(e) => { const files = [...(e.target.files ?? [])]; if (files.length) enqueue(files, to); e.target.value = ""; }} />
        <button type="button" onClick={() => pick.current?.click()} className="mt-3 flex w-full flex-col items-center gap-1.5 rounded-2xl border border-dashed border-white/20 px-4 py-6 text-center active:bg-white/[.05]">
          <span className="grid size-11 place-items-center rounded-2xl bg-[rgba(56,189,248,.14)] text-[#7DD3FC]" aria-hidden>
            <Satellite className="size-5" strokeWidth={1.9} />
          </span>
          <span className="text-sm font-bold">{over ? "Release to send" : "Choose files or photos"}</span>
          <span className="text-xs text-[#8E8E93]">or drop them here</span>
        </button>
        <div className="mt-3"><Recipient value={to} onChange={setTo} /></div>

        {queue.length > 0 && (
          <div className="mt-4">
            <div className="mb-2 flex items-center justify-between text-xs text-[#8E8E93]">
              <span>{active.length ? `Sending ${active.length} · ${overall}%` : "All done"}</span>
              {finished > 0 && <button type="button" onClick={clearFinished} className="underline">Clear finished</button>}
            </div>
            <ul className="space-y-2">{queue.map((q) => <QueueRow key={q.id} item={q} />)}</ul>
          </div>
        )}
      </section>

      <DropBoard rows={[...incoming, ...sent].map((row) => ({ id: row.id, name: row.name, expiresAt: row.expires_at, claimedAt: row.claimed_at }))} now={Date.now()} />

      <section className="rounded-3xl bg-[#1C1C1E] p-5 ring-1 ring-white/[.09]">
        <div className="flex flex-wrap items-center gap-2" role="tablist">
          {tabBtn("inbox", "Inbox", incoming.length)}
          {tabBtn("received", "Received", received.length)}
          {tabBtn("sent", "Sent", sent.length)}
          {tabBtn("history", "History", history.length)}
          <button type="button" onClick={() => void refreshHub()} className="ml-auto text-xs text-[#8E8E93] underline">{loading ? "Refreshing…" : "Refresh"}</button>
        </div>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search this list" className="mt-3 w-full rounded-2xl bg-[#26262A] px-4 py-2 text-sm outline-none" />
        <p className="mt-2 text-xs text-[#8E8E93]">{expiringWithin([...incoming, ...received, ...sent].map((row) => row.expires_at), Date.now(), 2 * 60 * 60 * 1000)} expiring within 2 hours</p>
        {error && <p role="alert" className="mt-3 rounded-2xl bg-[rgba(255,138,76,.13)] px-4 py-3 text-sm text-[#FFB59D]">{error}</p>}

        {tab === "inbox" && (
          <div className="mt-3">
            {inboxRows.length > 1 && !/iPhone|iPad|iPod/.test(typeof navigator === "undefined" ? "" : navigator.userAgent) && (
              <Button size="sm" className="mb-2" onClick={() => void saveAll(inboxRows)}>Save all {inboxRows.length}</Button>
            )}
            {inboxRows.length === 0 ? (
              <p className="text-sm text-[#8E8E93]">{incoming.length === 0 ? "Nothing waiting. Files sent to this account appear here the moment they arrive." : "Nothing in this list matches."}</p>
            ) : (
              <ul className="space-y-2">
                {inboxRows.map((d) => (
                  <li key={d.id} className="flex items-center gap-3 rounded-2xl bg-[#26262A] p-3">
                    <Thumb row={d} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{d.name}</div>
                      <div className="text-xs text-[#8E8E93]">{fmtSize(d.bytes)} · {agoText(d.created_at)} · {timeLeft(d.expires_at)}{integrity(d)}{pins.includes(d.id) ? <span className="text-[#B7A6FF]"> · Pinned</span> : null}</div>
                    </div>
                    <PinButton pinned={pins.includes(d.id)} name={d.name} onToggle={() => togglePin(d.id)} />
                    <Button size="sm" loading={busy === d.id} onClick={() => void save(d, true)}>
                      {ready.has(d.id) ? "Tap to save" : "Save"}
                    </Button>
                    <button type="button" aria-label={`Dismiss ${d.name}`} onClick={() => void dismissDrop(d).catch((e: Error) => toast(e.message, "error"))} className="shrink-0 rounded-full bg-white/10 px-3 py-2 text-sm">✕</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {tab === "received" && (
          <div className="mt-3">
            {receivedRows.length === 0 ? (
              <p className="text-sm text-[#8E8E93]">{received.length === 0 ? "Drops you saved stay here until they expire, so you can download them again." : "Nothing in this list matches."}</p>
            ) : (
              <ul className="space-y-2">
                {receivedRows.map((d) => (
                  <li key={d.id} className="flex items-center gap-3 rounded-2xl bg-[#26262A] p-3">
                    <Thumb row={d} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{d.name}</div>
                      <div className="text-xs text-[#8E8E93]">{fmtSize(d.bytes)} · taken {d.claimed_at ? agoText(d.claimed_at) : ""} · {timeLeft(d.expires_at)}{integrity(d)}</div>
                    </div>
                    <button type="button" disabled={busy === d.id} onClick={() => void save(d, false)} className="shrink-0 rounded-full bg-white/10 px-4 py-2 text-sm font-semibold disabled:opacity-50">{busy === d.id ? "…" : "Again"}</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {tab === "history" && (
          <div className="mt-3">
            <p className="text-xs text-[#8E8E93]">
              Kept on this device only — a record of what moved through Drop here. The drops themselves still expire after 24 hours; history never brings a file back.
            </p>
            {historyRows.length === 0 ? (
              <p className="mt-2 text-sm text-[#8E8E93]">{history.length === 0 ? "Nothing yet. Drops you send or receive will be remembered here." : "Nothing in this list matches."}</p>
            ) : (
              <>
                <ul className="mt-2 space-y-2">
                  {historyRows.map((e) => (
                    <li key={e.id} className="flex items-center gap-3 rounded-2xl bg-[#26262A] p-3">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold">{e.name}</div>
                        <div className="text-xs text-[#8E8E93]">
                          {e.dir === "in" ? "Received" : "Sent"} · {fmtSize(e.bytes)} · {new Date(e.at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })} ·{" "}
                          <span className={e.status === "expired" ? "text-[#ff8a8a]" : e.status === "saved" || e.status === "opened" ? "text-[#B7A6FF]" : ""}>{HISTORY_STATUS[e.status]}</span>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => {
                    clearDropLog();
                    setHistory([]);
                  }}
                  className="mt-3 text-xs text-[#8E8E93] underline"
                >
                  Clear history on this device
                </button>
              </>
            )}
          </div>
        )}

        {tab === "sent" && (
          <div className="mt-3">
            {sentRows.length === 0 ? (
              <p className="text-sm text-[#8E8E93]">{sent.length === 0 ? "Drops you send show here with their status for 24 hours." : "Nothing in this list matches."}</p>
            ) : (
              <ul className="space-y-2">
                {sentRows.map((d) => (
                  <li key={d.id} className="flex items-center gap-3 rounded-2xl bg-[#26262A] p-3">
                    <Thumb row={d} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{d.name}</div>
                      <div className="text-xs text-[#8E8E93]">
                        {fmtSize(d.bytes)} · to {d.to_name ? `@${d.to_name}` : "your devices"} · <span className={d.claimed_at ? "text-[#B7A6FF]" : ""}>{d.claimed_at ? "Opened" : "Waiting"}</span> · {timeLeft(d.expires_at)}{pins.includes(d.id) ? <span className="text-[#B7A6FF]"> · Pinned</span> : null}
                      </div>
                    </div>
                    <PinButton pinned={pins.includes(d.id)} name={d.name} onToggle={() => togglePin(d.id)} />
                    {!d.claimed_at && (
                      <button type="button" disabled={busy === d.id} onClick={() => { if (!window.confirm("Unsend this file? It will be deleted and the receiver won't be able to open it.")) return; setBusy(d.id); void unsendDrop(d).then(() => toast("Unsent", "success")).catch((e: Error) => toast(e.message, "error")).finally(() => setBusy(null)); }} className="shrink-0 rounded-full bg-white/10 px-3 py-2 text-xs font-semibold disabled:opacity-50">Unsend</button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

