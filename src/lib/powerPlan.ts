/** Power Desk batch 1 — plan & organise: kanban, meetings, events, packing, flashcards. Pure logic, local-first. */

// ── 1. Kanban board ──────────────────────────────────────────────────────────
export type KanbanColumn = "todo" | "doing" | "review" | "done";
export const KANBAN_COLUMNS: { id: KanbanColumn; label: string }[] = [
  { id: "todo", label: "To do" },
  { id: "doing", label: "Doing" },
  { id: "review", label: "Review" },
  { id: "done", label: "Done" },
];
export type KanbanCard = { id: string; title: string; column: KanbanColumn; priority: 1 | 2 | 3; due?: string; tag?: string };

export function moveCard(cards: KanbanCard[], id: string, dir: -1 | 1): KanbanCard[] {
  const order = KANBAN_COLUMNS.map((c) => c.id);
  return cards.map((c) => {
    if (c.id !== id) return c;
    const next = order[Math.min(order.length - 1, Math.max(0, order.indexOf(c.column) + dir))];
    return { ...c, column: next };
  });
}
export function kanbanStats(cards: KanbanCard[], today = new Date().toISOString().slice(0, 10)) {
  const byColumn = Object.fromEntries(KANBAN_COLUMNS.map((c) => [c.id, cards.filter((x) => x.column === c.id).length])) as Record<KanbanColumn, number>;
  const overdue = cards.filter((c) => c.column !== "done" && c.due && c.due < today).length;
  const donePct = cards.length ? Math.round((byColumn.done / cards.length) * 100) : 0;
  const wipWarn = byColumn.doing > 3;
  return { byColumn, overdue, donePct, wipWarn, total: cards.length };
}
export function sortCards(cards: KanbanCard[]) {
  return [...cards].sort((a, b) => b.priority - a.priority || (a.due ?? "9999").localeCompare(b.due ?? "9999") || a.title.localeCompare(b.title));
}

// ── 2. Meeting agenda + action items ─────────────────────────────────────────
export type AgendaItem = { id: string; title: string; minutes: number; owner?: string };
export type ActionItem = { id: string; text: string; owner: string; due?: string; done: boolean };
export function agendaPlan(items: AgendaItem[], startHHMM: string) {
  const [h, m] = startHHMM.split(":").map(Number);
  let cursor = (Number.isFinite(h) ? h : 9) * 60 + (Number.isFinite(m) ? m : 0);
  const rows = items.map((it) => {
    const start = cursor;
    cursor += Math.max(1, it.minutes || 5);
    const fmt = (t: number) => `${String(Math.floor(t / 60) % 24).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
    return { ...it, start: fmt(start), end: fmt(cursor) };
  });
  return { rows, totalMinutes: items.reduce((s, i) => s + Math.max(1, i.minutes || 5), 0), endsAt: rows.length ? rows[rows.length - 1].end : startHHMM };
}
export function meetingNotesText(title: string, items: AgendaItem[], actions: ActionItem[], startHHMM: string) {
  const plan = agendaPlan(items, startHHMM);
  const lines = [`# ${title || "Meeting"} — ${plan.totalMinutes} min, ends ${plan.endsAt}`, "", "Agenda:"];
  for (const r of plan.rows) lines.push(`- ${r.start}–${r.end} ${r.title}${r.owner ? ` (${r.owner})` : ""}`);
  lines.push("", "Action items:");
  for (const a of actions) lines.push(`- [${a.done ? "x" : " "}] ${a.text} — ${a.owner || "unassigned"}${a.due ? ` by ${a.due}` : ""}`);
  return lines.join("\n");
}

// ── 3. Event planner / RSVP ──────────────────────────────────────────────────
export type Guest = { id: string; name: string; status: "invited" | "yes" | "maybe" | "no"; plusOnes: number };
export function eventStats(guests: Guest[], capacity: number, budget: number) {
  const confirmed = guests.filter((g) => g.status === "yes").reduce((s, g) => s + 1 + Math.max(0, g.plusOnes), 0);
  const maybe = guests.filter((g) => g.status === "maybe").reduce((s, g) => s + 1 + Math.max(0, g.plusOnes), 0);
  const invited = guests.length;
  const spotsLeft = capacity > 0 ? capacity - confirmed : null;
  const perGuest = confirmed > 0 && budget > 0 ? Math.round((budget / confirmed) * 100) / 100 : null;
  return { confirmed, maybe, invited, spotsLeft, overCapacity: spotsLeft !== null && spotsLeft < 0, perGuest, replyRate: invited ? Math.round((guests.filter((g) => g.status !== "invited").length / invited) * 100) : 0 };
}
export const EVENT_CHECKLIST = ["Venue / location pinned", "Date & start time shared", "Food & drinks planned", "Music / playlist ready", "Transport & parking noted", "Budget set", "Reminder sent to guests", "Photos / recap plan"];

// ── 4. Packing list ──────────────────────────────────────────────────────────
export type PackItem = { id: string; name: string; category: string; grams: number; packed: boolean; essential: boolean };
export const PACK_TEMPLATES: Record<string, { name: string; category: string; grams: number; essential: boolean }[]> = {
  "Weekend trip": [
    { name: "Passport / ID", category: "Documents", grams: 50, essential: true },
    { name: "Phone charger", category: "Tech", grams: 120, essential: true },
    { name: "2× outfits", category: "Clothes", grams: 900, essential: false },
    { name: "Toiletries", category: "Care", grams: 400, essential: false },
    { name: "Headphones", category: "Tech", grams: 250, essential: false },
  ],
  "Show / gig": [
    { name: "Laptop + charger", category: "Tech", grams: 1800, essential: true },
    { name: "USB sticks (music backup)", category: "Tech", grams: 30, essential: true },
    { name: "Headphones", category: "Tech", grams: 250, essential: true },
    { name: "Stage outfit", category: "Clothes", grams: 700, essential: false },
    { name: "Water bottle", category: "Care", grams: 300, essential: false },
  ],
  "Beach / summer": [
    { name: "Sunscreen", category: "Care", grams: 200, essential: true },
    { name: "Swimwear", category: "Clothes", grams: 200, essential: true },
    { name: "Towel", category: "Care", grams: 500, essential: false },
    { name: "Sunglasses", category: "Clothes", grams: 50, essential: false },
  ],
};
export function packStats(items: PackItem[]) {
  const packed = items.filter((i) => i.packed);
  const grams = items.reduce((s, i) => s + Math.max(0, i.grams || 0), 0);
  const packedGrams = packed.reduce((s, i) => s + Math.max(0, i.grams || 0), 0);
  const missingEssentials = items.filter((i) => i.essential && !i.packed).map((i) => i.name);
  return { total: items.length, packed: packed.length, pct: items.length ? Math.round((packed.length / items.length) * 100) : 0, kg: Math.round(grams / 10) / 100, packedKg: Math.round(packedGrams / 10) / 100, missingEssentials, ready: items.length > 0 && missingEssentials.length === 0 && packed.length === items.length };
}

// ── 5. Flashcards (spaced repetition, SM-2 lite) ─────────────────────────────
export type Flashcard = { id: string; front: string; back: string; ease: number; intervalDays: number; due: string; reps: number };
export function gradeCard(card: Flashcard, grade: 0 | 1 | 2 | 3, today = new Date().toISOString().slice(0, 10)): Flashcard {
  // grade: 0 again, 1 hard, 2 good, 3 easy
  let ease = card.ease || 2.5;
  let interval: number;
  if (grade === 0) { ease = Math.max(1.3, ease - 0.2); interval = 0; }
  else if (grade === 1) { ease = Math.max(1.3, ease - 0.15); interval = Math.max(1, Math.round((card.intervalDays || 1) * 1.2)); }
  else if (grade === 2) { interval = card.reps === 0 ? 1 : Math.max(1, Math.round((card.intervalDays || 1) * ease)); }
  else { ease = ease + 0.15; interval = card.reps === 0 ? 4 : Math.max(2, Math.round((card.intervalDays || 1) * ease * 1.3)); }
  const dueDate = new Date(`${today}T12:00:00Z`);
  dueDate.setUTCDate(dueDate.getUTCDate() + interval);
  return { ...card, ease: Math.round(ease * 100) / 100, intervalDays: interval, due: dueDate.toISOString().slice(0, 10), reps: grade === 0 ? 0 : card.reps + 1 };
}
export function dueCards(cards: Flashcard[], today = new Date().toISOString().slice(0, 10)) {
  return cards.filter((c) => c.due <= today).sort((a, b) => a.due.localeCompare(b.due));
}
export function parseDeck(text: string): { front: string; back: string }[] {
  return text.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const [front, ...rest] = l.split(/\s*(?:\||\t|—| - )\s*/);
    return { front: (front ?? "").trim(), back: rest.join(" - ").trim() };
  }).filter((c) => c.front && c.back);
}
