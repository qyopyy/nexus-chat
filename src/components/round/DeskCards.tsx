"use client";

import { useEffect, useState } from "react";
import { listReleases } from "@/lib/dist";
import { useAcetatePlayer } from "@/lib/acetatePlayer";
import {
  addJourney,
  addPlace,
  addReading,
  addShot,
  callSheet,
  catchUpText,
  chatCatchUp,
  cloudSpace,
  cueSheet,
  distanceKm,
  dropExpiryBoard,
  handoffBrief,
  linkLint,
  loadList,
  reviewAges,
  saveList,
  setList,
  termSnapshot,
  toggleReading,
  toggleShot,
  type SavedJourney,
  type SavedPlace,
  type SavedRead,
  type SavedShot,
} from "@/lib/roundDesk";

const PLACES = "nx.locator.places";
const SHOTS = "nx.snap.shots";
const READS = "nx.browser.reads";
const TRIPS = "nx.map.journeys";

function copy(text: string) {
  void navigator.clipboard?.writeText(text).catch(() => undefined);
}

function placeGuard(value: unknown): SavedPlace | null {
  const row = value as SavedPlace;
  return row && typeof row.name === "string" && Number.isFinite(row.lat) ? row : null;
}
function shotGuard(value: unknown): SavedShot | null {
  const row = value as SavedShot;
  return row && typeof row.title === "string" ? row : null;
}
function readGuard(value: unknown): SavedRead | null {
  const row = value as SavedRead;
  return row && typeof row.url === "string" ? row : null;
}
function tripGuard(value: unknown): SavedJourney | null {
  const row = value as SavedJourney;
  return row && typeof row.from === "string" && typeof row.to === "string" ? row : null;
}

export function CatchUpCard({ chats, unread }: { chats: { id: string; kind: "dm" | "group"; name: string | null; lastAt: string | null }[]; unread: Record<string, number> }) {
  const rows = chatCatchUp(chats, unread);
  if (!rows.length) return null;
  const text = catchUpText(rows);
  return (
    <section className="mx-3 mb-3 rounded-xl bg-white/5 px-3 py-2 text-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">Catch-up</h2>
        <button type="button" className="text-xs underline" onClick={() => copy(text)}>Copy</button>
      </div>
      <ul className="mt-1 space-y-1 text-sub">
        {rows.slice(0, 6).map((row) => <li key={row.id}>{row.title} — {row.unread} unread</li>)}
      </ul>
    </section>
  );
}

export function CloudSpaceCard({ files }: { files: { id: string; name: string; kind: string; bytes: number }[] }) {
  const space = cloudSpace(files);
  if (!space.files) return null;
  return (
    <section className="mt-4 rounded-2xl border border-white/10 px-4 py-3 text-sm">
      <h2 className="font-semibold">What this cloud holds</h2>
      <p className="mt-1 text-[#a39e96]">{space.files} files, {space.total.toLocaleString()} bytes counted.{space.ignored ? ` ${space.ignored} skipped because the size was missing.` : ""}</p>
      <ul className="mt-2 space-y-1">
        {space.byKind.map((kind) => <li key={kind.kind}>{kind.kind}: {kind.count} · {kind.bytes.toLocaleString()} bytes</li>)}
      </ul>
      {space.largest.length > 0 && <p className="mt-2 text-[#a39e96]">Largest: {space.largest.map((file) => file.name).join(", ")}</p>}
    </section>
  );
}

export function DropBoard({ rows, now }: { rows: { id: string; name: string; expiresAt: string; claimedAt: string | null }[]; now: number }) {
  const board = dropExpiryBoard(rows, now);
  const line = (label: string, items: { id: string; name: string }[]) => items.length ? <p key={label}>{label}: {items.map((item) => item.name).join(", ")}</p> : null;
  if (!board.within2h.length && !board.within24h.length && !board.expired.length && !board.badDate) return null;
  return (
    <section className="rounded-3xl bg-[#1C1C1E] px-5 py-4 text-sm ring-1 ring-white/[.09]">
      <h2 className="font-semibold">Expiry board</h2>
      <div className="mt-2 space-y-1 text-[#D8D8DE]">
        {line("Within 2 hours", board.within2h)}
        {line("Within 24 hours", board.within24h)}
        {line("Already expired", board.expired)}
        {board.badDate > 0 && <p>{board.badDate} without a readable expiry were left off this board.</p>}
      </div>
    </section>
  );
}

export function HandoffCard({ phones, now }: { phones: { label: string; battery: number | null; charging: boolean; lastSeen: string | null; platform?: string | null }[]; now: number }) {
  const brief = handoffBrief(phones, now);
  return (
    <section className="mt-4 rounded-3xl bg-[#1C1C1E] px-4 py-3 text-sm ring-1 ring-white/[.09]">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">Handoff</h2>
        <button type="button" className="text-xs text-[#B7A6FF]" onClick={() => copy(brief.text)}>Copy</button>
      </div>
      <p className="mt-1 text-[#8E8E93]">Names, battery, and how long since each phone reported. Coordinates are not included.</p>
      <pre className="mt-2 whitespace-pre-wrap font-sans text-white">{brief.text}</pre>
      {brief.stale > 0 && <p className="mt-2 text-[#FFB59D]">{brief.stale} {brief.stale === 1 ? "phone has" : "phones have"} not reported for 6 hours, or never reported.</p>}
    </section>
  );
}

export function ReviewAgeCard() {
  const [lines, setLines] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void listReleases(true).then((rows) => {
      const ages = reviewAges(rows.map((row) => ({ id: row.id, title: row.title, status: row.status, submittedAt: row.submitted_at })));
      setLines(ages.map((row) => row.hours == null ? `${row.title}: submitted time not recorded` : `${row.title}: ${row.hours}h in review`));
    }).catch((err: Error) => setError(err.message));
  }, []);
  return (
    <section className="rounded-2xl bg-side px-4 py-3 text-sm">
      <h2 className="font-semibold">Releases waiting for review</h2>
      {error && <p className="mt-1 text-sub">{error}</p>}
      {lines && lines.length === 0 && <p className="mt-1 text-sub">None are in review.</p>}
      <ul className="mt-2 space-y-1">{lines?.map((line) => <li key={line}>{line}</li>)}</ul>
    </section>
  );
}

export function SetListCard() {
  const queue = useAcetatePlayer((state) => state.queue);
  const sheet = setList(queue.map((item) => ({ title: item.title, artist: item.artist, durationSec: item.duration })));
  if (!queue.length) return null;
  return (
    <section className="mb-4 rounded-2xl px-4 py-3 text-sm" style={{ background: "var(--ac-card, #17140f)" }}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">Set list</h2>
        <button type="button" className="text-xs underline" onClick={() => copy(sheet.text)}>Copy</button>
      </div>
      <p className="mt-1 opacity-70">{Math.floor(sheet.knownSeconds / 60)} min from tracks that have a length.{sheet.missingLength ? ` ${sheet.missingLength} without a length.` : ""}</p>
      <pre className="mt-2 whitespace-pre-wrap font-sans">{sheet.text}</pre>
    </section>
  );
}

export function CueSheetCard({ projects }: { projects: { title: string; trackCount: number; updatedAt: string; visibility: string }[] }) {
  const text = cueSheet(projects);
  if (!projects.length) return null;
  return (
    <section className="mb-4 rounded-2xl border border-[#c4a574]/30 px-4 py-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold text-[#c4a574]">Cue sheet</h2>
        <button type="button" className="text-xs text-[#c4a574]" onClick={() => copy(text)}>Copy</button>
      </div>
      <pre className="mt-2 whitespace-pre-wrap font-sans text-[#cfc8ba]">{text}</pre>
    </section>
  );
}

export function ShotListCard() {
  const [shots, setShots] = useState<SavedShot[]>([]);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [ratio, setRatio] = useState("4:5");
  useEffect(() => setShots(loadList(SHOTS, shotGuard)), []);
  const save = (next: SavedShot[]) => {
    setShots(next);
    saveList(SHOTS, next);
  };
  return (
    <section className="rounded-2xl bg-white/5 p-3">
      <h2 className="text-xs font-bold tracking-wide text-white/60">SHOT LIST</h2>
      <p className="mt-1 text-xs text-white/50">Plan a shot on this phone. It stays on the device.</p>
      <div className="mt-2 flex gap-2">
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Shot" className="min-w-0 flex-1 rounded-lg bg-black/40 px-2 py-1" />
        <select value={ratio} onChange={(e) => setRatio(e.target.value)} className="rounded-lg bg-black/40 px-2 py-1" aria-label="Ratio">
          {["1:1", "4:5", "9:16", "16:9"].map((item) => <option key={item}>{item}</option>)}
        </select>
      </div>
      <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note" className="mt-2 w-full rounded-lg bg-black/40 px-2 py-1" />
      <button type="button" className="mt-2 text-xs font-semibold text-[#7ee0c6]" onClick={() => { const next = addShot(shots, { title, note, ratio }); if (next !== shots) { save(next); setTitle(""); setNote(""); } }}>Add shot</button>
      <ul className="mt-2 space-y-1">
        {shots.map((shot) => (
          <li key={shot.id}>
            <button type="button" className={`text-left ${shot.done ? "text-white/40 line-through" : ""}`} onClick={() => save(toggleShot(shots, shot.id))}>{shot.ratio} · {shot.title}{shot.note ? ` — ${shot.note}` : ""}</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function LinkLintCard({ links }: { links: { url: string; label?: string | null; start?: string | null; end?: string | null }[] }) {
  const issues = linkLint(links);
  if (!links.length) return null;
  return (
    <section className="mb-3 rounded-xl bg-black/25 px-3 py-2 text-sm">
      <h3 className="font-semibold text-white/80">Link check</h3>
      {issues.length === 0 ? <p className="mt-1 text-white/50">Every button has a label and an https URL, and none end before they start.</p> : (
        <ul className="mt-1 space-y-1 text-white/70">{issues.map((issue) => <li key={issue.message}>{issue.level === "required" ? "Fix" : "Look"} · {issue.message}</li>)}</ul>
      )}
    </section>
  );
}

export function ReadingShelf({ current }: { current: { title: string; url: string; words: number } | null }) {
  const [rows, setRows] = useState<SavedRead[]>([]);
  useEffect(() => setRows(loadList(READS, readGuard)), []);
  const save = (next: SavedRead[]) => {
    setRows(next);
    saveList(READS, next);
  };
  return (
    <section className="mt-8 w-full">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-xs font-bold tracking-wide text-white/45 uppercase">Reading shelf</h2>
        {current && <button type="button" className="text-xs text-[#7ee0c6]" onClick={() => save(addReading(rows, current, Date.now()))}>Save this article</button>}
      </div>
      {rows.length === 0 ? <p className="text-sm text-white/40">Open reading mode, then save the article. Minutes come from its word count.</p> : (
        <ul className="space-y-1">
          {rows.map((row) => (
            <li key={row.id} className="flex items-center gap-2 text-sm">
              <button type="button" className={row.read ? "text-white/40 line-through" : "text-left"} onClick={() => save(toggleReading(rows, row.id))}>{row.title}</button>
              <span className="text-white/40">{row.words > 0 ? `${row.minutes} min` : "length unknown"}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function CallSheetCard({ recents }: { recents: { name: string; at: number; dir: "in" | "out"; video?: boolean }[] }) {
  const sheet = callSheet(recents);
  if (!recents.length) return null;
  return (
    <section className="px-4 pb-2 text-xs text-white/70">
      <div className="flex items-center justify-between">
        <span>On this device</span>
        <button type="button" className="underline" onClick={() => copy(sheet.text)}>Copy</button>
      </div>
      <pre className="mt-1 whitespace-pre-wrap font-sans">{sheet.text}</pre>
    </section>
  );
}

export function TermCard({ subjects, homework, today }: { subjects: { subject: string; average: number | null; marks: number }[]; homework: { subject: string; due: string; text: string }[]; today: string }) {
  const snap = termSnapshot(subjects, homework, today);
  return (
    <section className="rounded-2xl border border-[var(--k-line)] bg-[var(--k-surface)] p-4">
      <h2 className="text-sm font-semibold">This term, from your marks</h2>
      <p className="mt-1 text-sm">{snap.weakest ? `${snap.weakest.subject} is the lowest average at ${snap.weakest.average?.toFixed(2)} from ${snap.weakest.marks} marks.` : "No numbered marks in this period."}</p>
      {snap.strongest && snap.strongest.subject !== snap.weakest?.subject && <p className="text-sm">{snap.strongest.subject} is the highest at {snap.strongest.average?.toFixed(2)}.</p>}
      <p className="mt-1 text-sm">{snap.overdue} homework {snap.overdue === 1 ? "item is" : "items are"} past the due date. {snap.due.length ? `Next: ${snap.due.map((item) => `${item.subject} ${item.due}`).join(", ")}.` : "Nothing else is dated ahead."}</p>
    </section>
  );
}

export function PlaceBook({ here }: { here: { lat: number; lng: number } | null }) {
  const [places, setPlaces] = useState<SavedPlace[]>([]);
  const [name, setName] = useState("");
  useEffect(() => setPlaces(loadList(PLACES, placeGuard)), []);
  const save = (next: SavedPlace[]) => {
    setPlaces(next);
    saveList(PLACES, next);
  };
  return (
    <section className="mt-4 rounded-2xl bg-[#141414] px-4 py-3 text-sm">
      <h2 className="font-semibold">Places on this device</h2>
      <p className="mt-1 text-[#a39e96]">Name the spot this phone is sharing. It is stored here, not sent as someone else's location, and it is not Find My.</p>
      <div className="mt-2 flex gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" className="min-w-0 flex-1 rounded-xl bg-black/40 px-3 py-2" />
        <button type="button" className="rounded-xl bg-[#7ee0c6] px-3 py-2 font-semibold text-black" disabled={!here} onClick={() => { if (!here) return; const next = addPlace(places, { name, ...here }, Date.now()); if (next !== places) { save(next); setName(""); } }}>Save here</button>
      </div>
      {!here && <p className="mt-2 text-[#a39e96]">Turn on sharing for this device before saving a place.</p>}
      <ul className="mt-2 space-y-1">
        {places.map((place) => {
          const km = here ? distanceKm(here, place) : null;
          return <li key={place.id}>{place.name}{km == null ? "" : ` · ${km} km from this device`}</li>;
        })}
      </ul>
    </section>
  );
}

export function loadJourneys() {
  return loadList(TRIPS, tripGuard);
}

export function rememberJourney(journey: { from: string; to: string; minutes: number | null }) {
  const next = addJourney(loadJourneys(), journey, Date.now());
  saveList(TRIPS, next);
  return next;
}
