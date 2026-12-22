"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Gauge, Timer, TimerReset, Waves } from "lucide-react";
import AppFrame from "./AppFrame";
import {
  MIX_PRESETS, SOUND_LAYERS, dbFromRms, estimateDbSpl, formatStopwatch, intervalPhaseAt,
  intervalTotalSec, lapExtremes, lapFromTotals, loudnessLabel, mixGain, parseMix, peakDecay,
  type IntervalConfig,
} from "@/lib/appTools2";

type P = { onBack: () => void; mobile?: boolean };
const bigBtn = "rounded-full bg-accent px-6 py-3 font-bold text-white active:opacity-80 disabled:opacity-40";
const ghostBtn = "rounded-full bg-hover px-5 py-3 font-semibold active:opacity-80 disabled:opacity-40";

// ── Stopwatch & laps ──────────────────────────────────────────────────────
export function StopwatchApp({ onBack, mobile }: P) {
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [totals, setTotals] = useState<number[]>([]);
  const startRef = useRef(0);
  const baseRef = useRef(0);

  useEffect(() => {
    if (!running) return;
    startRef.current = performance.now();
    const t = setInterval(() => setElapsed(baseRef.current + (performance.now() - startRef.current)), 31);
    return () => clearInterval(t);
  }, [running]);

  const toggle = () => {
    if (running) {
      baseRef.current = elapsed;
      setRunning(false);
    } else setRunning(true);
  };
  const reset = () => { setRunning(false); baseRef.current = 0; setElapsed(0); setTotals([]); };
  const laps = lapFromTotals(totals);
  const ex = lapExtremes(laps);
  return (
    <AppFrame title="Stopwatch & laps" Icon={Timer} iconClass="text-[#57f287]" mobile={mobile} onBack={onBack}>
      <div className="rounded-2xl bg-side p-6 text-center">
        <div className="font-mono text-5xl font-black tabular-nums sm:text-6xl">{formatStopwatch(elapsed)}</div>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button className={bigBtn} onClick={toggle}>{running ? "Pause" : elapsed ? "Resume" : "Start"}</button>
          <button className={ghostBtn} disabled={!running && !elapsed} onClick={() => running && setTotals((t) => [...t, elapsed])}>Lap</button>
          <button className={ghostBtn} disabled={!elapsed && !totals.length} onClick={reset}>Reset</button>
        </div>
      </div>
      {laps.length > 0 && (
        <div className="mt-3 space-y-1.5">
          {[...laps].reverse().map((l) => (
            <div key={l.n} className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm ${laps.length > 1 && l.n === ex.fastest?.n ? "bg-emerald-500/15" : laps.length > 1 && l.n === ex.slowest?.n ? "bg-rose-500/15" : "bg-side"}`}>
              <span className="font-bold text-sub">Lap {l.n}</span>
              <span className="flex-1 font-mono tabular-nums">{formatStopwatch(l.splitMs)}</span>
              <span className="font-mono text-sub tabular-nums">{formatStopwatch(l.totalMs)}</span>
              {laps.length > 1 && l.n === ex.fastest?.n && <span className="text-xs font-bold text-emerald-300">fastest</span>}
              {laps.length > 1 && l.n === ex.slowest?.n && <span className="text-xs font-bold text-rose-300">slowest</span>}
            </div>
          ))}
        </div>
      )}
      <p className="mt-3 text-sm text-sub">For timing takes, drills and soundcheck turnarounds. Laps stay on this device.</p>
    </AppFrame>
  );
}

// ── Sound Meter ───────────────────────────────────────────────────────────
export function SoundMeterApp({ onBack, mobile }: P) {
  const [on, setOn] = useState(false);
  const [db, setDb] = useState(-80);
  const [peak, setPeak] = useState(-80);
  const [error, setError] = useState<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef(0);
  const lastRef = useRef(0);

  const stop = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setOn(false);
  }, []);
  useEffect(() => stop, [stop]);

  const start = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      src.connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      lastRef.current = performance.now();
      const loop = () => {
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += v * v;
        const current = dbFromRms(Math.sqrt(sum / buf.length));
        const now = performance.now();
        setDb(current);
        setPeak((p) => peakDecay(p, current, now - lastRef.current));
        lastRef.current = now;
        rafRef.current = requestAnimationFrame(loop);
      };
      loop();
      setOn(true);
    } catch {
      setError("Microphone unavailable — allow mic access to measure the room.");
    }
  };
  const spl = estimateDbSpl(db);
  const peakSpl = estimateDbSpl(peak);
  return (
    <AppFrame title="Sound meter" Icon={Gauge} iconClass="text-[#f59e0b]" mobile={mobile} onBack={onBack}>
      <div className="rounded-2xl bg-side p-6 text-center">
        <div className="text-6xl font-black tabular-nums">{on ? spl : "—"}<span className="text-2xl text-sub"> dB</span></div>
        <div className="mt-1 text-sm font-semibold text-sub">{on ? loudnessLabel(spl) : "Tap start and hold the phone where you listen"}</div>
        <div className="mx-auto mt-4 h-3 max-w-md overflow-hidden rounded-full bg-black/30">
          <div className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-yellow-400 to-red-500 transition-[width] duration-100" style={{ width: `${on ? Math.min(100, (spl / 120) * 100) : 0}%` }} />
        </div>
        <div className="mt-2 text-xs text-sub">Peak {on ? `${peakSpl} dB` : "—"}</div>
        <div className="mt-4 flex justify-center gap-2">
          {!on ? <button className={bigBtn} onClick={() => void start()}>Start measuring</button> : <button className={ghostBtn} onClick={stop}>Stop</button>}
          {on && <button className={ghostBtn} onClick={() => setPeak(db)}>Reset peak</button>}
        </div>
        {error && <p className="mt-3 text-sm text-rose-300">{error}</p>}
      </div>
      <p className="mt-3 text-sm text-sub">An estimate from your phone's mic — great for comparing rooms and checking a rehearsal space, not a calibrated measurement. Audio never leaves the device.</p>
    </AppFrame>
  );
}

// ── Focus Sounds ──────────────────────────────────────────────────────────
type Nodes = { gain: GainNode; src: AudioBufferSourceNode | OscillatorNode; layerGain: GainNode };
export function FocusSoundsApp({ onBack, mobile }: P) {
  const [mix, setMix] = useState<Record<string, number>>(() => {
    try { return parseMix(localStorage.getItem("nexus.focusmix.v1")); } catch { return {}; }
  });
  const [playing, setPlaying] = useState(false);
  const ctxRef = useRef<AudioContext | null>(null);
  const nodesRef = useRef<Map<string, Nodes>>(new Map());

  const persist = (m: Record<string, number>) => {
    setMix(m);
    try { localStorage.setItem("nexus.focusmix.v1", JSON.stringify(m)); } catch { /* ignore */ }
  };
  const stopAll = useCallback(() => {
    for (const n of nodesRef.current.values()) {
      try { n.src.stop(); } catch { /* already stopped */ }
      n.gain.disconnect();
    }
    nodesRef.current.clear();
    void ctxRef.current?.close().catch(() => undefined);
    ctxRef.current = null;
    setPlaying(false);
  }, []);
  useEffect(() => stopAll, [stopAll]);

  const startAll = () => {
    const ctx = new AudioContext();
    ctxRef.current = ctx;
    const master = ctx.createGain();
    master.gain.value = mixGain(mix);
    master.connect(ctx.destination);
    const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02; // brown-ish base; filters shape the rest
      data[i] = (white * 0.6 + last * 3.5) * 0.5;
    }
    for (const layer of SOUND_LAYERS) {
      const vol = mix[layer.id] ?? 0;
      if (vol <= 0) continue;
      const layerGain = ctx.createGain();
      layerGain.gain.value = vol;
      layerGain.connect(master);
      let src: AudioBufferSourceNode | OscillatorNode;
      if (layer.kind === "tone") {
        src = ctx.createOscillator();
        (src as OscillatorNode).frequency.value = layer.freq ?? 100;
        (src as OscillatorNode).type = "sine";
      } else {
        src = ctx.createBufferSource();
        (src as AudioBufferSourceNode).buffer = noiseBuf;
        (src as AudioBufferSourceNode).loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = layer.id === "brown" ? "lowpass" : layer.id === "wind" ? "bandpass" : "highpass";
        filter.frequency.value = layer.id === "brown" ? 220 : layer.id === "wind" ? 500 : layer.id === "pink" ? 900 : 1400;
        src.connect(filter);
        filter.connect(layerGain);
        src.start();
        nodesRef.current.set(layer.id, { gain: layerGain, src, layerGain });
        continue;
      }
      src.connect(layerGain);
      src.start();
      nodesRef.current.set(layer.id, { gain: layerGain, src, layerGain });
    }
    setPlaying(true);
  };
  const setVol = (id: string, v: number) => {
    const next = { ...mix, [id]: v };
    if (v <= 0) delete next[id];
    persist(next);
    const node = nodesRef.current.get(id);
    if (node && ctxRef.current) node.layerGain.gain.setTargetAtTime(v, ctxRef.current.currentTime, 0.1);
  };
  return (
    <AppFrame title="Focus sounds" Icon={Waves} iconClass="text-[#38bdf8]" mobile={mobile} onBack={onBack}>
      <p className="text-sm text-sub">Mix generated rain, rumble, wind and tones to mask a noisy room while you write or mix. Generated on-device — nothing streams.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {MIX_PRESETS.map((p) => (
          <button key={p.name} className="rounded-full bg-hover px-3.5 py-2 text-sm font-semibold" onClick={() => { stopAll(); persist({ ...p.mix }); }}>{p.name}</button>
        ))}
        <button className={playing ? ghostBtn : bigBtn} onClick={() => (playing ? stopAll() : startAll())}>{playing ? "Stop" : "▶ Play mix"}</button>
      </div>
      <div className="mt-4 space-y-2">
        {SOUND_LAYERS.map((l) => (
          <div key={l.id} className="flex items-center gap-3 rounded-xl bg-side px-3 py-2.5">
            <span className="text-xl">{l.emoji}</span>
            <span className="w-28 truncate font-semibold">{l.name}</span>
            <input type="range" min={0} max={100} value={Math.round((mix[l.id] ?? 0) * 100)} onChange={(e) => setVol(l.id, Number(e.target.value) / 100)} className="flex-1" aria-label={`${l.name} volume`} />
            <span className="w-10 text-right text-sm tabular-nums text-sub">{Math.round((mix[l.id] ?? 0) * 100)}%</span>
          </div>
        ))}
      </div>
    </AppFrame>
  );
}

// ── Interval Timer ────────────────────────────────────────────────────────
export function IntervalTimerApp({ onBack, mobile }: P) {
  const [cfg, setCfg] = useState<IntervalConfig>({ workSec: 40, restSec: 20, rounds: 8, warmupSec: 10 });
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const startRef = useRef(0);
  const baseRef = useRef(0);
  const lastPhaseRef = useRef("");
  const phase = intervalPhaseAt(cfg, elapsed);

  useEffect(() => {
    if (!running) return;
    startRef.current = performance.now();
    const t = setInterval(() => setElapsed(baseRef.current + (performance.now() - startRef.current) / 1000), 200);
    return () => clearInterval(t);
  }, [running]);

  useEffect(() => {
    const key = `${phase.kind}-${phase.round}`;
    if (running && lastPhaseRef.current && lastPhaseRef.current !== key) {
      try {
        const ctx = new AudioContext();
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.value = phase.kind === "work" ? 880 : phase.kind === "done" ? 1320 : 520;
        g.gain.setValueAtTime(0.15, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
        o.connect(g); g.connect(ctx.destination);
        o.start(); o.stop(ctx.currentTime + 0.4);
        void ctx.close().catch(() => undefined);
      } catch { /* audio unavailable */ }
    }
    lastPhaseRef.current = key;
    if (phase.kind === "done") setRunning(false);
  }, [phase, running]);

  const num = (v: string) => Math.max(0, Math.floor(Number(v) || 0));
  const set = (patch: Partial<IntervalConfig>) => { setCfg((c) => ({ ...c, ...patch })); setElapsed(0); baseRef.current = 0; setRunning(false); };
  const phaseColor = phase.kind === "work" ? "bg-emerald-500/20" : phase.kind === "rest" ? "bg-sky-500/20" : phase.kind === "warmup" ? "bg-amber-500/20" : "bg-side";
  return (
    <AppFrame title="Interval timer" Icon={TimerReset} iconClass="text-[#fb7185]" mobile={mobile} onBack={onBack}>
      <div className={`rounded-2xl p-6 text-center ${phaseColor}`}>
        <div className="text-sm font-black tracking-widest uppercase">{phase.kind === "done" ? "Done 🎉" : phase.kind === "warmup" ? "Warm up" : phase.kind === "work" ? `Work · round ${phase.round}/${cfg.rounds}` : `Rest · after round ${phase.round}`}</div>
        <div className="mt-1 font-mono text-6xl font-black tabular-nums">{phase.kind === "done" ? "0" : phase.secLeft}<span className="text-2xl text-sub">s</span></div>
        <div className="mx-auto mt-3 h-2 max-w-md overflow-hidden rounded-full bg-black/30">
          <div className="h-full bg-accent transition-[width] duration-200" style={{ width: `${Math.min(100, (elapsed / intervalTotalSec(cfg)) * 100)}%` }} />
        </div>
        <div className="mt-4 flex justify-center gap-2">
          <button className={bigBtn} disabled={phase.kind === "done"} onClick={() => { if (running) { baseRef.current = elapsed; setRunning(false); } else setRunning(true); }}>{running ? "Pause" : elapsed ? "Resume" : "Start"}</button>
          <button className={ghostBtn} onClick={() => { setRunning(false); baseRef.current = 0; setElapsed(0); }}>Reset</button>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {([["warmupSec", "Warm-up (s)"], ["workSec", "Work (s)"], ["restSec", "Rest (s)"], ["rounds", "Rounds"]] as [keyof IntervalConfig, string][]).map(([k, label]) => (
          <label key={k} className="rounded-xl bg-side px-3 py-2.5 text-sm">
            <span className="text-sub">{label}</span>
            <input type="number" value={cfg[k]} min={0} max={3600} onChange={(e) => set({ [k]: num(e.target.value) })} className="mt-1 w-full rounded-lg bg-black/25 px-2 py-1.5" />
          </label>
        ))}
      </div>
      <p className="mt-3 text-sm text-sub">Total {Math.floor(intervalTotalSec(cfg) / 60)}:{String(intervalTotalSec(cfg) % 60).padStart(2, "0")} — for workouts, studio drills and vocal exercises. Beeps sound only after you press Start.</p>
    </AppFrame>
  );
}
