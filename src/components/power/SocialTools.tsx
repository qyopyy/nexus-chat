"use client";

import { useEffect, useMemo, useState } from "react";
import { useStored, uid } from "@/components/apps/pro/kit";
import { saveBlob } from "@/lib/saveFile";
import {
  MOODS, MOOD_DURATIONS, POLL_TEMPLATES, addScheduled, birthdayLabel, createScheduled, dueMessages,
  guestbookStats, loadGuestbook, loadScheduled, moodActive, moodLabel, pollFromTemplate, saveGuestbook,
  saveScheduled, scheduledLabel, sortBirthdays, sortGuestbook, sortScheduled, validateEntry, validatePoll, zodiac,
  type Birthday, type GuestbookEntry, type MoodStatus, type ScheduledMessage,
} from "@/lib/nightlySocial";
import { STATUS_META, dataExportManifest, formatBytes, overallStatus, statusWidgetText, type StatusState } from "@/lib/nightlyAdmin";
import { ExportBox, Row, StatRow, Tool, btn, field, ghost, label } from "./ui";

// ── Scheduled messages ──────────────────────────────────────────────────────
export function ScheduledTool() {
  const [list, setList] = useState<ScheduledMessage[]>(() => loadScheduled());
  const [chatLabel, setChatLabel] = useState("");
  const [text, setText] = useState("");
  const [when, setWhen] = useState("");
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  const due = dueMessages(list, now);
  const update = (l: ScheduledMessage[]) => { const s = sortScheduled(l); setList(s); saveScheduled(s); };
  const add = () => {
    const sendAt = when ? new Date(when).getTime() : NaN;
    if (!chatLabel.trim() || !text.trim()) { setError("Add a chat name and the message text."); return; }
    if (!Number.isFinite(sendAt) || sendAt <= Date.now()) { setError("Pick a time in the future."); return; }
    const r = addScheduled(list, createScheduled({ chatId: chatLabel.trim().toLowerCase().replace(/\s+/g, "-"), chatLabel: chatLabel.trim(), text: text.trim(), sendAt }));
    if (r.error) { setError(r.error); return; }
    setError(""); setText(""); setWhen(""); update(r.list);
  };
  return (
    <Tool id="scheduled" emoji="⏰" title="Scheduled messages" blurb="Queue messages on this device and get them ready to send at the right moment. Due messages surface here with a one-tap copy — nothing sends without you.">
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="block"><span className={label}>Chat / channel</span><input className={field} value={chatLabel} onChange={(e) => setChatLabel(e.target.value)} placeholder="e.g. Audia Music" /></label>
        <label className="block sm:col-span-2"><span className={label}>Message</span><input className={field} value={text} onChange={(e) => setText(e.target.value)} placeholder="Release drops at midnight 🎄" /></label>
        <label className="block"><span className={label}>Send at</span><input type="datetime-local" className={field} value={when} onChange={(e) => setWhen(e.target.value)} /></label>
        <div className="flex items-end"><button className={btn} onClick={add}>Schedule</button></div>
      </div>
      {error && <p className="text-sm text-red-400">{error}</p>}
      {due.length > 0 && <p className="rounded-xl bg-amber-500/15 px-3 py-2 text-sm font-semibold text-amber-300">⏰ {due.length} message{due.length > 1 ? "s" : ""} due — copy and send {due.length > 1 ? "them" : "it"} in the chat.</p>}
      <ul className="space-y-2">
        {list.map((m) => (
          <li key={m.id} className="flex items-center gap-2 rounded-xl bg-black/25 px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm"><b>{m.chatLabel}</b> · <span className="text-sub">{scheduledLabel(m.sendAt, now)}</span></div>
              <div className="truncate text-sm text-sub">{m.text}</div>
            </div>
            <button className={ghost} onClick={() => void navigator.clipboard?.writeText(m.text)}>Copy</button>
            <button className={ghost} onClick={() => update(list.filter((x) => x.id !== m.id))}>Done</button>
          </li>
        ))}
        {list.length === 0 && <li className="text-sm text-sub">Nothing scheduled yet.</li>}
      </ul>
    </Tool>
  );
}

// ── Profile guestbook ───────────────────────────────────────────────────────
export function GuestbookTool() {
  const [entries, setEntries] = useState<GuestbookEntry[]>(() => loadGuestbook());
  const [author, setAuthor] = useStored("social.guestbook.name", "");
  const [text, setText] = useState("");
  const [emoji, setEmoji] = useState("🎄");
  const [error, setError] = useState("");
  const stats = guestbookStats(entries);
  const sign = () => {
    const v = validateEntry(text);
    if (!v.ok) { setError(v.error ?? "Invalid entry"); return; }
    if (!author.trim()) { setError("Add your name first."); return; }
    const next = sortGuestbook([{ id: uid(), author: author.trim(), text: text.trim(), emoji, at: Date.now() }, ...entries]);
    setEntries(next); saveGuestbook(next); setText(""); setError("");
  };
  return (
    <Tool id="guestbook" emoji="📖" title="Profile guestbook" blurb="A guestbook for your profile — friends sign it with a note and an emoji. Entries live on this device; copy the book to share it anywhere.">
      <Row>
        <input className={`${field} max-w-44`} value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="Your name" aria-label="Your name" />
        <select className={`${field} max-w-24`} value={emoji} onChange={(e) => setEmoji(e.target.value)} aria-label="Emoji">{["🎄", "🔥", "🎧", "💜", "⭐", "🚀", "🎁", "❄️"].map((e) => <option key={e}>{e}</option>)}</select>
        <input className={`${field} min-w-52 flex-1`} value={text} maxLength={200} onChange={(e) => setText(e.target.value)} placeholder="Sign the guestbook…" aria-label="Guestbook entry" />
        <button className={btn} onClick={sign}>Sign</button>
      </Row>
      {error && <p className="text-sm text-red-400">{error}</p>}
      <StatRow stats={[["Entries", stats.count], ["Guests", stats.uniqueAuthors], ["Latest", stats.lastAt ? new Date(stats.lastAt).toLocaleDateString() : "—"], ["Chars left", 200 - text.length]]} />
      <ul className="mt-3 space-y-2">
        {entries.slice(0, 12).map((e) => (
          <li key={e.id} className="rounded-xl bg-black/25 px-3 py-2.5 text-sm"><span className="mr-1">{e.emoji}</span> <b>{e.author}</b> <span className="text-sub">· {new Date(e.at).toLocaleString()}</span><div>{e.text}</div></li>
        ))}
        {entries.length === 0 && <li className="text-sm text-sub">No signatures yet — be the first.</li>}
      </ul>
      {entries.length > 0 && <ExportBox title="Guestbook (copy-ready)" text={entries.map((e) => `${e.emoji} ${e.author}: ${e.text}`).join("\n")} />}
    </Tool>
  );
}

// ── Mood status ─────────────────────────────────────────────────────────────
export function MoodTool() {
  const [mood, setMood] = useStored<MoodStatus | null>("social.mood", null);
  const [note, setNote] = useState("");
  const [durationId, setDurationId] = useState("4h");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  const set = (moodId: string) => {
    const d = MOOD_DURATIONS.find((x) => x.id === durationId);
    setMood({ moodId, note: note.trim(), expiresAt: d?.ms ? Date.now() + d.ms : null });
  };
  return (
    <Tool id="mood" emoji="🌈" title="Mood status" blurb="Set a mood with a short note and an expiry — it shows here and clears itself when time runs out.">
      {moodActive(mood, now) && mood && (
        <p className="mb-3 rounded-xl bg-black/25 px-3 py-2.5 text-sm font-semibold" style={{ borderLeft: `4px solid ${MOODS.find((m) => m.id === mood.moodId)?.color ?? "#888"}` }}>
          Current: {moodLabel(mood, now)} <button className="ml-2 text-sub underline" onClick={() => setMood(null)}>Clear</button>
        </p>
      )}
      <Row>
        <input className={`${field} min-w-52 flex-1`} value={note} maxLength={60} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional) — e.g. finishing the mix" aria-label="Mood note" />
        <select className={`${field} max-w-44`} value={durationId} onChange={(e) => setDurationId(e.target.value)} aria-label="Duration">{MOOD_DURATIONS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select>
      </Row>
      <div className="mt-3 flex flex-wrap gap-2">
        {MOODS.map((m) => (
          <button key={m.id} onClick={() => set(m.id)} className="rounded-full px-3 py-2 text-sm font-semibold text-white active:opacity-80" style={{ background: m.color }}>{m.emoji} {m.label}</button>
        ))}
      </div>
    </Tool>
  );
}

// ── Poll templates ──────────────────────────────────────────────────────────
export function PollTemplatesTool() {
  const [templateId, setTemplateId] = useState(POLL_TEMPLATES[0].id);
  const [question, setQuestion] = useState(POLL_TEMPLATES[0].question);
  const [options, setOptions] = useState<string[]>(POLL_TEMPLATES[0].options);
  const [multi, setMulti] = useState(POLL_TEMPLATES[0].multi);
  const pick = (id: string) => {
    const d = pollFromTemplate(id);
    if (!d) return;
    setTemplateId(id); setQuestion(d.question); setOptions(d.options); setMulti(d.multi);
  };
  const v = validatePoll(question, options);
  const text = `📊 ${question}\n${options.map((o, i) => `${i + 1}. ${o}`).join("\n")}${multi ? "\n(Multiple answers allowed)" : ""}`;
  return (
    <Tool id="polls" emoji="📊" title="Poll templates" blurb="Start from a proven poll, tweak the question and options, then copy it into any chat as a ready-to-post poll.">
      <Row>{POLL_TEMPLATES.map((t) => <button key={t.id} className={templateId === t.id ? btn : ghost} onClick={() => pick(t.id)}>{t.name}</button>)}</Row>
      <label className="mt-3 block"><span className={label}>Question</span><input className={field} value={question} onChange={(e) => setQuestion(e.target.value)} /></label>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {options.map((o, i) => (
          <input key={i} className={field} value={o} aria-label={`Option ${i + 1}`} onChange={(e) => setOptions(options.map((x, j) => j === i ? e.target.value : x))} />
        ))}
      </div>
      <Row>
        <button className={ghost} disabled={options.length >= 10} onClick={() => setOptions([...options, ""])}>+ Option</button>
        <button className={ghost} disabled={options.length <= 2} onClick={() => setOptions(options.slice(0, -1))}>− Option</button>
        <label className="flex items-center gap-2 text-sm text-sub"><input type="checkbox" checked={multi} onChange={(e) => setMulti(e.target.checked)} /> Multiple answers</label>
      </Row>
      {!v.ok && <p className="text-sm text-red-400">{v.error}</p>}
      {v.ok && <ExportBox title="Poll (copy-ready)" text={text} />}
    </Tool>
  );
}

// ── Birthday calendar ───────────────────────────────────────────────────────
export function BirthdaysTool() {
  const [list, setList] = useStored<Birthday[]>("social.birthdays", []);
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [withYear, setWithYear] = useState(true);
  const now = useMemo(() => new Date(), []);
  const sorted = useMemo(() => sortBirthdays(list, now), [list, now]);
  const add = () => {
    if (!name.trim() || !date) return;
    const d = new Date(`${date}T12:00:00`);
    if (Number.isNaN(d.getTime())) return;
    setList([...list, { id: uid(), name: name.trim(), month: d.getMonth() + 1, day: d.getDate(), year: withYear ? d.getFullYear() : undefined }]);
    setName(""); setDate("");
  };
  return (
    <Tool id="birthdays" emoji="🎂" title="Birthday calendar" blurb="Never miss a birthday: days-until countdown, the age they turn and their zodiac sign, sorted by what's next.">
      <Row>
        <input className={`${field} max-w-52`} value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" aria-label="Name" />
        <input type="date" className={`${field} max-w-52`} value={date} onChange={(e) => setDate(e.target.value)} aria-label="Birthday date" />
        <label className="flex items-center gap-2 text-sm text-sub"><input type="checkbox" checked={withYear} onChange={(e) => setWithYear(e.target.checked)} /> Has birth year</label>
        <button className={btn} onClick={add}>Add</button>
      </Row>
      <ul className="mt-3 space-y-2">
        {sorted.map((b) => (
          <li key={b.id} className="flex items-center gap-2 rounded-xl bg-black/25 px-3 py-2.5 text-sm">
            <span className="flex-1"><b>{b.name}</b> <span className="text-sub">· {b.day}/{b.month}{b.year ? `/${b.year}` : ""} · {zodiac(b.month, b.day)} · {birthdayLabel(b, now)}</span></span>
            <button className={ghost} onClick={() => setList(list.filter((x) => x.id !== b.id))}>Remove</button>
          </li>
        ))}
        {sorted.length === 0 && <li className="text-sm text-sub">No birthdays saved yet.</li>}
      </ul>
    </Tool>
  );
}

// ── Status widget ───────────────────────────────────────────────────────────
const DEFAULT_SERVICES: { name: string; state: StatusState }[] = [
  { name: "Nexus Chat", state: "operational" }, { name: "Music & Acetate", state: "operational" },
  { name: "Games", state: "operational" }, { name: "Uploads & Vault", state: "operational" },
];
const STATES = Object.keys(STATUS_META) as StatusState[];
export function StatusWidgetTool() {
  const [services, setServices] = useStored("social.status.services", DEFAULT_SERVICES);
  const overall = overallStatus(services);
  const text = statusWidgetText(services, new Date().toLocaleString());
  return (
    <Tool id="statuswidget" emoji="🟢" title="Status widget" blurb="Build a copy-ready status block for your server, page or bio — set each service, the overall status works itself out.">
      <div className="space-y-2">
        {services.map((s, i) => (
          <div key={i} className="flex items-center gap-2">
            <input className={`${field} flex-1`} value={s.name} aria-label="Service name" onChange={(e) => setServices(services.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} />
            <select className={`${field} max-w-44`} value={s.state} aria-label="Service state" onChange={(e) => setServices(services.map((x, j) => j === i ? { ...x, state: e.target.value as StatusState } : x))}>
              {STATES.map((st) => <option key={st} value={st}>{STATUS_META[st].emoji} {STATUS_META[st].label}</option>)}
            </select>
          </div>
        ))}
      </div>
      <p className="mt-2 text-sm">Overall: <b>{STATUS_META[overall].emoji} {STATUS_META[overall].label}</b></p>
      <ExportBox title="Status block (copy-ready)" text={text} />
    </Tool>
  );
}

// ── My-data export ──────────────────────────────────────────────────────────
export function DataExportTool() {
  const [manifest, setManifest] = useState<ReturnType<typeof dataExportManifest> | null>(null);
  const scan = () => {
    const entries: { key: string; bytes: number }[] = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k) entries.push({ key: k, bytes: (localStorage.getItem(k) ?? "").length });
      }
    } catch { /* private mode */ }
    setManifest(dataExportManifest(entries));
  };
  const download = () => {
    const dump: Record<string, unknown> = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        try { dump[k] = JSON.parse(localStorage.getItem(k) ?? "null"); } catch { dump[k] = localStorage.getItem(k); }
      }
    } catch { /* ignore */ }
    void saveBlob(new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), data: dump }, null, 2)], { type: "application/json" }), "nexus-my-data.json");
  };
  return (
    <Tool id="dataexport" emoji="💾" title="My data export" blurb="See everything Nexus keeps on this device and download it all as one JSON file. Your data never leaves the device except in the file you save.">
      <Row>
        <button className={btn} onClick={scan}>Scan my data</button>
        <button className={ghost} onClick={download}>Download JSON export</button>
      </Row>
      {manifest && (
        <>
          <StatRow stats={[["Stores", manifest.files.length], ["Total size", formatBytes(manifest.totalBytes)], ["Biggest", manifest.files[0]?.label ?? "—"], ["Format", "JSON"]]} />
          <ExportBox title="Data manifest" text={manifest.text} />
        </>
      )}
    </Tool>
  );
}
