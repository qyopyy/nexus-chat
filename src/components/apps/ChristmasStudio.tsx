"use client";

import { useMemo, useRef, useState } from "react";
import { ArrowLeft, Download, Gift, Mail, Sparkles, TreePine } from "lucide-react";
import { CopyBtn, field, label, useStored, uid } from "@/components/apps/pro/kit";
import { saveBlob } from "@/lib/saveFile";
import {
  ADVENT_FINALE, CARD_THEMES, adventDoorState, cardFilename, drawSecretSanta, loadAdventOpenedDays,
  loadWishlist, santaSummaryText, saveAdventOpenedDays, saveWishlist, sortWishlist, wishlistShareText,
  wishlistStats, wrapCardText, type SantaPerson, type WishItem,
} from "@/lib/nightlyChristmas";

const btn = "rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white active:opacity-80 disabled:opacity-40";
const ghost = "rounded-xl bg-black/25 px-3 py-2 text-sm font-semibold text-sub hover:text-white active:opacity-80";
const card = "rounded-2xl bg-side p-4 sm:p-5 space-y-3";

type Tab = "santa" | "cards" | "advent" | "wishlist";
const TABS: { id: Tab; label: string }[] = [
  { id: "santa", label: "🎅 Secret Santa" },
  { id: "cards", label: "💌 Card maker" },
  { id: "advent", label: "🗓️ Advent finale" },
  { id: "wishlist", label: "🎁 Gift wishlist" },
];

export default function ChristmasStudio({ onBack }: { onBack: () => void; mobile?: boolean }) {
  const [tab, setTab] = useState<Tab>("santa");
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-3 sm:p-5">
      <div className="flex items-center gap-3">
        <button className={ghost} onClick={onBack} aria-label="Back to apps"><ArrowLeft className="size-4" /></button>
        <span className="grid size-11 place-items-center rounded-xl bg-gradient-to-br from-red-500 to-green-700 text-white"><TreePine className="size-5" /></span>
        <div>
          <h1 className="text-xl font-bold">Christmas Studio</h1>
          <p className="text-sm text-sub">Secret Santa, cards, the Dec 22–25 advent finale and your gift wishlist.</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">{TABS.map((t) => <button key={t.id} className={tab === t.id ? btn : ghost} onClick={() => setTab(t.id)}>{t.label}</button>)}</div>
      {tab === "santa" && <SantaTool />}
      {tab === "cards" && <CardTool />}
      {tab === "advent" && <AdventTool />}
      {tab === "wishlist" && <WishlistTool />}
    </div>
  );
}

// ── Secret Santa ────────────────────────────────────────────────────────────
function SantaTool() {
  const [names, setNames] = useState("Martin\nKicsiden\nKaan");
  const [eventName, setEventName] = useStored("xmas.santa.event", "Nexus Secret Santa 2026");
  const [budget, setBudget] = useStored("xmas.santa.budget", "€20");
  const [drawBy, setDrawBy] = useStored("xmas.santa.drawby", "Dec 23");
  const [pairs, setPairs] = useState<{ giverId: string; receiverId: string }[] | null>(null);
  const [impossible, setImpossible] = useState(false);
  const [reveal, setReveal] = useState(false);
  const people: SantaPerson[] = useMemo(() => names.split("\n").map((n) => n.trim()).filter(Boolean).map((n) => ({ id: n.toLowerCase().replace(/\s+/g, "-"), name: n })), [names]);
  const draw = () => {
    const r = drawSecretSanta(people, Math.floor(Math.random() * 1_000_000_000));
    setImpossible(!r);
    setPairs(r);
    setReveal(false);
  };
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? id;
  return (
    <div className={card}>
      <p className="text-sm text-sub">One name per line (at least 3 people). The draw is a true derangement — nobody draws themselves. Keep the result hidden and share the summary; reveal only when you hand out the assignments.</p>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="block"><span className={label}>Event</span><input className={field} value={eventName} onChange={(e) => setEventName(e.target.value)} /></label>
        <label className="block"><span className={label}>Budget</span><input className={field} value={budget} onChange={(e) => setBudget(e.target.value)} /></label>
        <label className="block"><span className={label}>Draw / party date</span><input className={field} value={drawBy} onChange={(e) => setDrawBy(e.target.value)} /></label>
      </div>
      <label className="block"><span className={label}>People</span><textarea className={field} rows={5} value={names} onChange={(e) => setNames(e.target.value)} /></label>
      <div className="flex flex-wrap gap-2">
        <button className={btn} disabled={people.length < 3} onClick={draw}><Gift className="mr-1 inline size-4" /> Draw names</button>
        {pairs && <button className={ghost} onClick={() => setReveal(!reveal)}>{reveal ? "Hide assignments" : "Reveal assignments"}</button>}
      </div>
      {impossible && <p className="text-sm text-red-400">No valid draw for this group — add more people.</p>}
      {pairs && (
        <>
          <div className="rounded-xl bg-black/25 p-3">
            <div className="mb-1 flex items-center justify-between"><span className={label}>Share this</span><CopyBtn text={santaSummaryText(eventName, budget, drawBy)}>Copy</CopyBtn></div>
            <pre className="whitespace-pre-wrap text-sm">{santaSummaryText(eventName, budget, drawBy)}</pre>
          </div>
          {reveal && <ul className="space-y-1.5">{pairs.map((p) => <li key={p.giverId} className="rounded-xl bg-black/25 px-3 py-2 text-sm">🎅 <b>{nameOf(p.giverId)}</b> buys for <b>{nameOf(p.receiverId)}</b></li>)}</ul>}
        </>
      )}
    </div>
  );
}

// ── Card maker ──────────────────────────────────────────────────────────────
function CardTool() {
  const [themeId, setThemeId] = useStored("xmas.card.theme", CARD_THEMES[0].id);
  const [to, setTo] = useState("");
  const [message, setMessage] = useState("Wishing you a loud, bright Christmas — new music, full rooms and zero takedowns.");
  const [from, setFrom] = useState("Martin");
  const theme = CARD_THEMES.find((t) => t.id === themeId) ?? CARD_THEMES[0];
  const download = () => {
    const canvas = document.createElement("canvas");
    canvas.width = 1200; canvas.height = 800;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = theme.bg; ctx.fillRect(0, 0, 1200, 800);
    ctx.strokeStyle = theme.accent; ctx.lineWidth = 10; ctx.strokeRect(28, 28, 1144, 744);
    ctx.fillStyle = theme.accent; ctx.font = "90px serif"; ctx.textAlign = "center";
    ctx.fillText(theme.emoji, 600, 150);
    ctx.fillStyle = theme.fg; ctx.font = "bold 54px sans-serif";
    ctx.fillText(to ? `Merry Christmas, ${to}!` : "Merry Christmas!", 600, 250);
    ctx.font = "34px sans-serif";
    wrapCardText(message, 42).slice(0, 7).forEach((line, i) => ctx.fillText(line, 600, 350 + i * 52));
    ctx.font = "italic 32px sans-serif"; ctx.fillStyle = theme.accent;
    ctx.fillText(`— ${from}`, 600, 720);
    canvas.toBlob((b) => { if (b) void saveBlob(b, cardFilename(theme.id)); }, "image/png");
  };
  return (
    <div className={card}>
      <p className="text-sm text-sub">Design a Christmas card and download it as a PNG, ready to send anywhere.</p>
      <div className="flex flex-wrap gap-2">
        {CARD_THEMES.map((t) => (
          <button key={t.id} onClick={() => setThemeId(t.id)} className="rounded-xl px-3 py-2 text-sm font-semibold text-white ring-white/40" style={{ background: t.bg, outline: themeId === t.id ? "2px solid white" : undefined }}>{t.emoji} {t.name}</button>
        ))}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block"><span className={label}>To</span><input className={field} value={to} onChange={(e) => setTo(e.target.value)} placeholder="Name" /></label>
        <label className="block"><span className={label}>From</span><input className={field} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
      </div>
      <label className="block"><span className={label}>Message</span><textarea className={field} rows={3} value={message} onChange={(e) => setMessage(e.target.value)} /></label>
      <div className="rounded-2xl p-6 text-center" style={{ background: theme.bg, color: theme.fg, border: `3px solid ${theme.accent}` }}>
        <div className="text-5xl">{theme.emoji}</div>
        <div className="mt-2 text-2xl font-black">{to ? `Merry Christmas, ${to}!` : "Merry Christmas!"}</div>
        <p className="mx-auto mt-2 max-w-md text-sm opacity-90">{message}</p>
        <div className="mt-3 italic" style={{ color: theme.accent }}>— {from}</div>
      </div>
      <button className={btn} onClick={download}><Download className="mr-1 inline size-4" /> Download PNG card</button>
    </div>
  );
}

// ── Advent finale Dec 22–25 ─────────────────────────────────────────────────
function AdventTool() {
  const [opened, setOpened] = useState<number[]>(() => loadAdventOpenedDays());
  const today = new Date();
  const inSeason = today.getMonth() === 11;
  const todayDay = inSeason ? today.getDate() : 22;
  const open = (day: number) => {
    const next = [...new Set([...opened, day])];
    setOpened(next); saveAdventOpenedDays(next);
  };
  return (
    <div className={card}>
      <p className="text-sm text-sub">The final four doors of December — a message and a little mission for each day, Dec 22 to Christmas Day. Past doors stay openable; future doors stay locked.</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {ADVENT_FINALE.map((d) => {
          const st = adventDoorState(d.day, todayDay, opened);
          const isOpen = st === "opened";
          return (
            <button key={d.day} disabled={st === "upcoming"} onClick={() => open(d.day)}
              className="rounded-2xl bg-black/25 p-4 text-left disabled:opacity-45">
              <div className="text-3xl">{isOpen ? d.emoji : "🎁"}</div>
              <div className="mt-1 font-black">Dec {d.day}</div>
              <div className="text-xs font-semibold text-sub">{st === "today" ? "Open today!" : st === "upcoming" ? "Locked" : isOpen ? d.title : "Catch up — open it"}</div>
              {isOpen && <p className="mt-2 text-sm"><b>{d.title}.</b> {d.message}</p>}
            </button>
          );
        })}
      </div>
      <p className="flex items-center gap-1.5 text-xs text-sub"><Sparkles className="size-3.5" /> Opened {opened.filter((d) => d >= 22 && d <= 25).length}/4 doors.</p>
    </div>
  );
}

// ── Gift wishlist ───────────────────────────────────────────────────────────
function WishlistTool() {
  const [items, setItems] = useState<WishItem[]>(() => loadWishlist());
  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("");
  const [priority, setPriority] = useState<1 | 2 | 3>(2);
  const ownerRef = useRef("Martin");
  const stats = wishlistStats(items);
  const update = (l: WishItem[]) => { setItems(l); saveWishlist(l); };
  const add = () => {
    if (!title.trim()) return;
    update([...items, { id: uid(), title: title.trim(), price: price.trim() || undefined, priority, claimed: false }]);
    setTitle(""); setPrice("");
  };
  const sorted = sortWishlist(items);
  return (
    <div className={card}>
      <p className="text-sm text-sub">Your gift wishlist — add wishes with a priority, mark gifts as claimed (gift-givers can quietly tick them off), and copy the list to share.</p>
      <div className="grid gap-2 sm:grid-cols-4">
        <label className="block sm:col-span-2"><span className={label}>Wish</span><input className={field} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Vinyl — favourite pressing" /></label>
        <label className="block"><span className={label}>Price (optional)</span><input className={field} value={price} onChange={(e) => setPrice(e.target.value)} placeholder="€40" /></label>
        <label className="block"><span className={label}>Priority</span>
          <select className={field} value={priority} onChange={(e) => setPriority(Number(e.target.value) as 1 | 2 | 3)}><option value={3}>⭐⭐⭐ Top</option><option value={2}>⭐⭐ Nice</option><option value={1}>⭐ Someday</option></select></label>
      </div>
      <button className={btn} onClick={add}><Mail className="mr-1 inline size-4" /> Add wish</button>
      <p className="text-sm text-sub">{stats.total} wishes · {stats.claimed} claimed · {stats.topPriority} top priority</p>
      <ul className="space-y-2">
        {sorted.map((w) => (
          <li key={w.id} className="flex items-center gap-2 rounded-xl bg-black/25 px-3 py-2.5 text-sm">
            <span className="flex-1" style={{ textDecoration: w.claimed ? "line-through" : undefined, opacity: w.claimed ? 0.6 : 1 }}>{"⭐".repeat(w.priority)} {w.title}{w.price ? <span className="text-sub"> · {w.price}</span> : null}</span>
            <button className={ghost} onClick={() => update(items.map((x) => x.id === w.id ? { ...x, claimed: !x.claimed } : x))}>{w.claimed ? "Unclaim" : "Claimed"}</button>
            <button className={ghost} onClick={() => update(items.filter((x) => x.id !== w.id))}>Remove</button>
          </li>
        ))}
        {sorted.length === 0 && <li className="text-sm text-sub">No wishes yet.</li>}
      </ul>
      {items.length > 0 && (
        <div className="rounded-xl bg-black/25 p-3">
          <div className="mb-1 flex items-center justify-between"><span className={label}>Share your wishlist</span><CopyBtn text={wishlistShareText(sorted, ownerRef.current)}>Copy list</CopyBtn></div>
          <pre className="whitespace-pre-wrap text-sm">{wishlistShareText(sorted, ownerRef.current)}</pre>
        </div>
      )}
    </div>
  );
}
