"use client";

import { useState } from "react";
import { useStored, uid } from "@/components/apps/pro/kit";
import { moveSong, setlistStats, setlistText, type SetSong } from "@/lib/setlist";
import { ExportBox, Row, StatRow, Tool, btn, field, ghost } from "./ui";

export function SetlistTool() {
  const [name, setName] = useStored("power.setlist.name", "Next gig");
  const [slot, setSlot] = useStored("power.setlist.slot", 45);
  const [songs, setSongs] = useStored<SetSong[]>("power.setlist.songs", [
    { id: "s1", title: "Opener", minutes: 3.5, bpm: 140, energy: 5 },
    { id: "s2", title: "New single", minutes: 3, bpm: 128, energy: 4 },
    { id: "s3", title: "Closer", minutes: 4, bpm: 150, energy: 5 },
  ]);
  const [title, setTitle] = useState("");
  const [minutes, setMinutes] = useState(3.5);
  const [bpm, setBpm] = useState("");
  const [musicalKey, setMusicalKey] = useState("");
  const [energy, setEnergy] = useState<SetSong["energy"]>(4);
  const stats = setlistStats(songs, slot);

  const add = () => {
    if (!title.trim()) return;
    setSongs([...songs, { id: uid(), title: title.trim(), minutes: minutes || 3, bpm: bpm ? Number(bpm) : undefined, musicalKey: musicalKey.trim() || undefined, energy }]);
    setTitle(""); setBpm(""); setMusicalKey("");
  };

  return (
    <Tool id="setlist" emoji="🎤" title="Gig setlist builder" blurb="Build the set, watch the clock against your slot, and get warnings for energy cliffs, tempo jumps and a weak closer. Copy-ready for the band chat.">
      <Row>
        <input value={name} onChange={(e) => setName(e.target.value)} className={`${field} min-w-40 flex-1`} aria-label="Setlist name" />
        <label className="flex items-center gap-2 text-sm text-sub">Slot (min)
          <input type="number" min={0} value={slot} onChange={(e) => setSlot(Number(e.target.value) || 0)} className="w-20 rounded-xl bg-black/25 px-3 py-2.5 text-txt" />
        </label>
      </Row>
      <StatRow stats={[["Songs", stats.count], ["Runtime", `${stats.total} min`], ["Avg energy", stats.avgEnergy], ["Over slot", stats.overBy ? `${stats.overBy} min ⚠️` : "—"]]} />
      <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-black/30" aria-hidden>
        <div className={`h-full rounded-full ${stats.overBy ? "bg-red-400" : "bg-emerald-400"}`} style={{ width: `${slot > 0 ? Math.min(100, (stats.total / slot) * 100) : 0}%` }} />
      </div>
      {stats.warnings.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {stats.warnings.map((w) => <li key={w} className="rounded-xl bg-amber-400/10 px-3 py-2 text-sm text-amber-200">⚠️ {w}</li>)}
        </ul>
      )}
      <ol className="mt-4 space-y-2">
        {songs.map((s, i) => (
          <li key={s.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-black/20 px-3 py-2 text-sm">
            <span className="font-black text-sub">{i + 1}</span>
            <span className="min-w-32 flex-1 font-medium">{s.title}</span>
            <span className="text-sub">{s.minutes} min{s.bpm ? ` · ${s.bpm} BPM` : ""}{s.musicalKey ? ` · ${s.musicalKey}` : ""}</span>
            <span aria-label={`Energy ${s.energy} of 5`} className="text-amber-300">{"▮".repeat(s.energy)}<span className="text-white/20">{"▮".repeat(5 - s.energy)}</span></span>
            <button className={ghost} onClick={() => setSongs(moveSong(songs, s.id, -1))} aria-label={`Move ${s.title} up`}>↑</button>
            <button className={ghost} onClick={() => setSongs(moveSong(songs, s.id, 1))} aria-label={`Move ${s.title} down`}>↓</button>
            <button className={ghost} onClick={() => setSongs(songs.filter((x) => x.id !== s.id))} aria-label={`Remove ${s.title}`}>✕</button>
          </li>
        ))}
        {songs.length === 0 && <li className="text-sm text-sub">No songs yet — add your opener below.</li>}
      </ol>
      <Row>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Song title…" className={`${field} mt-3 min-w-40 flex-1`} onKeyDown={(e) => { if (e.key === "Enter") add(); }} />
        <input type="number" step={0.5} min={0.5} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} className="mt-3 w-24 rounded-xl bg-black/25 px-3 py-2.5" aria-label="Minutes" />
        <input type="number" value={bpm} onChange={(e) => setBpm(e.target.value)} placeholder="BPM" className="mt-3 w-24 rounded-xl bg-black/25 px-3 py-2.5" aria-label="BPM" />
        <input value={musicalKey} onChange={(e) => setMusicalKey(e.target.value)} placeholder="Key" className="mt-3 w-20 rounded-xl bg-black/25 px-3 py-2.5" aria-label="Musical key" />
        <select value={energy} onChange={(e) => setEnergy(Number(e.target.value) as SetSong["energy"])} className="mt-3 rounded-xl bg-black/25 px-3 py-2.5" aria-label="Energy">
          {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>Energy {n}</option>)}
        </select>
        <button className={`${btn} mt-3`} disabled={!title.trim()} onClick={add}>Add song</button>
      </Row>
      <ExportBox title="Setlist (copy for the band)" text={setlistText(name, songs, slot)} />
    </Tool>
  );
}
