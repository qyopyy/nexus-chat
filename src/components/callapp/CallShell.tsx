"use client";

import { useCallback, useEffect, useState } from "react";
import { Clock, Grid3x3, Map as MapIcon, Phone, PhoneIncoming, PhoneOutgoing, Search, Users, Video, X } from "lucide-react";
import { useApp } from "@/store/app";
import { useCall } from "@/lib/call";
import { CALL_LINK_LABEL, getCallLink } from "@/lib/callLink";
import { friendIds } from "@/lib/data";
import { callUser, clearRecents, findPeople, loadRecents, logRecent, type Person, type Recent } from "@/lib/callApp";
import { usePstn } from "@/lib/pstn";
import { cn } from "@/lib/utils";
import { lastCallText } from "@/lib/pack35";
import { speedDial } from "@/lib/callDial";
import Avatar from "@/components/ui/Avatar";
import IncomingCall from "@/components/call/IncomingCall";
import MobileCallScreen from "@/components/call/MobileCallScreen";
import NexusMap from "@/components/nexusmap/NexusMap";
import Keypad from "./Keypad";
import { CallSheetCard } from "@/components/round/DeskCards";
import CallbackCard from "./CallbackCard";
import PstnScreen from "./PstnScreen";

type Tab = "keypad" | "people" | "recents" | "map";
const TABS: { id: Tab; label: string; Icon: typeof Phone }[] = [
  { id: "keypad", label: "Keypad", Icon: Grid3x3 },
  { id: "people", label: "People", Icon: Users },
  { id: "recents", label: "Recents", Icon: Clock },
  { id: "map", label: "Map", Icon: MapIcon },
];

/** Nexus Call: keypad, people, recents and the map, with the call screens on top. */
export default function CallShell() {
  const [tab, setTab] = useState<Tab>("keypad");
  const [dialThis, setDialThis] = useState<string | undefined>();
  const [recents, setRecents] = useState<Recent[]>([]);
  const status = useCall((s) => s.status);
  const convId = useCall((s) => s.conversationId);
  const participants = useCall((s) => s.participants);
  const callPingMs = useCall((s) => s.callPingMs);
  const phase = getCallLink();
  const incoming = useCall((s) => s.incoming);
  const minimized = useApp((s) => s.callMinimized);
  const pstnPhase = usePstn((s) => s.phase);
  const inCall = status !== "idle" && !!convId;

  useEffect(() => setRecents(loadRecents()), []);
  // a new call opens full screen
  useEffect(() => {
    if (inCall) useApp.setState({ callMinimized: false });
  }, [inCall]);
  // remember who rang
  useEffect(() => {
    if (!incoming) return;
    const p = useApp.getState().profiles[incoming.callerId];
    setRecents(logRecent({ kind: "nexus", who: incoming.callerId, name: p?.display_name || p?.username || "Someone", at: Date.now(), dir: "in" }));
  }, [incoming]);
  // calls we placed or finished: refresh the list when we come back to Recents
  useEffect(() => {
    if (tab === "recents") setRecents(loadRecents());
  }, [tab, status, pstnPhase]);

  const used = useCallback(() => setDialThis(undefined), []);
  const redial = (r: Recent) => {
    if (r.kind === "pstn") {
      setDialThis(r.who);
      setTab("keypad");
    } else void callUser(r.who, r.name, !!r.video);
  };

  return (
    <div className="fixed inset-0 flex flex-col bg-[#05100c] text-white" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <main className="relative min-h-0 flex-1">
        {tab === "keypad" && <Keypad initial={dialThis} onUsed={used} />}
        {tab === "people" && <People />}
        {tab === "recents" && <Recents list={recents} onCall={redial} onClear={() => (clearRecents(), setRecents([]))} />}
        {tab === "map" && <NexusMap />}
      </main>

      <nav className="grid shrink-0 grid-cols-4 border-t border-white/10 bg-[#07170f]" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        {TABS.map(({ id, label, Icon }) => (
          <button key={id} type="button" onClick={() => setTab(id)} aria-current={tab === id ? "page" : undefined} className={cn("flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold active:bg-white/5", tab === id ? "text-emerald-400" : "text-white/55")}>
            <Icon className="size-6" />
            {label}
          </button>
        ))}
      </nav>

      {inCall && minimized && (
        <button type="button" onClick={() => useApp.setState({ callMinimized: false })} className="fixed inset-x-3 z-[55] rounded-full bg-emerald-500 px-4 py-2.5 text-center text-sm font-bold text-black shadow-lg" style={{ top: "calc(env(safe-area-inset-top) + 8px)" }}>
          {phase ? CALL_LINK_LABEL[phase] : "Call"} · {callPingMs != null ? `${callPingMs} ms` : "tap to return"}
        </button>
      )}
      {inCall && !minimized && (
        <div className="fixed inset-0 z-[60] bg-black">
          <MobileCallScreen conversationId={convId!} />
        </div>
      )}
      {pstnPhase !== "idle" && <PstnScreen />}
      <IncomingCall />
    </div>
  );
}

function People() {
  const profiles = useApp((s) => s.profiles);
  const friendships = useApp((s) => s.friendships);
  const me = useApp((s) => s.userId);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Person[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    const v = q.trim();
    if (v.replace(/^@/, "").length < 2) {
      setHits(null);
      return;
    }
    const t = setTimeout(() => void findPeople(v).then((l) => setHits(l.filter((p) => p.id !== me))), 300);
    return () => clearTimeout(t);
  }, [q, me]);

  const friends: Person[] = friendIds()
    .map((id) => profiles[id])
    .filter((p): p is NonNullable<typeof p> => !!p)
    .map((p) => ({ id: p.id, username: p.username, display_name: p.display_name }))
    .sort((a, b) => (a.display_name || a.username).localeCompare(b.display_name || b.username));
  void friendships;
  const list = hits ?? friends;

  const go = async (p: Person, video: boolean) => {
    setBusy(p.id);
    await callUser(p.id, p.display_name || p.username, video);
    setBusy(null);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pt-4 pb-2">
        <h1 className="text-2xl font-bold">People</h1>
        <div className="relative mt-3">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-white/40" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find anyone by @username" autoCapitalize="none" autoCorrect="off" className="h-12 w-full rounded-full bg-white/10 pr-10 pl-10 text-base outline-none placeholder:text-white/40 focus:ring-2 focus:ring-emerald-500/60" />
          {q && (
            <button type="button" onClick={() => setQ("")} aria-label="Clear" className="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-white/50">
              <X className="size-4" />
            </button>
          )}
        </div>
        {!hits && <p className="mt-3 text-xs font-semibold tracking-wide text-white/45 uppercase">Friends</p>}
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-4">
        {list.length === 0 && <li className="px-4 py-8 text-center text-sm text-white/50">{hits ? "Nobody with that username." : "No friends yet. Search for a username above and call them."}</li>}
        {list.map((p) => (
          <li key={p.id} className="flex items-center gap-3 rounded-2xl px-2 py-2 active:bg-white/5">
            <Avatar userId={p.id} size={46} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-base font-semibold">{p.display_name || p.username}</div>
              <div className="truncate text-xs text-white/50">@{p.username}</div>
            </div>
            <button type="button" disabled={busy === p.id} onClick={() => void go(p, true)} aria-label={`Video call ${p.display_name || p.username}`} className="grid size-11 place-items-center rounded-full bg-white/10 active:scale-95 disabled:opacity-50">
              <Video className="size-5" />
            </button>
            <button type="button" disabled={busy === p.id} onClick={() => void go(p, false)} aria-label={`Call ${p.display_name || p.username}`} className="grid size-11 place-items-center rounded-full bg-emerald-500 text-black active:scale-95 disabled:opacity-50">
              <Phone className="size-5" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ago(at: number, now = Date.now()): string {
  const m = Math.round((now - at) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(at).toLocaleDateString();
}

function Recents({ list, onCall, onClear }: { list: Recent[]; onCall: (r: Recent) => void; onClear: () => void }) {
  const [dir, setDir] = useState<"all" | "in" | "out">("all");
  const shown = dir === "all" ? list : list.filter((row) => row.dir === dir);
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-4 pt-4 pb-2">
        <h1 className="text-2xl font-bold">Recents</h1>
        <p className="text-xs text-white/50">{lastCallText(list[0]?.name ?? null, list[0] ? ago(list[0].at) : "")}</p>
        {list.length > 0 && (
          <button type="button" onClick={onClear} className="text-sm font-semibold text-white/55 active:text-white">
            Clear
          </button>
        )}
      </div>
      <div className="flex gap-2 px-4 pb-2">
        {(["all", "in", "out"] as const).map((item) => (
          <button key={item} type="button" aria-pressed={dir === item} onClick={() => setDir(item)} className={`rounded-full px-3 py-1 text-xs font-semibold ${dir === item ? "bg-white text-black" : "bg-white/10 text-white/70"}`}>
            {item === "all" ? "All" : item === "in" ? "Incoming" : "Outgoing"}
          </button>
        ))}
      </div>
      <CallSheetCard recents={list} />
      <CallbackCard recents={list} />
      {list.length > 1 && (
        <div className="flex gap-2 overflow-x-auto px-4 pb-2">
          {speedDial(list).map((row) => (
            <button key={row.who} type="button" onClick={() => { const hit = list.find((item) => item.who === row.who); if (hit) onCall(hit); }} className="shrink-0 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold">
              {row.name} · {row.count}
            </button>
          ))}
        </div>
      )}
      <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-4">
        {shown.length === 0 && <li className="px-4 py-8 text-center text-sm text-white/50">{list.length === 0 ? "Your calls will show up here." : "Nothing in this filter."}</li>}
        {shown.map((r) => (
          <li key={r.id}>
            <button type="button" onClick={() => onCall(r)} className="flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left active:bg-white/5">
              {r.kind === "nexus" ? <Avatar userId={r.who} size={44} /> : <span className="grid size-11 place-items-center rounded-full bg-white/10 text-xl">📞</span>}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-base font-semibold">{r.name}</span>
                <span className="flex items-center gap-1 text-xs text-white/50">
                  {r.dir === "in" ? <PhoneIncoming className="size-3.5" /> : <PhoneOutgoing className="size-3.5" />}
                  {r.kind === "nexus" ? (r.video ? "Nexus video" : "Nexus") : "Phone"} · {ago(r.at)}
                </span>
              </span>
              <Phone className="size-5 text-emerald-400" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
