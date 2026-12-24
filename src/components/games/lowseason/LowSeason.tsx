"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, BookOpen, Camera, History, Play, RotateCcw, Users, Volume2, VolumeX, X } from "lucide-react";
import { useApp } from "@/store/app";
import { cn } from "@/lib/utils";
import { localBest, saveLocalBest, submitScore } from "@/lib/games";
import { openRoom, type Room, type RoomPlayer } from "@/lib/room";
import { useParty } from "@/lib/party";
import {
  advance,
  canSecondThought,
  choose,
  currentStep,
  initialState,
  parseSave,
  serializeSave,
  settle,
  storyScore,
  takeSnapshot,
  tallyRewind,
  tallyVotes,
  useSecondThought,
  REWIND_VOTE_SECONDS,
  SAVE_KEY,
  VOTE_SECONDS,
  type StoryState,
} from "@/lib/lowSeason";
import { EPISODE_TITLE, GAME_TITLE, JOURNAL, SCENES, SNAPSHOT_TOTAL, START_SCENE } from "@/lib/lowSeasonStory";
import SceneArt from "./SceneArt";

const SPOT_IDS = ["fountain", "initials", "lighthouse"];
const ENDINGS_KEY = "nexus:lowseason:endings";
const SPEAKER_COLOR: Record<string, string> = { Noor: "#9ad1ff", Cass: "#ff9d8a", Dev: "#b6ffb0" };
const HAND = "'Segoe Print','Bradley Hand','URW Chancery L',cursive";

type Mode = "menu" | "solo" | "party";
type PartyPhase = "play" | "vote" | "flash";
type PartySync = {
  s: StoryState;
  phase: PartyPhase;
  votes: Record<string, number>;
  endsAt: number;
  flashText: string | null;
  rewindVotes: Record<string, boolean>;
};

const spotsOf = (s: StoryState) => s.snapshots.filter((id) => SPOT_IDS.includes(id)).length;

function loadEndings(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(ENDINGS_KEY) ?? "[]") as string[];
    return Array.isArray(v) ? v.filter((x) => x === "dawn" || x === "tide") : [];
  } catch {
    return [];
  }
}

/** Soft generated ambience (two detuned pads through a lowpass). OFF by default. */
function useAmbience(on: boolean) {
  const ctxRef = useRef<AudioContext | null>(null);
  useEffect(() => {
    if (!on) return;
    try {
      const ctx = new AudioContext();
      ctxRef.current = ctx;
      const gain = ctx.createGain();
      gain.gain.value = 0.035;
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 420;
      filter.connect(gain).connect(ctx.destination);
      const oscs = [110, 164.8, 220.5].map((f, i) => {
        const o = ctx.createOscillator();
        o.type = i === 2 ? "sine" : "triangle";
        o.frequency.value = f;
        o.detune.value = i * 4 - 4;
        o.connect(filter);
        o.start();
        return o;
      });
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.07;
      lfoGain.gain.value = 90;
      lfo.connect(lfoGain).connect(filter.frequency);
      lfo.start();
      return () => {
        oscs.forEach((o) => { try { o.stop(); } catch { /* noop */ } });
        try { lfo.stop(); } catch { /* noop */ }
        void ctx.close().catch(() => {});
        ctxRef.current = null;
      };
    } catch {
      return;
    }
  }, [on]);
}

/** Typewriter reveal for a line of dialogue; returns shown text + a skip fn. */
function useTypewriter(text: string, speed = 16) {
  const [n, setN] = useState(0);
  useEffect(() => setN(0), [text]);
  useEffect(() => {
    if (n >= text.length) return;
    const t = setTimeout(() => setN((v) => Math.min(text.length, v + 2)), speed);
    return () => clearTimeout(t);
  }, [n, text, speed]);
  return { shown: text.slice(0, n), done: n >= text.length, complete: () => setN(text.length) };
}

export default function LowSeason({ onBack, mobile }: { onBack: () => void; mobile?: boolean }) {
  const me = useApp((s) => s.userId);
  const myName = useApp((s) => (s.userId ? s.profiles[s.userId]?.display_name : "Player") ?? "Player");
  const partyCode = useParty((s) => s.code);
  const partyPlayers = useParty((s) => s.players);
  const createParty = useParty((s) => s.create);
  const joinParty = useParty((s) => s.join);

  const [mode, setMode] = useState<Mode>("menu");
  const [state, setState] = useState<StoryState>(() => settle(SCENES, initialState(START_SCENE)));
  const [hasSave, setHasSave] = useState(false);
  const [endings, setEndings] = useState<string[]>([]);
  const [best, setBest] = useState(0);
  const [journalOpen, setJournalOpen] = useState(false);
  const [flashOpen, setFlashOpen] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [mattered, setMattered] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState("");
  useAmbience(soundOn && mode !== "menu");

  // ── party session ──
  const roomRef = useRef<Room | null>(null);
  const [players, setPlayers] = useState<RoomPlayer[]>([]);
  // The story host is the Nexus Party leader (first in the party), not merely
  // whoever opened this screen first.
  const leaderId = partyPlayers[0]?.id;
  const isHost = mode === "party" && !!me && leaderId === me;
  const leaderRef = useRef<string | undefined>(leaderId);
  leaderRef.current = leaderId;
  const sawHostRef = useRef(false);
  const [phase, setPhase] = useState<PartyPhase>("play");
  const [votes, setVotes] = useState<Record<string, number>>({});
  const [rewindVotes, setRewindVotes] = useState<Record<string, boolean>>({});
  const [endsAt, setEndsAt] = useState(0);
  const [flashText, setFlashText] = useState<string | null>(null);
  const [hostGone, setHostGone] = useState(false);
  const [now, setNow] = useState(Date.now());
  const stateRef = useRef(state);
  stateRef.current = state;
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const votesRef = useRef(votes);
  votesRef.current = votes;
  const rewindRef = useRef(rewindVotes);
  rewindRef.current = rewindVotes;
  const playersRef = useRef(players);
  playersRef.current = players;

  useEffect(() => {
    setHasSave(!!parseSave(localStorage.getItem(SAVE_KEY), SCENES));
    setEndings(loadEndings());
    setBest(localBest("lowseason"));
  }, [mode]);

  // ───────────────────────────── solo engine ─────────────────────────────
  const applyState = useCallback((next: StoryState, opts?: { fromChoice?: boolean }) => {
    const prevRemembered = stateRef.current.remembered.length;
    setState(next);
    if (next.remembered.length > prevRemembered) {
      setMattered(next.remembered[next.remembered.length - 1]);
      setTimeout(() => setMattered(null), 3400);
    }
    if (opts?.fromChoice && canSecondThought(next)) setFlashOpen(true);
    if (next.finished && next.ending) {
      try {
        localStorage.removeItem(SAVE_KEY);
        const found = [...new Set([...loadEndings(), next.ending])];
        localStorage.setItem(ENDINGS_KEY, JSON.stringify(found));
        setEndings(found);
      } catch { /* private mode */ }
      const score = storyScore(next);
      saveLocalBest("lowseason", score);
      void submitScore("lowseason", score);
    } else if (mode === "solo") {
      try { localStorage.setItem(SAVE_KEY, serializeSave(next)); } catch { /* private mode */ }
    }
  }, [mode]);

  const soloAdvance = useCallback(() => setState((s) => {
    const n = advance(SCENES, s);
    if (n.finished && n.ending && !s.finished) setTimeout(() => applyState(n), 0);
    else if (mode === "solo" && !n.finished) try { localStorage.setItem(SAVE_KEY, serializeSave(n)); } catch { /* noop */ }
    return n;
  }), [applyState, mode]);

  const soloChoose = useCallback((idx: number) => {
    applyState(choose(SCENES, stateRef.current, idx), { fromChoice: true });
  }, [applyState]);

  const soloSnapshot = useCallback((collect: boolean) => {
    applyState(takeSnapshot(SCENES, stateRef.current, collect));
  }, [applyState]);

  // ─────────────────────────── party plumbing ────────────────────────────
  const broadcast = useCallback((s: StoryState, ph: PartyPhase, v: Record<string, number>, ea: number, ft: string | null, rv: Record<string, boolean>) => {
    roomRef.current?.send("state", { s, phase: ph, votes: v, endsAt: ea, flashText: ft, rewindVotes: rv } as unknown as Record<string, unknown>);
  }, []);

  const hostSetState = useCallback((next: StoryState) => {
    setState(next);
    broadcast(next, "play", {}, 0, null, {});
    setPhase("play");
    setVotes({});
    setRewindVotes({});
    setFlashText(null);
  }, [broadcast]);

  /** Host driving a non-choice beat in party mode: advance + mirror to guests. */
  const hostApply = useCallback((next: StoryState) => {
    hostSetState(next);
  }, [hostSetState]);

  const resolveVote = useCallback(() => {
    const room = roomRef.current;
    if (!room || phaseRef.current !== "vote") return;
    const s = stateRef.current;
    const step = currentStep(SCENES, s);
    if (!step || step.kind !== "choice") return;
    const winner = tallyVotes(votesRef.current, step.options.length, leaderRef.current ?? room.hostId());
    const picked = winner >= 0 ? winner : 0;
    const next = choose(SCENES, s, picked);
    if (step.hinge && canSecondThought(next)) {
      setState(next);
      setPhase("flash");
      setFlashText(next.lastFlash);
      setRewindVotes({});
      const ea = Date.now() + REWIND_VOTE_SECONDS * 1000;
      setEndsAt(ea);
      broadcast(next, "flash", votesRef.current, ea, next.lastFlash, {});
    } else {
      hostSetState(next);
    }
  }, [broadcast, hostSetState]);

  const resolveRewind = useCallback(() => {
    if (phaseRef.current !== "flash") return;
    const s = stateRef.current;
    if (tallyRewind(rewindRef.current)) {
      hostSetState(useSecondThought(s));
    } else {
      hostSetState({ ...s, hingeBackup: null, lastFlash: null });
    }
  }, [hostSetState]);

  // host vote timers
  useEffect(() => {
    if (mode !== "party" || !isHost) return;
    const t = setInterval(() => {
      setNow(Date.now());
      if (phaseRef.current === "vote") {
        const everyone = playersRef.current.every((p) => votesRef.current[p.id] !== undefined);
        if (everyone || Date.now() >= endsAt) resolveVote();
      } else if (phaseRef.current === "flash") {
        const everyone = playersRef.current.every((p) => rewindRef.current[p.id] !== undefined);
        if (everyone || Date.now() >= endsAt) resolveRewind();
      }
    }, 250);
    return () => clearInterval(t);
  }, [mode, isHost, endsAt, resolveVote, resolveRewind]);

  // host: when a choice step becomes current in party mode, open the vote
  useEffect(() => {
    if (mode !== "party" || !isHost || phase !== "play") return;
    const step = currentStep(SCENES, state);
    if (step?.kind === "choice") {
      const ea = Date.now() + VOTE_SECONDS * 1000;
      setPhase("vote");
      setVotes({});
      setEndsAt(ea);
      broadcast(state, "vote", {}, ea, null, {});
    }
  }, [mode, isHost, phase, state, broadcast]);

  const startPartySession = useCallback(() => {
    if (!me || !partyCode) return;
    roomRef.current?.leave();
    const room = openRoom("lowseason", partyCode, me, myName, ["state", "vote", "rewind", "ping"]);
    roomRef.current = room;
    const amHost = () => leaderRef.current === me;
    room.onPlayers((ps) => {
      setPlayers(ps);
      const leaderPresent = !!leaderRef.current && ps.some((p) => p.id === leaderRef.current);
      if (leaderPresent) sawHostRef.current = true;
      else if (sawHostRef.current && !amHost()) setHostGone(true);
      if (amHost()) {
        // (re)broadcast so late joiners catch up
        broadcast(stateRef.current, phaseRef.current, votesRef.current, endsAt, flashText, rewindRef.current);
      }
    });
    room.on("state", (p) => {
      if (amHost()) return;
      const sync = p as unknown as PartySync;
      if (sync && sync.s && typeof sync.s.sceneId === "string") {
        setState(sync.s);
        setPhase(sync.phase);
        setVotes(sync.votes ?? {});
        setRewindVotes(sync.rewindVotes ?? {});
        setEndsAt(sync.endsAt ?? 0);
        setFlashText(sync.flashText ?? null);
      }
    });
    room.on("vote", (p) => {
      if (!amHost() || phaseRef.current !== "vote") return;
      const idx = Number(p.idx);
      if (Number.isInteger(idx)) setVotes((v) => ({ ...v, [p.from]: idx }));
    });
    room.on("rewind", (p) => {
      if (!amHost() || phaseRef.current !== "flash") return;
      setRewindVotes((v) => ({ ...v, [p.from]: !!p.yes }));
    });
    room.on("ping", () => {
      if (amHost()) broadcast(stateRef.current, phaseRef.current, votesRef.current, endsAt, flashText, rewindRef.current);
    });
    room.onReady(() => {
      if (!amHost()) room.send("ping", {});
      else broadcast(stateRef.current, "play", {}, 0, null, {});
    });
    sawHostRef.current = leaderRef.current === me;
    setHostGone(false);
    setMode("party");
  }, [me, partyCode, myName, broadcast, endsAt, flashText]);

  const leavePartySession = useCallback(() => {
    roomRef.current?.leave();
    roomRef.current = null;
    setMode("menu");
    setPhase("play");
    setVotes({});
    setRewindVotes({});
  }, []);

  useEffect(() => () => roomRef.current?.leave(), []);

  // ────────────────────────────── derived view ───────────────────────────
  const scene = SCENES[state.sceneId];
  const step = state.pending.length ? null : currentStep(SCENES, state);
  const line = state.pending.length ? state.pending[0] : step?.kind === "line" ? { who: step.who, text: step.text } : null;
  const inParty = mode === "party";
  const canDrive = !inParty || isHost;
  const voteCounts = useMemo(() => {
    if (!step || step.kind !== "choice") return [] as number[];
    const counts = new Array<number>(step.options.length).fill(0);
    for (const idx of Object.values(votes)) if (counts[idx] !== undefined) counts[idx]++;
    return counts;
  }, [step, votes]);
  const secondsLeft = Math.max(0, Math.ceil((endsAt - now) / 1000));

  const { shown, done: typeDone, complete } = useTypewriter(line?.text ?? "", 14);

  const startSolo = (fresh: boolean) => {
    const s = fresh ? settle(SCENES, initialState(START_SCENE)) : settle(SCENES, parseSave(localStorage.getItem(SAVE_KEY), SCENES) ?? initialState(START_SCENE));
    setState(s);
    setFlashOpen(false);
    setMode("solo");
    if (fresh) try { localStorage.setItem(SAVE_KEY, serializeSave(s)); } catch { /* noop */ }
  };

  const onStageTap = () => {
    if (!line) return;
    if (!typeDone) { complete(); return; }
    if (inParty) {
      if (!isHost) return;
      hostApply(advance(SCENES, stateRef.current));
      return;
    }
    soloAdvance();
  };

  const doSnapshot = (collect: boolean) => {
    if (inParty) {
      if (isHost) hostApply(takeSnapshot(SCENES, stateRef.current, collect));
      return;
    }
    soloSnapshot(collect);
  };

  const pickOption = (idx: number) => {
    if (inParty) {
      if (phase === "vote") {
        if (me) setVotes((v) => ({ ...v, [me]: idx }));
        if (!isHost) roomRef.current?.send("vote", { idx });
      }
      return;
    }
    soloChoose(idx);
  };

  const myVote = me ? votes[me] : undefined;
  const myRewind = me ? rewindVotes[me] : undefined;
  const pickRewind = (yes: boolean) => {
    if (isHost) setRewindVotes((v) => ({ ...v, [me ?? ""]: yes }));
    else roomRef.current?.send("rewind", { yes });
  };

  // keyboard: space/enter advance, digits choose/vote, J journal
  useEffect(() => {
    if (mode === "menu") return;
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.("input,textarea")) return;
      if (e.code === "Space" || e.code === "Enter") {
        e.preventDefault();
        if (!journalOpen && !flashOpen) onStageTap();
      } else if (/^Digit[1-9]$/.test(e.code)) {
        const idx = Number(e.code.slice(5)) - 1;
        if (step?.kind === "choice") pickOption(idx);
        else if (inParty && phase === "flash") pickRewind(idx === 0);
      } else if (e.code === "KeyJ") setJournalOpen((v) => !v);
      else if (e.code === "Escape") { setJournalOpen(false); setFlashOpen(false); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, line, typeDone, step, phase, inParty, isHost, journalOpen, flashOpen, state]);

  // ────────────────────────────────── menu ───────────────────────────────
  if (mode === "menu") {
    return (
      <div className="relative flex h-full min-h-0 flex-col overflow-hidden bg-black text-white">
        <div className="absolute inset-0 opacity-70">
          <SceneArt art="street" />
          <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-black/60" />
        </div>
        <header className={cn("relative z-10 flex shrink-0 items-center gap-2 px-3", mobile ? "pt-safe-3 pb-2" : "h-12")}>
          <button onClick={onBack} className="grid size-9 place-items-center rounded-full bg-white/10 hover:bg-white/20" aria-label="Back to games">
            <ArrowLeft className="size-5" />
          </button>
          <span className="font-bold">Games</span>
        </header>
        <div className="relative z-10 mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center overflow-y-auto p-6 text-center">
          <div className="text-[11px] font-bold tracking-[0.35em] text-[#ffca7a] uppercase">An original Nexus story game</div>
          <h1 className="mt-2 font-serif text-5xl font-black tracking-tight sm:text-6xl">{GAME_TITLE}</h1>
          <div className="mt-1 text-sm font-semibold text-white/70">{EPISODE_TITLE}</div>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-white/80">
            Alder Cove, late October. The Gull Pavilion — yours and Cass Vale's since you were nine — is demolished at dawn.
            One last night, two months of silence, and the truth about August. Your choices are remembered, your journal
            fills as you go, and once this episode you may take a <em>Second Thought</em>: see a flash of where a choice
            leads, and choose again.
          </p>
          <div className="mt-6 flex w-full max-w-sm flex-col gap-2">
            {hasSave && (
              <button onClick={() => startSolo(false)} className="inline-flex items-center justify-center gap-2 rounded-full bg-white px-6 py-3 font-bold text-black">
                <Play className="size-4 fill-current" /> Continue your night
              </button>
            )}
            <button onClick={() => startSolo(true)} className={cn("inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 font-bold", hasSave ? "bg-white/15" : "bg-white text-black")}>
              <RotateCcw className="size-4" /> {hasSave ? "Start over" : "Begin Episode 1"}
            </button>
            <button
              onClick={() => setJournalOpen(true)}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-white/10 px-6 py-2.5 text-sm font-semibold"
              disabled={state.journal.length === 0 && endings.length === 0}
            >
              <BookOpen className="size-4" /> Journal {endings.length > 0 && <span className="text-white/60">· endings found {endings.length}/2</span>}
            </button>
          </div>

          <div className="mt-8 w-full max-w-sm rounded-3xl bg-white/[0.07] p-4 text-left ring-1 ring-white/10 backdrop-blur">
            <div className="flex items-center gap-2 font-bold"><Users className="size-4 text-cyan-300" /> Play with your Nexus Party</div>
            {partyCode ? (
              <>
                <p className="mt-1 text-xs leading-relaxed text-white/65">
                  Party <span className="font-mono font-bold text-white">{partyCode}</span> · {partyPlayers.length} in the party.
                  The party leader hosts: everyone watches the same story and <strong className="text-white">votes at every choice</strong> (20 seconds, majority wins, leader breaks ties). The journal is shared.
                </p>
                <button onClick={startPartySession} disabled={!me} className="mt-3 w-full rounded-full bg-cyan-300 px-5 py-2.5 text-sm font-black text-black disabled:opacity-50">
                  {leaderId === me ? "Host the story for your party" : "Join the party session"}
                </button>
                {!me && <p className="mt-2 text-xs text-amber-200">Sign in to play with a party.</p>}
              </>
            ) : (
              <>
                <p className="mt-1 text-xs leading-relaxed text-white/65">
                  Start or join a Nexus Party, then come back — your party watches one story together and votes on every choice.
                  Sessions live only while everyone stays on this screen; nothing is saved when the party leaves.
                </p>
                {me ? (
                  <div className="mt-3 flex gap-2">
                    <button onClick={() => createParty(me, myName)} className="flex-1 rounded-full bg-white px-4 py-2.5 text-sm font-bold text-black">Create party</button>
                    <form className="flex flex-1 gap-1" onSubmit={(e) => { e.preventDefault(); joinParty(joinCode, me, myName); }}>
                      <input value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} placeholder="CODE" maxLength={6} className="min-w-0 flex-1 rounded-full bg-black/40 px-3 font-mono text-sm tracking-widest" />
                      <button type="submit" className="rounded-full bg-cyan-300 px-3 text-sm font-bold text-black">Join</button>
                    </form>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-amber-200">Sign in to use Nexus Party.</p>
                )}
              </>
            )}
          </div>

          <p className="mt-5 max-w-md text-[11px] leading-relaxed text-white/45">
            Keyboard: Space advances · 1–4 choose · J opens the journal. Sound is off by default (toggle in game).
            Snapshots found: {spotsOf(state) > 0 || best > 0 ? `${Math.min(3, Math.floor(best / 100))}/3 best run` : "0/3"} · An original Nexus game — story, art and music are ours.
          </p>
        </div>
        {journalOpen && <JournalOverlay state={state} onClose={() => setJournalOpen(false)} />}
      </div>
    );
  }

  // ────────────────────────────────── stage ──────────────────────────────
  return (
    <div className="flex h-full min-h-0 flex-col bg-black text-white">
      <header className={cn("flex shrink-0 items-center gap-2 px-3", mobile ? "pt-safe-3 pb-2" : "h-12")}>
        <button
          onClick={() => { if (inParty) leavePartySession(); else setMode("menu"); }}
          className="grid size-9 place-items-center rounded-full hover:bg-white/10"
          aria-label="Back"
        >
          <ArrowLeft className="size-5" />
        </button>
        <span className="min-w-0 flex-1 truncate font-bold">{GAME_TITLE} <span className="font-normal text-white/50">· {scene?.title ?? ""}</span></span>
        {inParty && <span className="hidden items-center gap-1 rounded-full bg-cyan-300/15 px-2.5 py-1 text-[11px] font-bold text-cyan-200 sm:flex"><Users className="size-3" /> Party {partyCode} · {players.length}</span>}
        <span className="flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold"><Camera className="size-3" /> {spotsOf(state)}/{SNAPSHOT_TOTAL}</span>
        <button onClick={() => setJournalOpen(true)} className="grid size-9 place-items-center rounded-full hover:bg-white/10" aria-label="Open journal">
          <BookOpen className="size-4" />
        </button>
        <button onClick={() => setSoundOn((v) => !v)} className="grid size-9 place-items-center rounded-full hover:bg-white/10" aria-label={soundOn ? "Mute ambience" : "Play ambience"}>
          {soundOn ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
        </button>
      </header>

      <div className="relative flex min-h-0 flex-1 items-center justify-center bg-black">
        {/* letterboxed stage */}
        <div className="relative aspect-video max-h-full w-full max-w-[calc((100dvh-8rem)*16/9)] overflow-hidden" onClick={onStageTap}>
          <div className="absolute inset-0 ls-kenburns">
            <SceneArt art={scene?.art ?? "street"} />
          </div>
          {/* vignette + grain */}
          <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.55) 100%)" }} />
          <div className="ls-grain pointer-events-none absolute inset-0 opacity-[0.07] mix-blend-overlay" />
          {/* scene title card */}
          {state.step === 0 && !state.pending.length && !state.finished && (
            <div className="pointer-events-none absolute top-[8%] left-0 w-full text-center">
              <span className="bg-black/35 px-4 py-1 font-serif text-lg tracking-wide text-white/90 italic backdrop-blur-sm sm:text-2xl">{scene?.title}</span>
            </div>
          )}

          {mattered && (
            <div className="pointer-events-none absolute top-3 right-3 flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1.5 text-[11px] font-semibold text-[#ffca7a] backdrop-blur">
              <History className="size-3" /> This choice will be remembered.
            </div>
          )}

          {/* party roster */}
          {inParty && (
            <div className="absolute top-3 left-3 flex max-w-[45%] flex-wrap gap-1">
              {players.map((p) => (
                <span key={p.id} className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold backdrop-blur", p.id === me ? "bg-cyan-300 text-black" : "bg-black/55 text-white/85")}>
                  {p.name}{p.id === leaderId ? " · host" : ""}{phase === "vote" && votes[p.id] !== undefined ? " · voted" : ""}{phase === "flash" && rewindVotes[p.id] !== undefined ? " · voted" : ""}
                </span>
              ))}
            </div>
          )}

          {/* dialogue / interaction layer */}
          <div className="absolute inset-x-0 bottom-0 p-3 sm:p-5" onClick={(e) => e.stopPropagation()}>
            {state.finished ? (
              <EndCard state={state} endings={endings} inParty={inParty} onMenu={() => (inParty ? leavePartySession() : setMode("menu"))} onReplay={() => { if (!inParty) startSolo(true); }} />
            ) : line ? (
              <div className="mx-auto max-w-3xl cursor-pointer rounded-2xl bg-black/68 p-4 ring-1 ring-white/12 backdrop-blur-md" onClick={onStageTap}>
                {line.who && (
                  <div className="mb-1 text-[11px] font-black tracking-[0.2em] uppercase" style={{ color: SPEAKER_COLOR[line.who] ?? "#fff" }}>{line.who}</div>
                )}
                <p className={cn("min-h-12 text-[15px] leading-relaxed sm:text-lg", !line.who && "font-serif italic text-white/90")}>{shown}</p>
                <div className="mt-1 text-right text-[10px] font-bold tracking-widest text-white/40 uppercase">
                  {inParty && !isHost ? "the host is driving" : typeDone ? "tap / space ▸" : "tap to complete"}
                </div>
              </div>
            ) : step?.kind === "choice" ? (
              <div className="mx-auto max-w-2xl">
                {step.prompt && <p className="mb-2 text-center font-serif text-sm text-white/85 italic sm:text-base">{step.prompt}</p>}
                {inParty && phase === "vote" && (
                  <p className="mb-2 text-center text-xs font-bold text-cyan-200">Party vote · {secondsLeft}s · majority wins, host breaks ties</p>
                )}
                {step.hinge && <p className="mb-2 text-center text-[11px] font-bold tracking-widest text-[#ffca7a] uppercase">✦ a hinge moment — this one matters</p>}
                <div className="flex flex-col gap-2">
                  {step.options.map((o, i) => {
                    const mine = inParty && myVote === i;
                    return (
                      <button
                        key={i}
                        onClick={() => pickOption(i)}
                        disabled={inParty && phase !== "vote"}
                        className={cn(
                          "group rounded-2xl px-4 py-3 text-left ring-1 backdrop-blur-md transition",
                          mine ? "bg-cyan-300 text-black ring-cyan-200" : "bg-black/62 text-white ring-white/15 hover:bg-[#2b3a5e]/80",
                        )}
                      >
                        <span className="flex items-baseline gap-2">
                          <span className={cn("text-[10px] font-black", mine ? "text-black/60" : "text-white/40")}>{i + 1}</span>
                          <span className="flex-1 font-semibold">{o.text}</span>
                          {inParty && phase === "vote" && <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-black", mine ? "bg-black/15" : "bg-white/12")}>{voteCounts[i] ?? 0} vote{(voteCounts[i] ?? 0) === 1 ? "" : "s"}</span>}
                        </span>
                        {o.hint && <span className={cn("mt-0.5 block pl-5 text-xs", mine ? "text-black/65" : "text-white/55")}>{o.hint}</span>}
                      </button>
                    );
                  })}
                </div>
                {!inParty && <p className="mt-2 text-center text-[11px] text-white/40">Press 1–{step.options.length} or tap</p>}
              </div>
            ) : step?.kind === "snapshot" ? (
              <div className="mx-auto max-w-md rounded-2xl bg-black/68 p-4 text-center ring-1 ring-white/12 backdrop-blur-md">
                <Camera className="mx-auto size-6 text-[#ffca7a]" />
                <div className="mt-1 font-serif text-lg italic">{step.label}</div>
                <p className="mt-1 text-sm text-white/70">{step.caption}</p>
                <div className="mt-3 flex justify-center gap-2">
                  <button onClick={() => doSnapshot(true)} disabled={!canDrive} className="rounded-full bg-white px-5 py-2 text-sm font-bold text-black disabled:opacity-50">Take the snapshot</button>
                  <button onClick={() => doSnapshot(false)} disabled={!canDrive} className="rounded-full bg-white/15 px-5 py-2 text-sm font-semibold disabled:opacity-50">Move on</button>
                </div>
                {inParty && !isHost && <p className="mt-2 text-[11px] text-white/45">The host decides. Snapshots are shared with the party.</p>}
              </div>
            ) : null}
          </div>

          {/* solo Second Thought flash */}
          {flashOpen && !inParty && (
            <div className="absolute inset-0 z-20 grid place-items-center bg-[#1a0505]/85 p-5 backdrop-blur-[2px]">
              <div className="max-w-md text-center">
                <div className="text-[11px] font-black tracking-[0.3em] text-[#ff9d8a] uppercase">Second Thought</div>
                <p className="mt-3 font-serif text-xl leading-relaxed text-white/95 italic">{state.lastFlash}</p>
                <p className="mt-3 text-xs text-white/60">Once this episode, you may step back and choose differently. This is the moment.</p>
                <div className="mt-5 flex justify-center gap-2">
                  <button onClick={() => { applyState(useSecondThought(stateRef.current)); setFlashOpen(false); }} className="rounded-full bg-[#ff9d8a] px-5 py-2.5 text-sm font-black text-black">
                    Choose again
                  </button>
                  <button onClick={() => { setFlashOpen(false); setState((s) => ({ ...s, hingeBackup: null, lastFlash: null })); }} className="rounded-full bg-white/15 px-5 py-2.5 text-sm font-semibold">
                    Keep this choice
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* party flash / rewind vote */}
          {inParty && phase === "flash" && (
            <div className="absolute inset-0 z-20 grid place-items-center bg-[#1a0505]/85 p-5 backdrop-blur-[2px]">
              <div className="max-w-md text-center">
                <div className="text-[11px] font-black tracking-[0.3em] text-[#ff9d8a] uppercase">Second Thought · party vote · {secondsLeft}s</div>
                <p className="mt-3 font-serif text-xl leading-relaxed text-white/95 italic">{flashText}</p>
                <p className="mt-3 text-xs text-white/60">The party has one Second Thought this episode. Majority votes to rewind the last choice.</p>
                <div className="mt-5 flex justify-center gap-2">
                  <button onClick={() => pickRewind(true)} className={cn("rounded-full px-5 py-2.5 text-sm font-black", myRewind === true ? "bg-[#ff9d8a] text-black" : "bg-white/15")}>Rewind ({Object.values(rewindVotes).filter(Boolean).length})</button>
                  <button onClick={() => pickRewind(false)} className={cn("rounded-full px-5 py-2.5 text-sm font-semibold", myRewind === false ? "bg-white text-black" : "bg-white/15")}>Keep it ({Object.values(rewindVotes).filter((v) => v === false).length})</button>
                </div>
              </div>
            </div>
          )}

          {hostGone && inParty && (
            <div className="absolute inset-0 z-30 grid place-items-center bg-black/85 p-5">
              <div className="max-w-sm text-center">
                <p className="font-serif text-2xl italic">The host stepped away.</p>
                <p className="mt-2 text-sm text-white/65">Party story sessions end when the host leaves — nothing is saved. Start a new session from the menu whenever you're ready.</p>
                <button onClick={leavePartySession} className="mt-4 rounded-full bg-white px-5 py-2.5 font-bold text-black">Back to menu</button>
              </div>
            </div>
          )}
        </div>
      </div>

      <style>{`
        .ls-kenburns { animation: ls-kb 26s ease-in-out infinite alternate; }
        @keyframes ls-kb { from { transform: scale(1) translateX(0); } to { transform: scale(1.07) translateX(-1.2%); } }
        .ls-grain { background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)' opacity='0.55'/%3E%3C/svg%3E"); }
      `}</style>

      {journalOpen && <JournalOverlay state={state} onClose={() => setJournalOpen(false)} />}
    </div>
  );
}

function JournalOverlay({ state, onClose }: { state: StoryState; onClose: () => void }) {
  const entries = state.journal.map((id) => JOURNAL[id]).filter(Boolean);
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/70 p-4" onClick={onClose}>
      <div className="max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-2xl bg-[#f3ead8] p-5 text-[#2a2118] shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2">
          <BookOpen className="size-5" />
          <span className="font-serif text-xl font-bold italic">Noor's journal</span>
          <button onClick={onClose} className="ml-auto grid size-8 place-items-center rounded-full hover:bg-black/10" aria-label="Close journal">
            <X className="size-4" />
          </button>
        </div>
        <p className="mt-1 text-xs text-[#2a2118]/60">Filled in as you live the night. {entries.length} {entries.length === 1 ? "entry" : "entries"} · snapshots {spotsOf(state)}/{SNAPSHOT_TOTAL}</p>
        {entries.length === 0 && <p className="mt-6 font-serif italic text-[#2a2118]/70" style={{ fontFamily: HAND }}>Nothing yet. The night is young, and so is the page.</p>}
        <div className="mt-4 space-y-5">
          {entries.map((e) => (
            <article key={e.id} className="border-b border-[#2a2118]/10 pb-4">
              <h3 className="font-serif text-lg font-bold italic">{e.title}</h3>
              <p className="mt-1 leading-relaxed" style={{ fontFamily: HAND }}>{e.body}</p>
            </article>
          ))}
        </div>
        {state.remembered.length > 0 && (
          <div className="mt-2">
            <h3 className="font-serif text-lg font-bold italic">Choices that mattered</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5" style={{ fontFamily: HAND }}>
              {state.remembered.map((r) => <li key={r}>{r}</li>)}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

function EndCard({ state, endings, inParty, onMenu, onReplay }: { state: StoryState; endings: string[]; inParty: boolean; onMenu: () => void; onReplay: () => void }) {
  return (
    <div className="mx-auto max-w-lg rounded-3xl bg-black/72 p-5 text-center ring-1 ring-white/12 backdrop-blur-md">
      <div className="text-[11px] font-black tracking-[0.3em] text-[#ffca7a] uppercase">{state.ending === "dawn" ? "Ending · The Long Way Home" : "Ending · What the Tide Left"}</div>
      <p className="mt-2 text-sm text-white/75">
        Snapshots {spotsOf(state)}/{SNAPSHOT_TOTAL} · Journal {state.journal.length} entries · Bond with Cass: {state.bond >= 3 ? "rebuilt" : state.bond >= 0 ? "bruised, standing" : "fractured — this time"}
      </p>
      {state.remembered.length > 0 && (
        <ul className="mx-auto mt-3 max-w-sm space-y-1 text-left text-xs text-white/60">
          {state.remembered.map((r) => <li key={r}>✦ {r}</li>)}
        </ul>
      )}
      <p className="mt-3 text-[11px] text-white/45">Endings found: {endings.length}/2 · Episode 2, “Thaw”, is in the works.</p>
      <div className="mt-4 flex justify-center gap-2">
        {!inParty && <button onClick={onReplay} className="rounded-full bg-white px-5 py-2.5 text-sm font-bold text-black">Play it another way</button>}
        <button onClick={onMenu} className="rounded-full bg-white/15 px-5 py-2.5 text-sm font-semibold">{inParty ? "Leave session" : "Menu"}</button>
      </div>
    </div>
  );
}
