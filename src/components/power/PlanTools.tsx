"use client";

import { useMemo, useState } from "react";
import { useStored, uid } from "@/components/apps/pro/kit";
import {
  EVENT_CHECKLIST, KANBAN_COLUMNS, PACK_TEMPLATES, agendaPlan, dueCards, eventStats, gradeCard, kanbanStats,
  meetingNotesText, moveCard, packStats, parseDeck, sortCards,
  type ActionItem, type AgendaItem, type Flashcard, type Guest, type KanbanCard, type PackItem,
} from "@/lib/powerPlan";
import { ExportBox, Row, StatRow, Tool, btn, field, ghost, label } from "./ui";

export function KanbanTool() {
  const [cards, setCards] = useStored<KanbanCard[]>("power.kanban", [
    { id: "seed1", title: "Plan the next release", column: "todo", priority: 3 },
    { id: "seed2", title: "Mix the new track", column: "doing", priority: 2 },
  ]);
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<1 | 2 | 3>(2);
  const [due, setDue] = useState("");
  const stats = kanbanStats(cards);
  return (
    <Tool id="kanban" emoji="🗂️" title="Kanban board" blurb="Plan releases, shows and projects in four columns. Priorities, due dates, overdue flags and a WIP warning — saved on this device.">
      <Row>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="New card…" className={`${field} min-w-48 flex-1`} onKeyDown={(e) => { if (e.key === "Enter" && title.trim()) { setCards([...cards, { id: uid(), title: title.trim(), column: "todo", priority, due: due || undefined }]); setTitle(""); } }} />
        <select value={priority} onChange={(e) => setPriority(Number(e.target.value) as 1 | 2 | 3)} className="rounded-xl bg-black/25 px-3 py-2.5" aria-label="Priority">
          <option value={3}>High</option><option value={2}>Normal</option><option value={1}>Low</option>
        </select>
        <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className="rounded-xl bg-black/25 px-3 py-2.5" aria-label="Due date" />
        <button className={btn} disabled={!title.trim()} onClick={() => { setCards([...cards, { id: uid(), title: title.trim(), column: "todo", priority, due: due || undefined }]); setTitle(""); }}>Add</button>
      </Row>
      <StatRow stats={[["Cards", stats.total], ["Done", `${stats.donePct}%`], ["Overdue", stats.overdue], ["Doing", stats.wipWarn ? `${stats.byColumn.doing} ⚠️ WIP` : stats.byColumn.doing]]} />
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {KANBAN_COLUMNS.map((col) => (
          <div key={col.id} className="rounded-xl bg-black/20 p-2">
            <div className="px-1 pb-2 text-xs font-bold uppercase tracking-wide text-sub">{col.label} · {stats.byColumn[col.id]}</div>
            <div className="space-y-2">
              {sortCards(cards.filter((c) => c.column === col.id)).map((c) => (
                <div key={c.id} className="rounded-xl bg-side p-2.5 text-sm">
                  <div className="font-medium">{c.priority === 3 ? "🔴 " : c.priority === 1 ? "🔵 " : ""}{c.title}</div>
                  {c.due && <div className="mt-0.5 text-xs text-sub">Due {c.due}</div>}
                  <div className="mt-2 flex gap-1">
                    <button className={ghost} onClick={() => setCards(moveCard(cards, c.id, -1))} aria-label="Move left">←</button>
                    <button className={ghost} onClick={() => setCards(moveCard(cards, c.id, 1))} aria-label="Move right">→</button>
                    <button className={ghost} onClick={() => setCards(cards.filter((x) => x.id !== c.id))} aria-label="Delete card">✕</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Tool>
  );
}

export function MeetingTool() {
  const [title, setTitle] = useStored("power.meeting.title", "Release sync");
  const [start, setStart] = useStored("power.meeting.start", "18:00");
  const [items, setItems] = useStored<AgendaItem[]>("power.meeting.items", [{ id: "a", title: "Wins & blockers", minutes: 10 }, { id: "b", title: "Next release", minutes: 20, owner: "Martin" }]);
  const [actions, setActions] = useStored<ActionItem[]>("power.meeting.actions", []);
  const [newItem, setNewItem] = useState("");
  const [newAction, setNewAction] = useState("");
  const plan = agendaPlan(items, start);
  return (
    <Tool id="meeting" emoji="🧭" title="Meeting agenda & actions" blurb="Time-boxed agenda with clock times per item, plus action items you can copy straight into a chat.">
      <Row>
        <input value={title} onChange={(e) => setTitle(e.target.value)} className={`${field} min-w-40 flex-1`} aria-label="Meeting title" />
        <input type="time" value={start} onChange={(e) => setStart(e.target.value)} className="rounded-xl bg-black/25 px-3 py-2.5" aria-label="Start time" />
      </Row>
      <StatRow stats={[["Items", items.length], ["Total", `${plan.totalMinutes} min`], ["Ends", plan.endsAt], ["Open actions", actions.filter((a) => !a.done).length]]} />
      <ul className="mt-3 space-y-2">
        {plan.rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-black/20 px-3 py-2 text-sm">
            <span className="font-mono text-sub">{r.start}–{r.end}</span><span className="flex-1 font-medium">{r.title}</span>
            <input type="number" min={1} value={r.minutes} aria-label="Minutes" className="w-20 rounded-lg bg-black/25 px-2 py-1" onChange={(e) => setItems(items.map((i) => i.id === r.id ? { ...i, minutes: Number(e.target.value) || 5 } : i))} />
            <button className={ghost} onClick={() => setItems(items.filter((i) => i.id !== r.id))}>✕</button>
          </li>
        ))}
      </ul>
      <Row><input value={newItem} onChange={(e) => setNewItem(e.target.value)} placeholder="Agenda item…" className={`${field} mt-2 min-w-40 flex-1`} /><button className={`${btn} mt-2`} disabled={!newItem.trim()} onClick={() => { setItems([...items, { id: uid(), title: newItem.trim(), minutes: 10 }]); setNewItem(""); }}>Add item</button></Row>
      <ul className="mt-3 space-y-2">
        {actions.map((a) => (
          <li key={a.id} className="flex items-center gap-2 rounded-xl bg-black/20 px-3 py-2 text-sm">
            <input type="checkbox" checked={a.done} onChange={() => setActions(actions.map((x) => x.id === a.id ? { ...x, done: !x.done } : x))} />
            <span className={`flex-1 ${a.done ? "line-through opacity-60" : ""}`}>{a.text}</span>
            <input value={a.owner} placeholder="Owner" aria-label="Owner" className="w-28 rounded-lg bg-black/25 px-2 py-1" onChange={(e) => setActions(actions.map((x) => x.id === a.id ? { ...x, owner: e.target.value } : x))} />
            <button className={ghost} onClick={() => setActions(actions.filter((x) => x.id !== a.id))}>✕</button>
          </li>
        ))}
      </ul>
      <Row><input value={newAction} onChange={(e) => setNewAction(e.target.value)} placeholder="Action item…" className={`${field} mt-2 min-w-40 flex-1`} /><button className={`${btn} mt-2`} disabled={!newAction.trim()} onClick={() => { setActions([...actions, { id: uid(), text: newAction.trim(), owner: "", done: false }]); setNewAction(""); }}>Add action</button></Row>
      <ExportBox title="Copy-ready notes" text={meetingNotesText(title, items, actions, start)} />
    </Tool>
  );
}

export function EventTool() {
  const [name, setName] = useStored("power.event.name", "Nexus listening party");
  const [capacity, setCapacity] = useStored("power.event.capacity", 50);
  const [budget, setBudget] = useStored("power.event.budget", 300);
  const [guests, setGuests] = useStored<Guest[]>("power.event.guests", []);
  const [checks, setChecks] = useStored<string[]>("power.event.checks", []);
  const [guest, setGuest] = useState("");
  const s = eventStats(guests, capacity, budget);
  return (
    <Tool id="event" emoji="🎟️" title="Event planner & RSVP" blurb="Guest list with plus-ones, capacity and budget-per-guest, plus a show-day checklist.">
      <Row>
        <input value={name} onChange={(e) => setName(e.target.value)} className={`${field} min-w-40 flex-1`} aria-label="Event name" />
        <label className="text-xs text-sub">Capacity<input type="number" value={capacity} onChange={(e) => setCapacity(Number(e.target.value) || 0)} className="mt-1 block w-24 rounded-xl bg-black/25 px-3 py-2" /></label>
        <label className="text-xs text-sub">Budget €<input type="number" value={budget} onChange={(e) => setBudget(Number(e.target.value) || 0)} className="mt-1 block w-24 rounded-xl bg-black/25 px-3 py-2" /></label>
      </Row>
      <StatRow stats={[["Confirmed", s.confirmed], ["Maybe", s.maybe], ["Spots left", s.spotsLeft ?? "∞"], ["€ / guest", s.perGuest ?? "—"]]} />
      {s.overCapacity && <p className="mt-2 rounded-xl bg-red-500/15 px-3 py-2 text-sm text-red-300">⚠️ Over capacity by {Math.abs(s.spotsLeft ?? 0)} — trim the list or raise capacity.</p>}
      <Row><input value={guest} onChange={(e) => setGuest(e.target.value)} placeholder="Guest name…" className={`${field} mt-3 min-w-40 flex-1`} /><button className={`${btn} mt-3`} disabled={!guest.trim()} onClick={() => { setGuests([...guests, { id: uid(), name: guest.trim(), status: "invited", plusOnes: 0 }]); setGuest(""); }}>Invite</button></Row>
      <ul className="mt-3 space-y-2">
        {guests.map((g) => (
          <li key={g.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-black/20 px-3 py-2 text-sm">
            <span className="min-w-28 flex-1 font-medium">{g.name}</span>
            <select value={g.status} aria-label="RSVP status" className="rounded-lg bg-black/25 px-2 py-1.5" onChange={(e) => setGuests(guests.map((x) => x.id === g.id ? { ...x, status: e.target.value as Guest["status"] } : x))}>
              <option value="invited">Invited</option><option value="yes">Yes</option><option value="maybe">Maybe</option><option value="no">No</option>
            </select>
            <label className="text-xs text-sub">+<input type="number" min={0} max={9} value={g.plusOnes} aria-label="Plus ones" className="ml-1 w-14 rounded-lg bg-black/25 px-2 py-1.5" onChange={(e) => setGuests(guests.map((x) => x.id === g.id ? { ...x, plusOnes: Number(e.target.value) || 0 } : x))} /></label>
            <button className={ghost} onClick={() => setGuests(guests.filter((x) => x.id !== g.id))}>✕</button>
          </li>
        ))}
      </ul>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {EVENT_CHECKLIST.map((c) => (
          <label key={c} className="flex items-center gap-2 rounded-xl bg-black/20 px-3 py-2 text-sm">
            <input type="checkbox" checked={checks.includes(c)} onChange={() => setChecks(checks.includes(c) ? checks.filter((x) => x !== c) : [...checks, c])} /> {c}
          </label>
        ))}
      </div>
      <ExportBox title="Invite text" text={`🎟️ ${name}\n${s.confirmed} confirmed${s.spotsLeft !== null ? ` · ${Math.max(0, s.spotsLeft)} spots left` : ""}\nReply yes / maybe / no — plus-ones welcome if you tell me first.`} />
    </Tool>
  );
}

export function PackingTool() {
  const [items, setItems] = useStored<PackItem[]>("power.pack.items", []);
  const [name, setName] = useState("");
  const s = packStats(items);
  const load = (tpl: string) => setItems(PACK_TEMPLATES[tpl].map((i) => ({ ...i, id: uid(), packed: false })));
  return (
    <Tool id="packing" emoji="🎒" title="Packing list" blurb="Templates for trips and gigs, bag weight, and a hard warning when an essential is still unpacked.">
      <Row>{Object.keys(PACK_TEMPLATES).map((t) => <button key={t} className={ghost} onClick={() => load(t)}>{t}</button>)}</Row>
      <StatRow stats={[["Packed", `${s.packed}/${s.total}`], ["Progress", `${s.pct}%`], ["Bag weight", `${s.kg} kg`], ["Ready", s.ready ? "✅ Yes" : "Not yet"]]} />
      {s.missingEssentials.length > 0 && <p className="mt-2 rounded-xl bg-amber-500/15 px-3 py-2 text-sm text-amber-200">⚠️ Essentials unpacked: {s.missingEssentials.join(", ")}</p>}
      <ul className="mt-3 space-y-2">
        {items.map((i) => (
          <li key={i.id} className="flex items-center gap-2 rounded-xl bg-black/20 px-3 py-2 text-sm">
            <input type="checkbox" checked={i.packed} onChange={() => setItems(items.map((x) => x.id === i.id ? { ...x, packed: !x.packed } : x))} />
            <span className={`flex-1 ${i.packed ? "line-through opacity-60" : ""}`}>{i.essential ? "⭐ " : ""}{i.name} <span className="text-sub">· {i.category} · {i.grams}g</span></span>
            <button className={ghost} onClick={() => setItems(items.filter((x) => x.id !== i.id))}>✕</button>
          </li>
        ))}
      </ul>
      <Row><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Add item…" className={`${field} mt-3 min-w-40 flex-1`} /><button className={`${btn} mt-3`} disabled={!name.trim()} onClick={() => { setItems([...items, { id: uid(), name: name.trim(), category: "Extra", grams: 200, packed: false, essential: false }]); setName(""); }}>Add</button></Row>
    </Tool>
  );
}

export function FlashcardsTool() {
  const [cards, setCards] = useStored<Flashcard[]>("power.cards", []);
  const [importText, setImportText] = useState("");
  const [show, setShow] = useState(false);
  const due = useMemo(() => dueCards(cards), [cards]);
  const current = due[0];
  const grade = (g: 0 | 1 | 2 | 3) => {
    if (!current) return;
    setCards(cards.map((c) => c.id === current.id ? gradeCard(c, g) : c));
    setShow(false);
  };
  return (
    <Tool id="flashcards" emoji="🧠" title="Flashcards" blurb="Spaced repetition for lyrics, languages, theory — anything. Import one card per line as “front | back”, then grade yourself honestly.">
      <StatRow stats={[["Cards", cards.length], ["Due today", due.length], ["Learned (3+ reps)", cards.filter((c) => c.reps >= 3).length], ["Next due", cards.length ? [...cards].sort((a, b) => a.due.localeCompare(b.due))[0].due : "—"]]} />
      {current ? (
        <div className="mt-4 rounded-2xl bg-black/25 p-5 text-center">
          <div className="text-xs uppercase tracking-wide text-sub">Front</div>
          <div className="mt-1 text-2xl font-bold">{current.front}</div>
          {show ? <div className="mt-3 text-lg text-emerald-300">{current.back}</div> : <button className={`${btn} mt-4`} onClick={() => setShow(true)}>Show answer</button>}
          {show && (
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button className={ghost} onClick={() => grade(0)}>Again</button>
              <button className={ghost} onClick={() => grade(1)}>Hard</button>
              <button className={btn} onClick={() => grade(2)}>Good</button>
              <button className={ghost} onClick={() => grade(3)}>Easy</button>
            </div>
          )}
        </div>
      ) : <p className="mt-4 rounded-xl bg-black/20 px-3 py-3 text-sm text-sub">{cards.length ? "🎉 Nothing due — come back tomorrow." : "No cards yet — import a deck below."}</p>}
      <label className={`${label} mt-4`}>Import deck</label>
      <textarea value={importText} onChange={(e) => setImportText(e.target.value)} rows={4} placeholder={"szia | hi\nköszönöm | thank you"} className={field} />
      <Row>
        <button className={`${btn} mt-2`} disabled={!parseDeck(importText).length} onClick={() => { const today = new Date().toISOString().slice(0, 10); setCards([...cards, ...parseDeck(importText).map((c) => ({ ...c, id: uid(), ease: 2.5, intervalDays: 0, due: today, reps: 0 }))]); setImportText(""); }}>Add {parseDeck(importText).length || ""} cards</button>
        {cards.length > 0 && <button className={`${ghost} mt-2`} onClick={() => setCards([])}>Clear deck</button>}
      </Row>
    </Tool>
  );
}
