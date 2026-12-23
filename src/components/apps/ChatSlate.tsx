"use client";

/**
 * Chat slate (2026-12-23) — five chat/social tools: Scheduled Messages
 * (server table when it exists, device queue until then, dispatched by
 * hand from this panel), Message Bookmarks (device-local collections),
 * Voice Bookmarks (waveform + timestamp markers), Ranked Polls
 * (instant-runoff, shareable [rpoll:…] tokens) and the Channel Q&A /
 * slow-mode host toolkit. Storage + honesty notes live in the libs.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bookmark, CalendarClock, HelpCircle, ListOrdered, Mic, Plus, Send, Trash2 } from "lucide-react";
import AppFrame from "./AppFrame";
import { toast } from "@/store/app";
import { cn } from "@/lib/utils";
import { saveBlob } from "@/lib/saveFile";
import { supabase } from "@/lib/supabase";
import { sendMessage } from "@/lib/data";
import {
  advanceRecurring,
  deleteScheduledMessage,
  dueMessages,
  loadScheduledMessages,
  pendingMessages,
  scheduledId,
  upsertScheduledMessage,
  validateScheduled,
  type ScheduleRepeat,
  type ScheduledMessage,
} from "@/lib/scheduledMessages";
import {
  addBookmark,
  collectionsToText,
  createCollection,
  deleteCollection,
  loadCollections,
  parseMessageLink,
  removeBookmark,
  renameCollection,
  saveCollections,
  type BookmarkCollection,
} from "@/lib/msgBookmarks";
import {
  addVoiceBookmark,
  formatTimestamp,
  loadVoiceBookmarks,
  peaksFromChannelData,
  removeVoiceBookmark,
  saveVoiceBookmarks,
  type VoiceBookmark,
} from "@/lib/voiceBookmarks";
import {
  addBallot,
  createPoll,
  decodePollToken,
  encodePollToken,
  loadPolls,
  parsePollToken,
  runIrv,
  savePolls,
  type RankedPoll,
} from "@/lib/rankedPolls";
import {
  SLOWMODE_PRESETS,
  addQuestion,
  getSlowmode,
  loadQa,
  loadSlowmodeSetting,
  removeQuestion,
  saveQa,
  setQuestionAnswered,
  setSlowmode,
  slowmodeWaitMs,
  sortQa,
  upvoteQuestion,
  type QaQuestion,
} from "@/lib/channelQa";

type P = { onBack: () => void; mobile?: boolean };
const box = "rounded-2xl bg-side p-4 sm:p-5";
const field = "w-full rounded-xl bg-black/25 px-3 py-2.5 text-base outline-none focus:ring-2 focus:ring-accent/60";
const smallField = "rounded-lg bg-black/25 px-2 py-1.5 text-sm outline-none focus:ring-2 focus:ring-accent/60";
const btn = "rounded-xl bg-accent px-3.5 py-2 text-sm font-semibold text-white active:opacity-80 disabled:opacity-40";
const btnGhost = "rounded-xl bg-black/25 px-3.5 py-2 text-sm font-semibold text-sub hover:text-white active:opacity-80 disabled:opacity-40";

function useUserId(): string | null {
  const [uid, setUid] = useState<string | null>(null);
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setUid(data.session?.user.id ?? null));
  }, []);
  return uid;
}

function toLocalInput(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/* ───────────────────── 11 · Scheduled messages ───────────────────── */

export function ScheduledMessages({ onBack, mobile }: P) {
  const uid = useUserId();
  const [items, setItems] = useState<ScheduledMessage[]>([]);
  const [server, setServer] = useState(false);
  const [conv, setConv] = useState("");
  const [body, setBody] = useState("");
  const [repeat, setRepeat] = useState<ScheduleRepeat>("once");
  const [when, setWhen] = useState(() => toLocalInput(Date.now() + 3600_000));
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const reload = useCallback(async () => {
    const r = await loadScheduledMessages(uid);
    setItems(r.items);
    setServer(r.server);
  }, [uid]);
  useEffect(() => {
    void reload();
  }, [reload]);
  const pending = useMemo(() => pendingMessages(items), [items]);
  const due = useMemo(() => dueMessages(items, now), [items, now]);

  const add = async () => {
    const sendAt = Date.parse(when);
    const problem = validateScheduled({ conversationId: conv, body, sendAt }, Date.now());
    if (problem) {
      toast(problem, "error");
      return;
    }
    const msg: ScheduledMessage = { id: scheduledId(), conversationId: conv.trim(), body: body.trim(), sendAt, sentAt: null, createdAt: Date.now(), repeat };
    const saved = await upsertScheduledMessage(uid, msg, server);
    setItems((prev) => [...prev.filter((m) => m.id !== msg.id && m.id !== saved.id), saved]);
    setBody("");
    toast(repeat === "once" ? "Message scheduled" : `Message scheduled — repeats ${repeat}`, "success");
  };

  const sendNow = async (m: ScheduledMessage) => {
    await sendMessage(m.conversationId, m.body);
    if (m.repeat !== "once") {
      // Recurring (v1.66.0): sending rolls the item to its next occurrence
      // instead of marking it sent, so the queue keeps the series alive.
      const next = advanceRecurring(m, Date.now());
      await upsertScheduledMessage(uid, next, server);
      setItems((prev) => prev.map((x) => (x.id === m.id ? next : x)));
      toast(`Sent — next one lands ${new Date(next.sendAt).toLocaleString()}`, "success");
      return;
    }
    const sent = { ...m, sentAt: Date.now() };
    await upsertScheduledMessage(uid, sent, server);
    setItems((prev) => prev.map((x) => (x.id === m.id ? sent : x)));
    toast("Handed to the normal send path — check the chat to confirm it landed", "success");
  };

  const cancel = async (m: ScheduledMessage) => {
    await deleteScheduledMessage(uid, m, server);
    setItems((prev) => prev.filter((x) => x.id !== m.id));
  };

  const retime = async (m: ScheduledMessage, value: string) => {
    const sendAt = Date.parse(value);
    if (!Number.isFinite(sendAt)) return;
    const next = { ...m, sendAt };
    await upsertScheduledMessage(uid, next, server);
    setItems((prev) => prev.map((x) => (x.id === m.id ? next : x)));
  };

  return (
    <AppFrame title="Scheduled Messages" Icon={CalendarClock} iconClass="text-[#00c2ff]" mobile={mobile} onBack={onBack} wide>
      <div className={box}>
        <p className="text-sm text-sub">
          {server
            ? "Synced to your account (scheduled_messages table)."
            : "On this device only until the update lands — the server table isn't live yet, so this queue lives in this browser."}{" "}
          Honest limit: Nexus has no background sender. When a message is due, this panel flags it and <b className="text-white">Send now</b> posts it through the
          normal chat send path while you're signed in — nothing sends while the app is closed.
        </p>
        <div className="mt-3 grid gap-3">
          <label className="text-sm font-semibold text-sub">
            Conversation id
            <input value={conv} onChange={(e) => setConv(e.target.value)} className={cn(field, "mt-1")} placeholder="Paste the conversation / channel id" />
          </label>
          <label className="text-sm font-semibold text-sub">
            Message
            <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} className={cn(field, "mt-1")} placeholder="What should be sent?" />
          </label>
          <label className="text-sm font-semibold text-sub">
            Send at
            <span className="mt-1 flex flex-wrap gap-2">
              <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={cn(field, "w-auto flex-1")} />
              <select value={repeat} onChange={(e) => setRepeat(e.target.value as ScheduleRepeat)} className={cn(field, "w-auto")} aria-label="Repeat">
                <option value="once">Once</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
              </select>
              <button className={btn} onClick={() => void add()}>
                <Plus className="mr-1 inline size-4" /> Schedule
              </button>
            </span>
            {repeat !== "once" && <span className="mt-1 block text-xs font-normal text-sub">Repeats {repeat} from the send time. The repeat choice is kept on this device; sending a due item rolls it to the next occurrence.</span>}
          </label>
        </div>
      </div>
      <div className={box}>
        <div className="mb-2 font-bold">
          Pending ({pending.length}){due.length > 0 && <span className="ml-2 text-sm font-semibold text-dnd">{due.length} due now</span>}
        </div>
        <div className="space-y-2">
          {pending.map((m) => {
            const isDue = m.sendAt <= now;
            return (
              <div key={m.id} className="rounded-xl bg-black/20 p-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-sub">
                  <span className="font-semibold text-white">{new Date(m.sendAt).toLocaleString()}</span>
                  <span>→ chat {m.conversationId}</span>
                  {m.repeat !== "once" && <span className="rounded-full bg-white/10 px-2 py-0.5 font-bold text-white/80">↻ {m.repeat}</span>}
                  {isDue && <span className="rounded-full bg-dnd/20 px-2 py-0.5 font-bold text-dnd">DUE</span>}
                </div>
                <p className="mt-1 whitespace-pre-wrap text-sm">{m.body}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button className={btn} onClick={() => void sendNow(m)}>
                    <Send className="mr-1 inline size-4" /> Send now
                  </button>
                  <input type="datetime-local" value={toLocalInput(m.sendAt)} onChange={(e) => void retime(m, e.target.value)} className={smallField} aria-label="Edit send time" />
                  <button className={btnGhost} onClick={() => void cancel(m)}>
                    <Trash2 className="mr-1 inline size-4" /> Cancel
                  </button>
                </div>
              </div>
            );
          })}
          {pending.length === 0 && <p className="py-3 text-center text-sm text-sub">Nothing scheduled. Compose one above.</p>}
        </div>
        {items.some((m) => m.sentAt !== null) && (
          <p className="mt-3 text-xs text-sub">{items.filter((m) => m.sentAt !== null).length} already sent from this panel.</p>
        )}
      </div>
    </AppFrame>
  );
}

/* ───────────────────── 12 · Message bookmarks ───────────────────── */

export function MessageBookmarks({ onBack, mobile }: P) {
  const [cols, setCols] = useState<BookmarkCollection[]>([]);
  const [curId, setCurId] = useState("");
  const [newName, setNewName] = useState("");
  const [link, setLink] = useState("");
  const [snippet, setSnippet] = useState("");
  useEffect(() => {
    const loaded = loadCollections();
    const all = loaded.length ? loaded : [createCollection("Saved")];
    setCols(all);
    saveCollections(all);
    setCurId(all[0].id);
  }, []);
  const cur = cols.find((c) => c.id === curId) ?? cols[0];
  const update = (next: BookmarkCollection[]) => {
    setCols(next);
    saveCollections(next);
  };
  if (!cur) return null;
  const parsed = link.trim() ? parseMessageLink(link) : null;

  const addFromLink = () => {
    if (!parsed) {
      toast("That doesn't look like a message link or id", "error");
      return;
    }
    update(addBookmark(cols, cur.id, { messageId: parsed.messageId, conversationId: parsed.conversationId, snippet }));
    setLink("");
    setSnippet("");
    toast("Bookmarked", "success");
  };

  return (
    <AppFrame title="Message Bookmarks" Icon={Bookmark} iconClass="text-[#ffd400]" mobile={mobile} onBack={onBack} wide>
      <div className={cn(box, "flex flex-wrap items-center gap-2")}>
        <span className="text-sm font-semibold text-sub">Collection</span>
        <select value={cur.id} onChange={(e) => setCurId(e.target.value)} className={cn(smallField, "min-w-0 flex-1")}>
          {cols.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.items.length})
            </option>
          ))}
        </select>
        <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New collection name" className={cn(smallField, "w-44")} />
        <button
          className={btnGhost}
          onClick={() => {
            const c = createCollection(newName || "Untitled");
            update([c, ...cols]);
            setCurId(c.id);
            setNewName("");
          }}
        >
          <Plus className="mr-1 inline size-4" /> New
        </button>
      </div>
      <div className={box}>
        <div className="flex flex-wrap items-center gap-2">
          <input value={cur.name} onChange={(e) => update(renameCollection(cols, cur.id, e.target.value))} className={cn(smallField, "min-w-32 flex-1")} aria-label="Rename collection" />
          <button
            className={btnGhost}
            onClick={() => {
              const next = deleteCollection(cols, cur.id);
              const all = next.length ? next : [createCollection("Saved")];
              update(all);
              setCurId(all[0].id);
            }}
          >
            <Trash2 className="mr-1 inline size-4" /> Delete collection
          </button>
        </div>
        <div className="mt-3 grid gap-2">
          <input value={link} onChange={(e) => setLink(e.target.value)} className={field} placeholder="Paste a message link (?msg=…), convId:messageId, or a message id" />
          <input value={snippet} onChange={(e) => setSnippet(e.target.value)} className={field} placeholder="Snippet / why you're saving it (optional)" />
          {link.trim() && (
            <p className="text-xs text-sub">
              {parsed ? `Will save message ${parsed.messageId}${parsed.conversationId ? ` in chat ${parsed.conversationId}` : ""}.` : "Couldn't read a message id from that — check the link."}
            </p>
          )}
          <div>
            <button className={btn} disabled={!parsed} onClick={addFromLink}>
              <Bookmark className="mr-1 inline size-4" /> Add bookmark
            </button>
          </div>
        </div>
        <div className="mt-3 space-y-2">
          {cur.items.map((i) => (
            <div key={i.id} className="flex items-start gap-2 rounded-xl bg-black/20 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{i.snippet || "(no snippet saved)"}</p>
                <p className="text-xs text-sub">
                  msg {i.messageId}
                  {i.conversationId ? ` · chat ${i.conversationId}` : ""} · {new Date(i.addedAt).toLocaleDateString()}
                </p>
              </div>
              <button onClick={() => update(removeBookmark(cols, cur.id, i.id))} className="grid size-8 shrink-0 place-items-center rounded-full text-sub hover:bg-black/25" aria-label="Remove bookmark">
                <Trash2 className="size-4" />
              </button>
            </div>
          ))}
          {cur.items.length === 0 && <p className="py-3 text-center text-sm text-sub">No bookmarks in this collection yet.</p>}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            className={btnGhost}
            onClick={() => void saveBlob(new Blob([collectionsToText(cols)], { type: "text/plain" }), "message-bookmarks.txt")}
          >
            Export all (.txt)
          </button>
          <button
            className={btnGhost}
            onClick={() => {
              void navigator.clipboard?.writeText(collectionsToText([cur]));
              toast("Collection copied", "success");
            }}
          >
            Copy this collection
          </button>
        </div>
        <p className="mt-2 text-xs text-sub">Collections live on this device only — there's no server table for message bookmarks yet. The snippet is what you paste/type here; Nexus doesn't fetch the message text for you.</p>
      </div>
    </AppFrame>
  );
}

/* ───────────────────── 13 · Voice bookmarks ───────────────────── */

export function VoiceBookmarks({ onBack, mobile }: P) {
  const [noteName, setNoteName] = useState("");
  const [url, setUrl] = useState("");
  const [src, setSrc] = useState("");
  const [peaks, setPeaks] = useState<number[]>([]);
  const [waveNote, setWaveNote] = useState("");
  const [marks, setMarks] = useState<VoiceBookmark[]>([]);
  const [label, setLabel] = useState("");
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const audioRef = useRef<HTMLAudioElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const key = noteName.trim() || src;

  useEffect(() => {
    setMarks(key ? loadVoiceBookmarks(key) : []);
  }, [key]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { width, height } = canvas;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#00a8fc";
    const bw = width / Math.max(1, peaks.length);
    peaks.forEach((p, i) => {
      const h = Math.max(2, p * (height - 4));
      ctx.fillRect(i * bw + 0.5, (height - h) / 2, Math.max(1, bw - 1.5), h);
    });
    if (duration > 0) {
      ctx.fillStyle = "#ffd400";
      ctx.fillRect((current / duration) * width - 1, 0, 2, height);
      ctx.fillStyle = "#ed4245";
      for (const m of marks) ctx.fillRect((m.atSec / duration) * width - 1, 0, 2, 8);
    }
  }, [peaks, current, duration, marks]);

  const decode = async (blob: Blob) => {
    try {
      const buf = await blob.arrayBuffer();
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ac = new Ctx();
      const decoded = await ac.decodeAudioData(buf);
      setPeaks(peaksFromChannelData(decoded.getChannelData(0), 96));
      setWaveNote("");
      void ac.close();
    } catch {
      setPeaks([]);
      setWaveNote("Waveform unavailable for this source (the file couldn't be decoded here — cross-origin audio often blocks it). Bookmarks still work by time.");
    }
  };

  const loadUrl = async () => {
    if (!url.trim()) return;
    setSrc(url.trim());
    if (!noteName.trim()) setNoteName(url.trim());
    try {
      const r = await fetch(url.trim());
      if (r.ok) await decode(await r.blob());
      else setWaveNote("Couldn't fetch that URL for a waveform — playback may still work below.");
    } catch {
      setWaveNote("Couldn't fetch that URL for a waveform (likely CORS) — playback may still work below.");
    }
  };

  const seekTo = (sec: number, play = true) => {
    const a = audioRef.current;
    if (!a) return;
    a.currentTime = sec;
    if (play) void a.play().catch(() => undefined);
  };

  const addMark = () => {
    const a = audioRef.current;
    if (!a || !key) return;
    const next = addVoiceBookmark(marks, a.currentTime, label);
    setMarks(next);
    saveVoiceBookmarks(key, next);
    setLabel("");
  };

  return (
    <AppFrame title="Voice Note Bookmarks" Icon={Mic} iconClass="text-[#eb459e]" mobile={mobile} onBack={onBack} wide>
      <div className={box}>
        <div className="grid gap-2 sm:grid-cols-2">
          <input value={noteName} onChange={(e) => setNoteName(e.target.value)} className={field} placeholder="Note name (bookmarks are saved under this)" />
          <span className="flex gap-2">
            <input value={url} onChange={(e) => setUrl(e.target.value)} className={field} placeholder="Audio URL…" />
            <button className={btn} onClick={() => void loadUrl()}>
              Load
            </button>
          </span>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button className={btnGhost} onClick={() => fileRef.current?.click()}>
            <Plus className="mr-1 inline size-4" /> Open audio file
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              setSrc(URL.createObjectURL(f));
              if (!noteName.trim()) setNoteName(f.name);
              void decode(f);
            }}
          />
          <span className="text-xs text-sub">Bookmarks persist on this device, keyed by the note name — rename the note and its bookmarks stay with the old name.</span>
        </div>
        {src && (
          <div className="mt-3">
            <canvas ref={canvasRef} width={720} height={72} className="w-full cursor-pointer rounded-xl bg-black/25" onClick={(e) => {
              if (!duration) return;
              const rect = (e.target as HTMLCanvasElement).getBoundingClientRect();
              seekTo(((e.clientX - rect.left) / rect.width) * duration);
            }} />
            {waveNote && <p className="mt-1 text-xs text-amber-200">{waveNote}</p>}
            <audio
              ref={audioRef}
              src={src}
              controls
              className="mt-2 w-full"
              onTimeUpdate={(e) => setCurrent((e.target as HTMLAudioElement).currentTime)}
              onLoadedMetadata={(e) => setDuration((e.target as HTMLAudioElement).duration || 0)}
            />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold tabular-nums">{formatTimestamp(current)}{duration ? ` / ${formatTimestamp(duration)}` : ""}</span>
              <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Bookmark label (e.g. the hook)" className={cn(smallField, "min-w-40 flex-1")} />
              <button className={btn} onClick={addMark}>
                <Bookmark className="mr-1 inline size-4" /> Bookmark here
              </button>
            </div>
          </div>
        )}
        {!src && <p className="mt-3 text-sm text-sub">Load an audio file or URL to see its waveform and drop bookmarks.</p>}
      </div>
      <div className={box}>
        <div className="mb-2 font-bold">Bookmarks ({marks.length})</div>
        <div className="space-y-2">
          {marks.map((m) => (
            <div key={m.id} className="flex items-center gap-2 rounded-xl bg-black/20 px-3 py-2">
              <button className="font-bold tabular-nums text-accent" onClick={() => seekTo(m.atSec)}>
                {formatTimestamp(m.atSec)}
              </button>
              <span className="min-w-0 flex-1 truncate text-sm">{m.label}</span>
              <button
                onClick={() => {
                  const next = removeVoiceBookmark(marks, m.id);
                  setMarks(next);
                  if (key) saveVoiceBookmarks(key, next);
                }}
                className="grid size-8 place-items-center rounded-full text-sub hover:bg-black/25"
                aria-label="Remove bookmark"
              >
                <Trash2 className="size-4" />
              </button>
            </div>
          ))}
          {marks.length === 0 && <p className="py-3 text-center text-sm text-sub">No bookmarks for this note yet — play it and tap “Bookmark here”.</p>}
        </div>
      </div>
    </AppFrame>
  );
}

/* ───────────────────── 14 · Ranked polls ───────────────────── */

export function RankedPolls({ onBack, mobile }: P) {
  const [polls, setPolls] = useState<RankedPoll[]>([]);
  const [curId, setCurId] = useState("");
  const [question, setQuestion] = useState("");
  const [optionsText, setOptionsText] = useState("");
  const [ranking, setRanking] = useState<string[]>([]);
  const [importText, setImportText] = useState("");
  useEffect(() => {
    const loaded = loadPolls();
    setPolls(loaded);
    if (loaded[0]) setCurId(loaded[0].id);
  }, []);
  const poll = polls.find((p) => p.id === curId) ?? polls[0];
  const update = (next: RankedPoll[]) => {
    setPolls(next);
    savePolls(next);
  };
  const result = useMemo(() => (poll ? runIrv(poll) : null), [poll]);
  const textOf = (id: string) => poll?.options.find((o) => o.id === id)?.text ?? id;

  const create = () => {
    const p = createPoll(question, optionsText.split("\n"));
    if (!p) {
      toast("Needs a question and at least 2 options (one per line)", "error");
      return;
    }
    update([p, ...polls]);
    setCurId(p.id);
    setQuestion("");
    setOptionsText("");
    setRanking([]);
  };

  const doImport = () => {
    const raw = parsePollToken(importText) ?? importText.trim();
    const p = decodePollToken(raw);
    if (!p) {
      toast("That isn't a valid [rpoll:…] code", "error");
      return;
    }
    update([p, ...polls]);
    setCurId(p.id);
    setImportText("");
    setRanking([]);
    toast("Poll imported", "success");
  };

  return (
    <AppFrame title="Ranked Polls" Icon={ListOrdered} iconClass="text-[#3ba55d]" mobile={mobile} onBack={onBack} wide>
      <div className={box}>
        <div className="grid gap-2">
          <input value={question} onChange={(e) => setQuestion(e.target.value)} className={field} placeholder="Poll question" />
          <textarea value={optionsText} onChange={(e) => setOptionsText(e.target.value)} rows={4} className={field} placeholder={"One option per line…"} />
          <div>
            <button className={btn} onClick={create}>
              <Plus className="mr-1 inline size-4" /> Create poll
            </button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <input value={importText} onChange={(e) => setImportText(e.target.value)} className={cn(smallField, "min-w-40 flex-1")} placeholder="Paste a [rpoll:…] code from chat" />
          <button className={btnGhost} onClick={doImport}>
            Import
          </button>
        </div>
      </div>
      {poll && result && (
        <>
          <div className={cn(box, "flex flex-wrap items-center gap-2")}>
            <span className="text-sm font-semibold text-sub">Poll</span>
            <select value={poll.id} onChange={(e) => { setCurId(e.target.value); setRanking([]); }} className={cn(smallField, "min-w-0 flex-1")}>
              {polls.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.question} · {p.ballots.length} ballot{p.ballots.length === 1 ? "" : "s"}
                </option>
              ))}
            </select>
            <button
              className={btnGhost}
              onClick={() => {
                const token = encodePollToken(poll);
                if (token) {
                  void navigator.clipboard?.writeText(token);
                  toast("Share code copied — paste it in any chat", "success");
                } else toast("Poll is too large to share as a code", "error");
              }}
            >
              Copy share code
            </button>
            <button
              className={btnGhost}
              onClick={() => {
                update(polls.filter((p) => p.id !== poll.id));
                setRanking([]);
              }}
            >
              <Trash2 className="mr-1 inline size-4" /> Delete
            </button>
          </div>
          <div className={box}>
            <div className="font-bold">{poll.question}</div>
            <p className="mt-1 text-sm text-sub">Tap options in your order of preference — first tap is your #1. Then submit your ballot.</p>
            <div className="mt-3 space-y-2">
              {poll.options.map((o) => {
                const rank = ranking.indexOf(o.id);
                return (
                  <button
                    key={o.id}
                    onClick={() => setRanking((r) => (r.includes(o.id) ? r.filter((x) => x !== o.id) : [...r, o.id]))}
                    className={cn("flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm", rank >= 0 ? "bg-accent/25" : "bg-black/20 hover:bg-black/30")}
                  >
                    <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-xs font-black", rank >= 0 ? "bg-accent text-white" : "bg-black/30 text-sub")}>
                      {rank >= 0 ? rank + 1 : "·"}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{o.text}</span>
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                className={btn}
                disabled={ranking.length === 0}
                onClick={() => {
                  update(polls.map((p) => (p.id === poll.id ? addBallot(p, ranking) : p)));
                  setRanking([]);
                  toast("Ballot counted", "success");
                }}
              >
                Submit ballot
              </button>
              <button className={btnGhost} onClick={() => setRanking([])}>
                Clear ranking
              </button>
            </div>
          </div>
          <div className={box}>
            <div className="font-bold">
              Result{" "}
              {result.winner ? (
                <span className="text-ok">— winner: {textOf(result.winner)}</span>
              ) : (
                <span className="text-sub">— no ballots yet</span>
              )}
            </div>
            <p className="mt-1 text-xs text-sub">Instant-runoff: each round the last-place option is eliminated and its ballots move to each voter's next choice, until one option holds a majority of live ballots.</p>
            <div className="mt-3 space-y-3">
              {result.rounds.map((r) => (
                <div key={r.round} className="rounded-xl bg-black/20 p-3">
                  <div className="text-xs font-bold uppercase tracking-wide text-sub">
                    Round {r.round} · {r.active} live ballots{r.exhausted ? ` · ${r.exhausted} exhausted` : ""}
                    {r.eliminated ? ` · eliminated: ${textOf(r.eliminated)}` : ""}
                  </div>
                  <div className="mt-2 space-y-1.5">
                    {Object.entries(r.counts)
                      .sort((a, b) => b[1] - a[1])
                      .map(([id, n]) => (
                        <div key={id} className="flex items-center gap-2 text-sm">
                          <span className="w-32 min-w-0 truncate">{textOf(id)}</span>
                          <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-black/30">
                            <div className="h-full rounded-full bg-accent" style={{ width: `${r.active ? (n / r.active) * 100 : 0}%` }} />
                          </div>
                          <span className="w-10 text-right tabular-nums">{n}</span>
                        </div>
                      ))}
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-sub">Polls and ballots live on this device; the share code carries the poll (and its current ballots) so others can import, rank and re-share it.</p>
          </div>
        </>
      )}
      {!poll && (
        <div className={box}>
          <p className="text-center text-sm text-sub">No polls yet — create one above or import a share code.</p>
        </div>
      )}
    </AppFrame>
  );
}

/* ───────────────────── 15 · Channel Q&A / slow-mode ───────────────────── */

export function ChannelQaPanel({ onBack, mobile }: P) {
  const [channelId, setChannelId] = useState("");
  const [slow, setSlowState] = useState(0);
  const [customSlow, setCustomSlow] = useState("");
  const [sinceSec, setSinceSec] = useState("3");
  const [questions, setQuestions] = useState<QaQuestion[]>([]);
  const [qText, setQText] = useState("");
  const [qAuthor, setQAuthor] = useState("");
  const ch = channelId.trim();

  useEffect(() => {
    if (!ch) {
      setQuestions([]);
      setSlowState(0);
      return;
    }
    setQuestions(loadQa(ch));
    setSlowState(loadSlowmodeSetting(ch)?.seconds ?? getSlowmode(ch));
  }, [ch]);

  const applySlow = (sec: number) => {
    if (!ch) {
      toast("Enter a channel id first", "error");
      return;
    }
    setSlowmode(ch, sec);
    setSlowState(sec);
    toast(sec === 0 ? "Slow-mode off for this channel (on this device)" : `Slow-mode set to ${sec}s (on this device)`, "success");
  };

  const waitMs = slowmodeWaitMs(Date.now() - (Number(sinceSec) || 0) * 1000, slow, Date.now());
  const sorted = useMemo(() => sortQa(questions), [questions]);
  const saveQ = (next: QaQuestion[]) => {
    setQuestions(next);
    if (ch) saveQa(ch, next);
  };

  return (
    <AppFrame title="Channel Q&A + Slow-mode" Icon={HelpCircle} iconClass="text-[#f0b232]" mobile={mobile} onBack={onBack} wide>
      <div className={box}>
        <label className="text-sm font-semibold text-sub">
          Server / channel id
          <input value={channelId} onChange={(e) => setChannelId(e.target.value)} className={cn(field, "mt-1")} placeholder="Paste the channel id this toolkit is for" />
        </label>
        <p className="mt-2 text-xs text-sub">
          Honest scope: slow-mode is saved on <b>this device</b> per channel (other chat code can read it via getSlowmode) — it is not enforced server-side, so treat it
          as host guidance, not a hard gate. The Q&A queue below is also kept on this device for the host running the session.
        </p>
      </div>
      <div className={box}>
        <div className="font-bold">Slow-mode</div>
        <div className="mt-2 flex flex-wrap gap-2">
          {SLOWMODE_PRESETS.map((p) => (
            <button key={p.label} onClick={() => applySlow(p.seconds)} className={cn("rounded-full px-3 py-1.5 text-sm font-semibold", slow === p.seconds ? "bg-accent text-white" : "bg-black/25 text-sub hover:text-white")}>
              {p.label}
            </button>
          ))}
          <span className="flex items-center gap-2">
            <input value={customSlow} onChange={(e) => setCustomSlow(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" placeholder="Custom s" className={cn(smallField, "w-24")} />
            <button className={btnGhost} onClick={() => applySlow(Number(customSlow) || 0)}>
              Set
            </button>
          </span>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-sub">Calculator — seconds since a member's last message:</span>
          <input value={sinceSec} onChange={(e) => setSinceSec(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" className={cn(smallField, "w-20")} aria-label="Seconds since last message" />
          <span className="font-semibold">
            {slow === 0 ? "Slow-mode is off — they can send." : waitMs === 0 ? "They can send now." : `They must wait ${Math.ceil(waitMs / 1000)}s more.`}
          </span>
        </div>
      </div>
      <div className={box}>
        <div className="font-bold">Q&A queue {ch ? `· ${ch}` : ""}</div>
        <div className="mt-2 flex flex-wrap gap-2">
          <input value={qText} onChange={(e) => setQText(e.target.value)} className={cn(smallField, "min-w-40 flex-1")} placeholder="Add a question (submitted or pasted in)…" />
          <input value={qAuthor} onChange={(e) => setQAuthor(e.target.value)} className={cn(smallField, "w-32")} placeholder="Asked by" />
          <button
            className={btn}
            onClick={() => {
              if (!ch) {
                toast("Enter a channel id first", "error");
                return;
              }
              const next = addQuestion(questions, ch, qText, qAuthor);
              if (next.length === questions.length) {
                toast("Write the question first", "error");
                return;
              }
              saveQ(next);
              setQText("");
            }}
          >
            <Plus className="mr-1 inline size-4" /> Add
          </button>
        </div>
        <div className="mt-3 space-y-2">
          {sorted.map((q) => (
            <div key={q.id} className={cn("flex items-start gap-2 rounded-xl px-3 py-2", q.answered ? "bg-black/10 opacity-60" : "bg-black/20")}>
              <button className="rounded-lg bg-black/25 px-2 py-1 text-xs font-bold" onClick={() => saveQ(upvoteQuestion(questions, q.id))} aria-label="Upvote">
                ▲ {q.votes}
              </button>
              <div className="min-w-0 flex-1">
                <p className="text-sm">{q.text}</p>
                <p className="text-xs text-sub">@{q.author} · {new Date(q.createdAt).toLocaleTimeString()}</p>
              </div>
              <button className={btnGhost} onClick={() => saveQ(setQuestionAnswered(questions, q.id, !q.answered))}>
                {q.answered ? "Reopen" : "Answered"}
              </button>
              <button onClick={() => saveQ(removeQuestion(questions, q.id))} className="grid size-8 place-items-center rounded-full text-sub hover:bg-black/25" aria-label="Remove question">
                <Trash2 className="size-4" />
              </button>
            </div>
          ))}
          {sorted.length === 0 && <p className="py-3 text-center text-sm text-sub">{ch ? "No questions yet for this channel." : "Enter a channel id to open its queue."}</p>}
        </div>
      </div>
    </AppFrame>
  );
}
