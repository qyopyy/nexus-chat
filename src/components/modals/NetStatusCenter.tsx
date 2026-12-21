"use client";

import { useEffect, useState } from "react";
import { Activity, Check, Copy, Eraser, RefreshCw } from "lucide-react";
import { toast } from "@/store/app";
import { useNetStatus, pingHealth } from "@/lib/netStatus";
import { connectionQuality, qualityLabel, buildDiagnosticsReport, type DiagEntry } from "@/lib/netCore";
import { clearDiagLog, diagLogSnapshot, subscribeDiagLog } from "@/lib/diagLog";
import { useOutbox, flushOutbox } from "@/lib/outbox";
import { useDataUsage } from "@/lib/dataCounter";
import { formatBytes, connectionHints, effectiveDataSaver } from "@/lib/dataSaver";
import { useAppearance } from "@/store/appearance";
import { NEXUS_RELEASE } from "@/lib/releaseNotes";
import { cn } from "@/lib/utils";

function Stat({ label, value, tone }: { label: string; value: string; tone?: "ok" | "warn" | "bad" }) {
  return (
    <div className="rounded-2xl bg-side px-3 py-3">
      <div className={cn("truncate text-[15px] font-bold", tone === "ok" && "text-ok", tone === "warn" && "text-idle", tone === "bad" && "text-dnd")}>{value}</div>
      <div className="text-[11px] text-sub">{label}</div>
    </div>
  );
}

/** Settings → Network: live connection status, outbox and diagnostics export. */
export default function NetStatusCenter() {
  const net = useNetStatus();
  const entries = useOutbox((s) => s.entries);
  const usage = useDataUsage();
  const saverChoice = useAppearance((s) => s.dataSaverChoice);
  const saver = effectiveDataSaver(saverChoice, connectionHints());
  const [errors, setErrors] = useState<DiagEntry[]>(() => diagLogSnapshot());
  const [pinging, setPinging] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => subscribeDiagLog(() => setErrors(diagLogSnapshot())), []);

  const quality = connectionQuality(net);
  const tone = quality === "offline" || quality === "slow" ? (quality === "offline" ? "bad" : "warn") : "ok";

  const pingNow = async () => {
    setPinging(true);
    const ms = await pingHealth();
    useNetStatus.setState({ pingMs: ms, pingAt: Date.now() });
    setPinging(false);
    if (ms === null) toast("Couldn't reach Nexus — check the connection", "error");
  };

  const copyDiagnostics = () => {
    const report = buildDiagnosticsReport({
      appVersion: NEXUS_RELEASE.version,
      build: typeof window !== "undefined" ? window.localStorage.getItem("nexus.liveBuild") : null,
      userAgent: navigator.userAgent,
      platform: navigator.platform || "unknown",
      language: navigator.language,
      connection: net,
      quality,
      linkState: net.linkState,
      realtimeState: net.realtimeState,
      outboxCount: entries.length,
      usageToday: formatBytes(usage.todayBytes),
      usageTotal: formatBytes(usage.totalBytes),
      dataSaver: saver,
      recentErrors: errors,
    });
    void navigator.clipboard?.writeText(report).then(() => {
      setCopied(true);
      toast("Diagnostics copied — no secrets or message contents included", "success");
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div>
      <div className="mb-2 text-xs font-bold tracking-wide text-sub uppercase">Connection</div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Stat label="Status" value={qualityLabel(quality)} tone={tone} />
        <Stat label="Network type" value={net.effectiveType ? net.effectiveType.toUpperCase() : net.online ? "Unknown" : "—"} />
        <Stat label="Nexus ping" value={net.pingMs !== null ? `${net.pingMs} ms` : net.online ? "Not measured" : "Unreachable"} />
        <Stat label="Browser round trip" value={net.rttMs !== null ? `${net.rttMs} ms` : "Unknown"} />
        <Stat label="Downlink (estimate)" value={net.downlinkMbps !== null ? `${net.downlinkMbps} Mbps` : "Unknown"} />
        <Stat label="Realtime channel" value={net.realtimeState === "SUBSCRIBED" ? "Live" : net.realtimeState === "unknown" ? "Connecting" : net.realtimeState.replace("_", " ").toLowerCase()} tone={net.realtimeState === "SUBSCRIBED" ? "ok" : undefined} />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button onClick={() => void pingNow()} disabled={pinging} className="flex items-center gap-2 rounded-lg bg-hover px-3 py-2 text-sm font-semibold hover:bg-active disabled:opacity-50">
          {pinging ? <RefreshCw className="size-4 animate-spin" /> : <Activity className="size-4" />} Test connection
        </button>
        {entries.length > 0 && (
          <button onClick={() => void flushOutbox()} className="rounded-lg bg-hover px-3 py-2 text-sm font-semibold hover:bg-active">
            {entries.length} queued message{entries.length === 1 ? "" : "s"} — send now
          </button>
        )}
        <span className="text-xs text-sub">
          {net.online ? "Messages send live; anything composed offline queues on this device and sends itself when you're back." : "You're offline — text messages you send will queue here and go out on reconnect."}
        </span>
      </div>

      <div className="mt-5 mb-2 text-xs font-bold tracking-wide text-sub uppercase">Diagnostics</div>
      <p className="mb-3 text-sm text-sub">
        Something broken? Copy a diagnostics report for support. It covers the app version, connection and recent errors from this device only — never message contents, tokens or personal details.
      </p>
      <div className="flex flex-wrap gap-2">
        <button onClick={copyDiagnostics} className="flex items-center gap-2 rounded-lg bg-accent px-3 py-2 text-sm font-bold text-white hover:bg-accent-2">
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />} Copy diagnostics
        </button>
        {errors.length > 0 && (
          <button onClick={() => clearDiagLog()} className="flex items-center gap-2 rounded-lg bg-hover px-3 py-2 text-sm font-semibold hover:bg-active">
            <Eraser className="size-4" /> Clear error log
          </button>
        )}
      </div>
      {errors.length > 0 && (
        <div className="mt-3 max-h-44 space-y-1 overflow-y-auto rounded-2xl bg-side p-3">
          {errors.slice(-8).reverse().map((e, i) => (
            <div key={`${e.at}-${i}`} className="truncate font-mono text-[11px] text-sub" title={e.message}>
              <span className="text-faint">{new Date(e.at).toLocaleTimeString()}</span> [{e.kind}] {e.message}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
