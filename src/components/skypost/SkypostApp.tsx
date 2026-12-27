"use client";

// Skypost — the screens round the game: the title, the counters during a
// run, pause, the end of a run, missions and upgrades. The run itself is
// drawn by engine.ts (three.js), loaded only in the browser; the rules and
// what is kept on the device are in src/lib/skypost.ts.

import { useCallback, useEffect, useRef, useState } from "react";
import { Bird, Check, ChevronsUp, House, Magnet, Music, Pause, Play, RotateCcw, Shield, Shirt, Star, Store, Target, Volume2, VolumeX, Wind, X } from "lucide-react";
import {
  BOARD_PACKS, BOARD_SKINS, COURIERS, HOUSES, MAX_BOARDS, MAX_LEVEL, MISSION_SETS, OUTFITS, RENT, SAVE_KEY, UPGRADE_COST, UPGRADE_KINDS,
  type Action, type CourierId, type HouseId, type OutfitId, type PowerKind, type Save, type SkinId, type UpgradeKind,
  bankRun, buyBoards, buyHouse, buyUpgrade, newSave, openMissions, parseSave, pickCourier, pickOutfit, pickSkin, startMult, swipeAction, upgradeSeconds,
} from "@/lib/skypost";
import { haptic } from "@/lib/haptics";
import type { Hud, RunResult, SkypostGame } from "./engine";

type Screen = "loading" | "menu" | "run" | "pause" | "over" | "nogl";

const POWER: Record<UpgradeKind, { name: string; what: string }> = {
  magnet: { name: "Magnet", what: "Stars fly in from every lane." },
  shield: { name: "Bubble", what: "Takes one knock for Pip." },
  double: { name: "Double", what: "Every star counts twice." },
  kite: { name: "Kite", what: "Lifts the courier over everything, along a ribbon of stars." },
  board: { name: "Skyboard", what: "Floats over gaps and takes one knock." },
};

/** The Skyboard, seen from the side: a plank with a turned-up nose and a fin. */
function BoardIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.5 14.5h15.5c2 0 3.2-1.2 3.6-3.2" />
      <path d="M7 14.5v3" />
      <path d="M5.5 19.5c1.3-.9 2.6-.9 3.9 0s2.6.9 3.9 0 2.6-.9 3.9 0" opacity="0.55" />
    </svg>
  );
}

function PowerIcon({ kind, size = 18 }: { kind: UpgradeKind; size?: number }) {
  if (kind === "board") return <BoardIcon size={size} />;
  if (kind === "magnet") return <Magnet size={size} />;
  if (kind === "shield") return <Shield size={size} />;
  if (kind === "double") return <ChevronsUp size={size} />;
  return <Wind size={size} />;
}

const fmt = (n: number) => Math.floor(n).toLocaleString("en-US");
const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;
const SHEET = { missions: "Missions", upgrades: "Upgrades", shop: "Shop", town: "Post Town", staff: "Couriers" } as const;

function Price({ n }: { n: number }) {
  return (
    <>
      <Star size={11} fill="currentColor" /> {fmt(n)}
    </>
  );
}

interface EndCard {
  result: RunResult;
  done: string[];
  rankUp: boolean;
  newBest: boolean;
  /** stars the houses of Post Town paid on top */
  rent: number;
}

export default function SkypostApp() {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<SkypostGame | null>(null);
  const [screen, setScreen] = useState<Screen>("loading");
  const screenRef = useRef<Screen>("loading");
  screenRef.current = screen;
  const [save, setSave] = useState<Save>(newSave);
  const saveRef = useRef(save);
  saveRef.current = save;
  const [hud, setHud] = useState<Hud>({ score: 0, stars: 0, mult: 1, metres: 0, powers: [], board: null, boards: 0 });
  const [note, setNote] = useState<{ id: number; text: string; tone: string } | null>(null);
  const [end, setEnd] = useState<EndCard | null>(null);
  const [sheet, setSheet] = useState<"missions" | "upgrades" | "shop" | "town" | "staff" | null>(null);
  /** the staff board's pictures: drawn the first time the board is opened */
  const [faces, setFaces] = useState<Partial<Record<CourierId, string>>>({});
  const [teach, setTeach] = useState(false);
  /** true where there is a keyboard and no touch screen: the first-run hints name keys there */
  const [keys, setKeys] = useState(false);
  const teachRef = useRef(false);
  const noteTimer = useRef(0);
  const teachTimer = useRef(0);
  const seedRef = useRef<number | undefined>(undefined);

  const keep = useCallback((next: Save) => {
    setSave(next);
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(next));
    } catch {
      /* storage is off: the run still counts for this visit */
    }
  }, []);

  // The game: made once, in the browser, on this canvas.
  useEffect(() => {
    let dead = false;
    let game: SkypostGame | null = null;
    let stored = newSave();
    try {
      stored = parseSave(window.localStorage.getItem(SAVE_KEY));
    } catch {
      /* storage is off */
    }
    setSave(stored);
    setKeys(!window.matchMedia("(pointer: coarse)").matches && !("ontouchstart" in window));
    const say = (text: string, tone: string) => {
      window.clearTimeout(noteTimer.current);
      setNote({ id: Date.now(), text, tone });
      noteTimer.current = window.setTimeout(() => setNote(null), 1700);
    };
    import("./engine")
      .then(({ SkypostGame }) => {
        if (dead || !canvasRef.current || !rootRef.current) return;
        // a browser check that names a seed gets the same surroundings every time, not only the same course
        const asked = new URLSearchParams(window.location.search);
        const scenerySeed = asked.has("probe") && asked.has("seed") ? Number(asked.get("seed")) || 1 : undefined;
        game = new SkypostGame(canvasRef.current, {
          hud: setHud,
          over: (result) => {
            const banked = bankRun(saveRef.current, result.run, result.score);
            keep({ ...banked.save, taught: true });
            setEnd({ result, done: banked.done, rankUp: banked.rankUp, newBest: banked.newBest && result.score > 0, rent: banked.rent });
            setScreen("over");
          },
          feel: (kind) => {
            if (kind === "knock") haptic.heavy();
            else if (kind === "gate") haptic.success();
            else haptic.medium();
          },
          note: (kind, text) => {
            if (kind === "place") {
              if (!teachRef.current) say(text, "place");
            } else if (kind === "word") say(text, "power");
            else if (kind === "gate") say(`Gate ${text} · delivered!`, "gate");
            else say(POWER[text as PowerKind]?.name ?? text, "power");
          },
        }, scenerySeed);
        gameRef.current = game;
        const fit = () => {
          const el = rootRef.current;
          if (el && game) game.setSize(el.clientWidth, el.clientHeight, window.devicePixelRatio || 1);
        };
        fit();
        const watch = new ResizeObserver(fit);
        watch.observe(rootRef.current);
        window.addEventListener("orientationchange", fit);
        game.setSound(stored.music, stored.sound);
        game.setCourier(stored.courier);
        game.wear(stored.outfit, stored.skin);
        game.setTown(stored.houses);
        // ?probe: a browser check drives the game itself, with the clock stopped until it moves it.
        const query = new URLSearchParams(window.location.search);
        if (query.has("probe")) {
          if (query.has("seed")) seedRef.current = Number(query.get("seed")) || 1;
          game.hold();
          (window as unknown as { __skypost?: SkypostGame }).__skypost = game;
          // the same check can ask for every courier's picture, from the front or from behind
          (window as unknown as { __skypostFaces?: unknown }).__skypostFaces = (size: number, view: "front" | "back") => import("./portraits").then((m) => m.drawPortraits(size, view));
        }
        setScreen("menu");
        cleanup = () => {
          watch.disconnect();
          window.removeEventListener("orientationchange", fit);
        };
      })
      .catch(() => {
        if (!dead) setScreen("nogl");
      });
    let cleanup = () => {};
    return () => {
      dead = true;
      cleanup();
      window.clearTimeout(noteTimer.current);
      window.clearTimeout(teachTimer.current);
      game?.dispose();
      gameRef.current = null;
    };
  }, [keep]);

  const play = useCallback(() => {
    const game = gameRef.current;
    if (!game) return;
    setEnd(null);
    setSheet(null);
    setNote(null);
    setHud({ score: 0, stars: 0, mult: startMult(saveRef.current), metres: 0, powers: [], board: null, boards: saveRef.current.boards });
    // a first run opens with the three swipes, one after another, where the place name would be
    teachRef.current = !saveRef.current.taught;
    setTeach(teachRef.current);
    if (teachRef.current) {
      window.clearTimeout(teachTimer.current);
      teachTimer.current = window.setTimeout(() => {
        teachRef.current = false;
        setTeach(false);
      }, 5800);
    }
    game.start(saveRef.current, seedRef.current);
    setScreen("run");
  }, []);

  const pause = useCallback(() => {
    if (screenRef.current !== "run") return;
    gameRef.current?.pause();
    setScreen("pause");
  }, []);
  const resume = useCallback(() => {
    gameRef.current?.resume();
    setScreen("run");
  }, []);
  const home = useCallback(() => {
    gameRef.current?.toMenu();
    setEnd(null);
    setScreen("menu");
  }, []);

  // Keys, and stepping away from the game.
  useEffect(() => {
    const keys: Record<string, Action> = { ArrowLeft: "left", a: "left", A: "left", ArrowRight: "right", d: "right", D: "right", ArrowUp: "jump", w: "jump", W: "jump", " ": "jump", ArrowDown: "slide", s: "slide", S: "slide" };
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const game = gameRef.current;
      if (!game) return;
      game.wake();
      if (e.key === "Escape" || e.key === "p" || e.key === "P") {
        if (screenRef.current === "run") pause();
        else if (screenRef.current === "pause") resume();
        return;
      }
      if ((e.key === "Enter" || e.key === " ") && (screenRef.current === "menu" || screenRef.current === "over") && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        play();
        return;
      }
      const a = keys[e.key];
      if (a && screenRef.current === "run") {
        e.preventDefault();
        game.action(a);
      } else if ((e.key === "b" || e.key === "B" || e.key === "Shift") && screenRef.current === "run") game.useBoard();
    };
    const onHide = () => {
      if (document.hidden) pause();
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("blur", onHide);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("blur", onHide);
    };
  }, [pause, play, resume]);

  // Swipes: the action fires as soon as the finger has gone far enough, not when it lifts.
  const touch = useRef<{ id: number; x: number; y: number; fired: boolean } | null>(null);
  const onDown = (e: React.PointerEvent) => {
    gameRef.current?.wake();
    if (screenRef.current !== "run" || (e.target as HTMLElement).closest("button")) return;
    touch.current = { id: e.pointerId, x: e.clientX, y: e.clientY, fired: false };
  };
  const onMove = (e: React.PointerEvent) => {
    const t = touch.current;
    if (!t || t.id !== e.pointerId || t.fired) return;
    const a = swipeAction(e.clientX - t.x, e.clientY - t.y);
    if (!a) return;
    t.fired = true;
    gameRef.current?.action(a);
  };
  const lastTap = useRef(0);
  const onUp = (e: React.PointerEvent) => {
    const t = touch.current;
    if (t?.id !== e.pointerId) return;
    touch.current = null;
    if (t.fired) return;
    // a tap, not a swipe: two in quick succession step onto a Skyboard
    const now = performance.now();
    if (now - lastTap.current < 320) {
      lastTap.current = 0;
      gameRef.current?.useBoard();
    } else lastTap.current = now;
  };

  const toggle = (what: "music" | "sound") => {
    const next = { ...save, [what]: !save[what] };
    keep(next);
    gameRef.current?.setSound(next.music, next.sound);
    gameRef.current?.click();
  };
  /** A purchase or a pick in a sheet: keep it, show it on Pip and in the town at once, and chime. */
  const spend = (next: Save | null, bought = true) => {
    if (!next) return;
    keep(next);
    gameRef.current?.setCourier(next.courier);
    gameRef.current?.wear(next.outfit, next.skin);
    gameRef.current?.setTown(next.houses);
    if (bought) gameRef.current?.chime();
    else gameRef.current?.click();
  };
  const upgrade = (kind: UpgradeKind) => spend(buyUpgrade(save, kind));
  const pack = (i: number) => spend(buyBoards(save, i));
  const skin = (id: SkinId) => spend(pickSkin(save, id), !save.skins.includes(id));
  const outfit = (id: OutfitId) => spend(pickOutfit(save, id), !save.outfits.includes(id));
  const house = (id: HouseId) => spend(buyHouse(save, id));
  const hire = (id: CourierId) => spend(pickCourier(save, id), !save.couriers.includes(id));
  const who = COURIERS.find((c) => c.id === save.courier) ?? COURIERS[0];
  const staffOpen = sheet === "staff";
  useEffect(() => {
    if (!staffOpen || faces.pip) return;
    let gone = false;
    void import("./portraits").then(({ drawPortraits }) => {
      if (!gone) setFaces(drawPortraits());
    });
    return () => {
      gone = true;
    };
  }, [staffOpen, faces.pip]);

  const missions = openMissions(save);
  const inRun = screen === "run" || screen === "pause" || screen === "over";

  return (
    <div ref={rootRef} className="sky-root" data-screen={screen} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
      <canvas ref={canvasRef} className="sky-canvas" aria-label={`Skypost: ${who.name} runs the boardwalk between the islands`} />

      {screen === "loading" ? (
        <div className="sky-center">
          <p className="sky-wait">Packing the mailbag…</p>
        </div>
      ) : null}
      {screen === "nogl" ? (
        <div className="sky-center">
          <div className="sky-card">
            <h2>Skypost can&apos;t start here</h2>
            <p>This browser has 3D graphics switched off or does not support them. Skypost needs WebGL to draw the islands.</p>
          </div>
        </div>
      ) : null}

      {inRun ? (
        <div className="sky-hud" aria-live="off">
          <div className="sky-pill sky-stars" aria-label={`${hud.stars} stars`}>
            <Star size={17} fill="currentColor" />
            <b>{fmt(hud.stars)}</b>
          </div>
          <div className="sky-score">
            <b>{fmt(hud.score)}</b>
            <span>
              <i className="sky-mult">×{hud.mult}</i>
              {fmt(hud.metres)} m
            </span>
          </div>
          <button type="button" className="sky-round" onClick={pause} aria-label="Pause" disabled={screen !== "run"}>
            <Pause size={20} fill="currentColor" />
          </button>
          {hud.powers.length || hud.board ? (
            <div className="sky-powers">
              {hud.board ? (
                <div className="sky-power" data-kind="board" aria-label={`Skyboard: ${Math.ceil(hud.board.left)} seconds left`}>
                  <BoardIcon size={16} />
                  <span className="sky-power-bar">
                    <i style={{ transform: `scaleX(${Math.max(0, Math.min(1, hud.board.left / hud.board.of))})` }} />
                  </span>
                </div>
              ) : null}
              {hud.powers.map((p) => (
                <div key={p.kind} className="sky-power" data-kind={p.kind} aria-label={`${POWER[p.kind].name}: ${Math.ceil(p.left)} seconds left`}>
                  <PowerIcon kind={p.kind} size={16} />
                  <span className="sky-power-bar">
                    <i style={{ transform: `scaleX(${Math.max(0, Math.min(1, p.left / p.of))})` }} />
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {screen === "run" && (hud.boards > 0 || hud.board) ? (
        <button type="button" className="sky-board" onClick={() => gameRef.current?.useBoard()} disabled={!!hud.board || hud.boards <= 0} aria-label={hud.board ? "Riding a Skyboard" : `Ride a Skyboard: ${hud.boards} left`}>
          <BoardIcon size={26} />
          <b>{hud.boards}</b>
        </button>
      ) : null}

      {note && screen === "run" ? (
        <div key={note.id} className="sky-note" data-tone={note.tone} role="status">
          {note.text}
        </div>
      ) : null}

      {teach && screen === "run" ? (
        <div className="sky-teach" role="status">
          <span>{keys ? "↑ or Space to hop" : "Swipe up to hop"}</span>
          <span>{keys ? "← and → to change lanes" : "Swipe sideways to change lanes"}</span>
          <span>{keys ? "↓ to belly-slide" : "Swipe down to belly-slide"}</span>
        </div>
      ) : null}

      {screen === "menu" ? (
        <div className="sky-menu">
          <header className="sky-menu-top">
            <div className="sky-wallet">
              <span className="sky-pill sky-stars">
                <Star size={16} fill="currentColor" />
                <b>{fmt(save.stars)}</b>
              </span>
              {save.best > 0 ? <span className="sky-pill">Best {fmt(save.best)}</span> : null}
            </div>
            <div className="sky-switches">
              <button type="button" className="sky-round sky-round-sm" onClick={() => toggle("music")} aria-label={save.music ? "Music is on" : "Music is off"} aria-pressed={save.music}>
                <Music size={17} className={save.music ? "" : "is-off"} />
              </button>
              <button type="button" className="sky-round sky-round-sm" onClick={() => toggle("sound")} aria-label={save.sound ? "Sound is on" : "Sound is off"} aria-pressed={save.sound}>
                {save.sound ? <Volume2 size={17} /> : <VolumeX size={17} />}
              </button>
            </div>
          </header>
          <div className="sky-title">
            <h1>Skypost</h1>
            <p>{who.name} has mail for every island. Mind the gaps.</p>
          </div>
          <div className="sky-menu-foot">
            <button type="button" className="sky-play" onClick={play}>
              <Play size={24} fill="currentColor" /> Run
            </button>
            <button type="button" className="sky-ticket sky-ticket-wide" onClick={() => setSheet("staff")}>
              <Bird size={18} />
              <span>
                {who.name} the {who.kind.toLowerCase()}
                <small>
                  Couriers · {save.couriers.length} of {COURIERS.length} hired
                </small>
              </span>
            </button>
            <div className="sky-menu-row">
              <button type="button" className="sky-ticket" onClick={() => setSheet("missions")}>
                <Target size={18} />
                <span>
                  Missions
                  <small>{missions.length ? `Rank ${save.rank + 1} · starts ×${startMult(save)}` : "All delivered"}</small>
                </span>
              </button>
              <button type="button" className="sky-ticket" onClick={() => setSheet("upgrades")}>
                <ChevronsUp size={18} />
                <span>
                  Upgrades
                  <small>Longer power-ups</small>
                </span>
              </button>
              <button type="button" className="sky-ticket" onClick={() => setSheet("shop")}>
                <Store size={18} />
                <span>
                  Shop
                  <small>
                    {save.boards} board{save.boards === 1 ? "" : "s"} · outfits
                  </small>
                </span>
              </button>
              <button type="button" className="sky-ticket" onClick={() => setSheet("town")}>
                <House size={18} />
                <span>
                  Post Town
                  <small>
                    {save.houses.length} of {HOUSES.length} houses
                  </small>
                </span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {screen === "pause" ? (
        <div className="sky-center sky-veil">
          <div className="sky-card">
            <h2>Paused</h2>
            <p>
              {fmt(hud.metres)} m · {fmt(hud.stars)} stars · ×{hud.mult}
            </p>
            <button type="button" className="sky-play" onClick={resume}>
              <Play size={22} fill="currentColor" /> Carry on
            </button>
            <div className="sky-menu-row">
              <button type="button" className="sky-ticket sky-ticket-plain" onClick={play}>
                <RotateCcw size={17} /> Start again
              </button>
              <button type="button" className="sky-ticket sky-ticket-plain" onClick={home}>
                <X size={17} /> Leave
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {screen === "over" && end ? (
        <div className="sky-center sky-veil">
          <div className="sky-card">
            <p className="sky-over-why">{end.result.cause === "fell" ? "Through the gap and into the clouds" : end.result.cause === "beam" ? "Bonked on a sign beam" : end.result.cause === "barrel" ? "Bowled over by a barrel" : end.result.cause === "pillar" ? "Flat against a chimney" : "Tripped over lost parcels"}</p>
            <h2 className="sky-over-score">{fmt(end.result.score)}</h2>
            {end.newBest ? <p className="sky-badge">New best</p> : <p className="sky-over-best">Best {fmt(save.best)}</p>}
            <dl className="sky-over-stats">
              <div>
                <dt>Distance</dt>
                <dd>{fmt(end.result.run.metres)} m</dd>
              </div>
              <div>
                <dt>Stars</dt>
                <dd>+{fmt(end.result.run.stars)}</dd>
              </div>
              <div>
                <dt>Gates</dt>
                <dd>{end.result.run.gates}</dd>
              </div>
            </dl>
            {end.done.length || end.rankUp || end.rent > 0 ? (
              <ul className="sky-over-done">
                {end.rent > 0 ? (
                  <li className="is-rent">
                    <House size={15} /> Post Town paid +{fmt(end.rent)} stars
                  </li>
                ) : null}
                {end.done.map((d) => (
                  <li key={d}>
                    <Target size={15} /> {d}
                  </li>
                ))}
                {end.rankUp ? <li className="is-rank">Rank up: every run now starts at ×{startMult(save)}</li> : null}
              </ul>
            ) : null}
            <button type="button" className="sky-play" onClick={play}>
              <RotateCcw size={22} /> Run again
            </button>
            <button type="button" className="sky-link" onClick={home}>
              Back to the title
            </button>
          </div>
        </div>
      ) : null}

      {sheet ? (
        <div className="sky-center sky-veil" onPointerDown={(e) => e.target === e.currentTarget && setSheet(null)}>
          <div className="sky-card sky-sheet" role="dialog" aria-modal="true" aria-label={SHEET[sheet]}>
            <header>
              <h2>{SHEET[sheet]}</h2>
              <span className="sky-pill sky-stars sky-purse">
                <Star size={15} fill="currentColor" />
                <b>{fmt(save.stars)}</b>
              </span>
              <button type="button" className="sky-round sky-round-sm" onClick={() => setSheet(null)} aria-label="Close">
                <X size={17} />
              </button>
            </header>
            {sheet === "missions" ? (
              missions.length ? (
                <>
                  <p>
                    Finish all three to reach rank {save.rank + 2}: every run then starts at ×{Math.min(5, startMult(save) + 1)}. Set {save.set + 1} of {MISSION_SETS.length}.
                  </p>
                  <ul className="sky-missions">
                    {missions.map((m, i) => {
                      const got = Math.min(m.goal, save.progress[i]);
                      return (
                        <li key={m.id} className={got >= m.goal ? "is-done" : ""}>
                          <span>{m.text}</span>
                          <b>
                            {fmt(got)} / {fmt(m.goal)}
                          </b>
                          <span className="sky-bar">
                            <i style={{ transform: `scaleX(${got / m.goal})` }} />
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </>
              ) : (
                <p>Every mission is delivered. Each run starts at ×5, the highest there is.</p>
              )
            ) : sheet === "upgrades" ? (
              <>
                <p>Each level makes a power-up, or a Skyboard, last longer.</p>
                <ul className="sky-upgrades">
                  {UPGRADE_KINDS.map((k) => {
                    const level = save.levels[k];
                    const cost = level < MAX_LEVEL ? UPGRADE_COST[level] : null;
                    return (
                      <li key={k} data-kind={k}>
                        <span className="sky-up-icon">
                          <PowerIcon kind={k} size={20} />
                        </span>
                        <span className="sky-up-text">
                          <b>{POWER[k].name}</b>
                          <small>
                            {POWER[k].what} {upgradeSeconds(k, level)} s{cost !== null ? ` → ${upgradeSeconds(k, level + 1)} s` : ""}
                          </small>
                          <span className="sky-pips" aria-label={`Level ${level} of ${MAX_LEVEL}`}>
                            {Array.from({ length: MAX_LEVEL }, (_, i) => (
                              <i key={i} className={i < level ? "is-on" : ""} />
                            ))}
                          </span>
                        </span>
                        {cost !== null ? (
                          <button type="button" className="sky-buy" onClick={() => upgrade(k)} disabled={save.stars < cost}>
                            <Star size={14} fill="currentColor" /> {fmt(cost)}
                          </button>
                        ) : (
                          <span className="sky-buy is-max">Max</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </>
            ) : sheet === "staff" ? (
              <>
                <p>
                  <b>{who.name}</b> the {who.kind.toLowerCase()} is on the round. {who.line} Hire the others with stars: every courier runs, jumps and slides alike.
                </p>
                <ul className="sky-staff">
                  {COURIERS.map((c) => {
                    const owned = save.couriers.includes(c.id);
                    const on = save.courier === c.id;
                    return (
                      <li key={c.id}>
                        <button type="button" className={`sky-staffer${on ? " is-on" : ""}${owned ? "" : " is-out"}`} onClick={() => hire(c.id)} disabled={!owned && save.stars < c.cost} aria-pressed={on} title={c.line}>
                          <span className="sky-face" style={faces[c.id] ? { backgroundImage: `url(${faces[c.id]})` } : undefined} />
                          <b>{c.name}</b>
                          <i>{c.kind}</i>
                          <small>{on ? "On the round" : owned ? "Hired" : <Price n={c.cost} />}</small>
                          {on ? <Check size={15} className="sky-look-tick" /> : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            ) : sheet === "shop" ? (
              <>
                <h3>Skyboards</h3>
                <p>
                  A board floats over gaps and takes one knock. Tap the board button in a run, or double-tap the screen. In the bag: <b>{save.boards}</b>.
                </p>
                <ul className="sky-packs">
                  {BOARD_PACKS.map((pk, i) => (
                    <li key={pk.n}>
                      <span className="sky-up-icon" data-kind="board">
                        <BoardIcon size={20} />
                      </span>
                      <b>
                        {pk.n} board{pk.n === 1 ? "" : "s"}
                      </b>
                      <button type="button" className="sky-buy" onClick={() => pack(i)} disabled={save.stars < pk.cost || save.boards + pk.n > MAX_BOARDS}>
                        <Star size={14} fill="currentColor" /> {fmt(pk.cost)}
                      </button>
                    </li>
                  ))}
                </ul>
                <h3>Board designs</h3>
                <ul className="sky-looks">
                  {BOARD_SKINS.map((k) => {
                    const owned = save.skins.includes(k.id);
                    const on = save.skin === k.id;
                    return (
                      <li key={k.id}>
                        <button type="button" className={`sky-look${on ? " is-on" : ""}`} onClick={() => skin(k.id)} disabled={!owned && save.stars < k.cost} aria-pressed={on}>
                          <span className="sky-swatch sky-swatch-board" style={{ background: hex(k.deck), borderColor: hex(k.rail) }}>
                            <i style={{ background: hex(k.stripe) }} />
                          </span>
                          <b>{k.name}</b>
                          <small>{on ? "In use" : owned ? "Owned" : <Price n={k.cost} />}</small>
                          {on ? <Check size={15} className="sky-look-tick" /> : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <h3>
                  <Shirt size={16} /> Outfits
                </h3>
                <ul className="sky-looks">
                  {OUTFITS.map((o) => {
                    const owned = save.outfits.includes(o.id);
                    const on = save.outfit === o.id;
                    return (
                      <li key={o.id}>
                        <button type="button" className={`sky-look${on ? " is-on" : ""}`} onClick={() => outfit(o.id)} disabled={!owned && save.stars < o.cost} aria-pressed={on}>
                          <span className="sky-swatch sky-swatch-outfit">
                            <i style={{ background: hex(o.cap) }} />
                            <i style={{ background: hex(o.scarf) }} />
                            <i style={{ background: hex(o.bag) }} />
                          </span>
                          <b>{o.name}</b>
                          <small>{on ? "Wearing" : owned ? "Owned" : <Price n={o.cost} />}</small>
                          {on ? <Check size={15} className="sky-look-tick" /> : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            ) : (
              <>
                <p>
                  Buy houses for Pip&apos;s home island. Each one changes the game for good, and every house pays {Math.round(RENT * 100)}% of a run&apos;s stars on top
                  {save.houses.length ? <>: yours pay <b>{Math.round(RENT * 100 * save.houses.length)}%</b> now.</> : "."}
                </p>
                <ul className="sky-houses">
                  {HOUSES.map((h) => {
                    const owned = save.houses.includes(h.id);
                    return (
                      <li key={h.id} className={owned ? "is-owned" : ""}>
                        <span className="sky-up-icon" data-house={h.id}>
                          <House size={20} />
                        </span>
                        <span className="sky-up-text">
                          <b>{h.name}</b>
                          <small>{h.perk}</small>
                        </span>
                        {owned ? (
                          <span className="sky-buy is-max">
                            <Check size={15} /> Yours
                          </span>
                        ) : (
                          <button type="button" className="sky-buy" onClick={() => house(h.id)} disabled={save.stars < h.cost}>
                            <Star size={14} fill="currentColor" /> {fmt(h.cost)}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
