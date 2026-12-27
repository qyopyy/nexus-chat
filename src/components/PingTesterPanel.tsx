"use client";

import { useEffect, useState } from "react";
import { Check, ClipboardCheck, Gauge, Play, Square, X } from "lucide-react";
import {
  PING_SIM_CHECK_ADDED_MS,
  PING_SIM_CHECK_JITTER_MS,
  PING_SIM_MAX_ADDED_MS,
  PING_SIM_MAX_JITTER_MS,
  PING_SIM_PRESETS_MS,
  activePingSim,
  buildDetectionChecklist,
  canUsePingTester,
  evaluateSimulatedQuality,
  makePingSimConfig,
  pingSimRemainingMs,
  qualityBandForRtt,
  samplePingDelayMs,
  startPingTester,
  stopPingTester,
  usePingSim,
  type DetectionCheckItem,
} from "@/lib/pingSim";
import { announcePingTest } from "@/lib/call";
import { useStaffSurfacesHidden } from "@/lib/useDemoGate";
import { cn } from "@/lib/utils";

/**
 * High-Ping Tester panel (1.45.0) — founder rank 5 ONLY.
 *
 * A local QA simulation: it adds latency to THIS client only so the
 * founder can watch Nexus detect a bad connection (quality readout →
 * Poor, net-status ping grows, a "ping test" chip appears on his tile
 * for everyone else). It sends no extra traffic, touches nobody else's
 * connection, and auto-stops after 2 minutes. Rendered in Admin Ops
 * (founder section) and in the call More menu.
 */
export function PingTesterPanel({ rank, compact }: { rank: number; compact?: boolean }) {
  const demoHidden = useStaffSurfacesHidden();
  const config = usePingSim((s) => s.config);
  const [added, setAdded] = useState(600);
  const [jitter, setJitter] = useState(50);
  const [, setTick] = useState(0);
  const [checking, setChecking] = useState(false);
  const [check, setCheck] = useState<{ items: DetectionCheckItem[]; preview: boolean } | null>(null);

  const active = activePingSim();
  const running = !!active;

  // 2 Hz refresh while a run is live: countdown + sampled readout, and
  // the lazy-expiry check that clears the call chip when time runs out.
  useEffect(() => {
    if (!config) return;
    const t = setInterval(() => {
      setTick((n) => n + 1);
      if (!activePingSim()) announcePingTest();
    }, 500);
    return () => clearInterval(t);
  }, [config]);

  if (demoHidden) {
    return <p className={cn("text-sub", compact ? "px-2 py-1 text-[12px] text-white/50" : "text-sm")}>Not available on the demo account.</p>;
  }
  if (!canUsePingTester(rank)) {
    return <p className={cn("text-sub", compact ? "px-2 py-1 text-[12px] text-white/50" : "text-sm")}>Founder only — the High-Ping Tester unlocks at rank 5.</p>;
  }

  const now = Date.now();
  const remaining = active ? pingSimRemainingMs(active, now) : 0;
  const remainLabel = `${Math.floor(remaining / 60000)}:${String(Math.floor((remaining % 60000) / 1000)).padStart(2, "0")}`;
  const liveSample = active ? samplePingDelayMs(active, now) : 0;
  const liveBand = active ? qualityBandForRtt(liveSample) : null;

  const start = () => {
    if (startPingTester(rank, added, jitter)) announcePingTest();
  };
  const stop = () => {
    stopPingTester();
    announcePingTest();
  };

  /** One real /api/health measurement (raw fetch — NOT sim-delayed) + the simulated self-quality evaluation. On-device only. */
  const runCheck = async () => {
    setChecking(true);
    let real: number | null = null;
    try {
      const t0 = performance.now();
      const r = await fetch("/api/health", { cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (r.ok) {
        await r.text();
        real = Math.round(performance.now() - t0);
      }
    } catch {
      real = null;
    }
    const at = Date.now();
    const live = activePingSim();
    const cfg = live ?? makePingSimConfig(at, PING_SIM_CHECK_ADDED_MS, PING_SIM_CHECK_JITTER_MS);
    const ev = evaluateSimulatedQuality({ realRttMs: real, config: cfg, now: at });
    setCheck({
      preview: !live,
      items: buildDetectionChecklist({
        rank,
        healthReachable: real != null,
        realPingMs: real,
        simAddedMs: cfg.addedMs,
        simJitterMs: cfg.jitterMs,
        simulatedPingMs: ev.simulatedRttMs,
        band: ev.band,
        expiresInMs: cfg.expiresAt - at,
      }),
    });
    setChecking(false);
  };

  const labelCls = compact ? "text-[11px] font-bold tracking-wide text-white/50 uppercase" : "text-[11px] font-semibold tracking-wide text-sub uppercase";
  const valueCls = compact ? "text-white/85" : "";
  const sliderCls = "w-full accent-[#f0b232]";

  return (
    <div className={compact ? "px-2 py-1" : ""}>
      {running && active && (
        <div className="mb-3 flex items-start gap-2 rounded-xl bg-[#f0b232]/15 px-3 py-2 text-[12px] font-semibold text-[#f0b232]" role="status">
          <Gauge className="mt-0.5 size-4 shrink-0" />
          <span>
            Ping test active: +{active.addedMs} ms — only your connection is affected. Auto-stops in {remainLabel}.
          </span>
        </div>
      )}

      <div className="space-y-3">
        <div>
          <div className={cn("flex items-baseline justify-between", labelCls)}>
            <span>Added ping</span>
            <span className={cn("tabular-nums normal-case", valueCls)}>{running && active ? `+${active.addedMs} ms` : `+${added} ms`}</span>
          </div>
          <input type="range" min={0} max={PING_SIM_MAX_ADDED_MS} step={50} value={running && active ? active.addedMs : added} disabled={running} onChange={(e) => setAdded(Number(e.target.value))} className={sliderCls} aria-label="Added ping in milliseconds" />
          <div className="mt-1 flex flex-wrap gap-1">
            {PING_SIM_PRESETS_MS.map((p) => (
              <button
                key={p}
                type="button"
                disabled={running}
                onClick={() => setAdded(p)}
                className={cn(
                  "rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums disabled:opacity-40",
                  compact ? "bg-white/10 text-white/75 hover:bg-white/20" : "bg-hover",
                  (running ? active?.addedMs : added) === p && (compact ? "bg-[#f0b232]/30 text-[#f0b232]" : "bg-[#f0b232]/25 text-amber-300"),
                )}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className={cn("flex items-baseline justify-between", labelCls)}>
            <span>Jitter ±</span>
            <span className={cn("tabular-nums normal-case", valueCls)}>{running && active ? `${active.jitterMs} ms` : `${jitter} ms`}</span>
          </div>
          <input type="range" min={0} max={PING_SIM_MAX_JITTER_MS} step={10} value={running && active ? active.jitterMs : jitter} disabled={running} onChange={(e) => setJitter(Number(e.target.value))} className={sliderCls} aria-label="Jitter in milliseconds" />
        </div>

        {running && active ? (
          <>
            <div className={cn("flex items-center justify-between text-[12px]", compact ? "text-white/70" : "text-sub")}>
              <span>
                Simulated now: <b className={cn("tabular-nums", compact ? "text-white" : "text-inherit")}>{liveSample} ms</b>
              </span>
              <span>
                Readout:{" "}
                <b className={liveBand === "poor" ? "text-red-400" : liveBand === "ok" ? "text-[#f0b232]" : "text-emerald-400"}>
                  {liveBand === "poor" ? "Poor" : liveBand === "ok" ? "Fair" : "Good"}
                </b>
              </span>
              <span className="tabular-nums">{remainLabel} left</span>
            </div>
            <button type="button" onClick={stop} className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-dnd/80 px-3 py-2 text-sm font-bold text-white transition hover:bg-dnd">
              <Square className="size-4" /> Stop test
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={start}
            disabled={added <= 0}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#f0b232] px-3 py-2 text-sm font-bold text-black transition hover:brightness-110 disabled:opacity-40"
          >
            <Play className="size-4" /> Start ping test (2 min max)
          </button>
        )}

        <button
          type="button"
          onClick={() => void runCheck()}
          disabled={checking}
          className={cn(
            "flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition disabled:opacity-40",
            compact ? "bg-white/10 text-white/85 hover:bg-white/20" : "bg-hover",
          )}
        >
          <ClipboardCheck className="size-4" /> {checking ? "Checking…" : "Run detection check"}
        </button>

        {check && (
          <div>
            <ul className="space-y-1.5">
              {check.items.map((i) => (
                <li key={i.id} className={cn("flex items-start gap-2 rounded-lg px-3 py-2 text-[12px]", compact ? "bg-white/5" : "bg-rail")}>
                  {i.pass ? <Check className="mt-0.5 size-4 shrink-0 text-emerald-400" /> : <X className="mt-0.5 size-4 shrink-0 text-red-400" />}
                  <span className="min-w-0">
                    <b className={compact ? "text-white" : ""}>{i.label}</b>
                    <span className={cn("block", compact ? "text-white/55" : "text-sub")}>{i.detail}</span>
                  </span>
                </li>
              ))}
            </ul>
            {check.preview && <p className={cn("mt-1.5 text-[11px]", compact ? "text-white/45" : "text-sub")}>Preview at +{PING_SIM_CHECK_ADDED_MS} ms — start the tester to apply it live to your client.</p>}
          </div>
        )}

        <p className={cn("text-[11px] leading-snug", compact ? "text-white/45" : "text-sub")}>
          Local simulation only: your own health/version pings and call readout are delayed on this device. Nobody else's connection is touched, no extra traffic is sent, and every run auto-stops after 2 minutes.
        </p>
      </div>
    </div>
  );
}
