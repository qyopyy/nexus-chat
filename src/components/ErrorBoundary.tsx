"use client";

import { Component, type ReactNode } from "react";
import { logDiag, diagLogSnapshot } from "@/lib/diagLog";
import { buildDiagnosticsReport, connectionQuality, sanitizeDiagText } from "@/lib/netCore";
import { useNetStatus } from "@/lib/netStatus";
import { outboxEntries } from "@/lib/outbox";
import { NEXUS_RELEASE } from "@/lib/releaseNotes";

type Props = {
  children: ReactNode;
  label?: string;
  onReset?: () => void;
  /** when this changes, a crashed boundary clears itself (e.g. user switched hub) */
  resetKey?: string | null;
  /**
   * "global" (1.104.0) is the last-resort boundary around the whole
   * authenticated app: instead of a per-view retry it offers a full
   * reload (user-tapped, so Gentle Updates still holds) and a
   * copyable diagnostics report for support.
   */
  variant?: "view" | "global";
};
type State = { err: Error | null; copied: boolean };

/** Catches render crashes so one broken panel (e.g. Spaces) doesn't blank the whole app. */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { err: null, copied: false };

  static getDerivedStateFromError(err: Error) {
    return { err };
  }

  componentDidCatch(err: Error) {
    console.error("[Nexus ErrorBoundary]", this.props.label ?? "ui", err);
    logDiag("crash", `${this.props.label ?? "ui"}: ${err.name}: ${err.message}`);
  }

  componentDidUpdate(prev: Props) {
    // Switching surface (hub / conversation) revives a crashed boundary
    // instead of showing the old crash card on the new screen.
    if (this.state.err && prev.resetKey !== this.props.resetKey) {
      this.setState({ err: null });
    }
  }

  copyDiagnostics = () => {
    try {
      const net = useNetStatus.getState();
      const report = buildDiagnosticsReport({
        appVersion: NEXUS_RELEASE.version,
        build: window.localStorage.getItem("nexus.liveBuild"),
        userAgent: navigator.userAgent,
        platform: navigator.platform || "unknown",
        language: navigator.language,
        connection: net,
        quality: connectionQuality(net),
        linkState: net.linkState,
        realtimeState: net.realtimeState,
        outboxCount: outboxEntries().length,
        usageToday: "not captured (crash screen)",
        usageTotal: "not captured (crash screen)",
        dataSaver: false,
        recentErrors: diagLogSnapshot(),
      });
      void navigator.clipboard?.writeText(report).then(() => this.setState({ copied: true }));
    } catch {
      /* clipboard unavailable — the reload button still works */
    }
  };

  render() {
    if (!this.state.err) return this.props.children;
    if (this.props.variant === "global") {
      return (
        <div className="grid h-dvh place-items-center bg-chat p-6 text-center">
          <div className="w-full max-w-md rounded-3xl bg-side/80 px-6 py-8 shadow-xl ring-1 ring-white/10">
            <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-dnd/15 text-2xl">!</div>
            <h1 className="mt-3 text-xl font-black tracking-tight">Nexus hit a problem</h1>
            <p className="mt-1.5 text-sm leading-relaxed text-sub">
              {sanitizeDiagText(this.state.err.message || "Something went wrong.")} Reloading usually fixes it — and it’s the only way updates apply, so nothing reloads until you tap. Your drafts and queued messages stay on this device.
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <button onClick={() => window.location.reload()} className="rounded-full bg-accent px-5 py-2.5 text-sm font-bold text-white transition hover:bg-accent-2 active:scale-95">
                Reload Nexus
              </button>
              <button onClick={this.copyDiagnostics} className="rounded-full bg-white/[.06] px-5 py-2.5 text-sm font-bold ring-1 ring-white/10 transition hover:bg-white/[.1] active:scale-95">
                {this.state.copied ? "Diagnostics copied ✓" : "Copy diagnostics"}
              </button>
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-sub">Diagnostics contain no messages, secrets or personal details — just versions, connection state and recent errors from this device.</p>
          </div>
        </div>
      );
    }
    return (
      <div className="grid h-full min-h-[200px] place-items-center bg-chat p-6 text-center">
        <div className="max-w-sm rounded-3xl bg-side/80 px-6 py-7 shadow-xl ring-1 ring-white/10">
          <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-dnd/15 text-2xl">!</div>
          <h2 className="mt-3 text-xl font-black tracking-tight">{this.props.label ?? "This view"} crashed</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-sub">{this.state.err.message || "Something went wrong rendering this screen."}</p>
          <button
            onClick={() => {
              this.setState({ err: null });
              this.props.onReset?.();
            }}
            className="mt-5 rounded-full bg-accent px-5 py-2.5 text-sm font-bold text-white transition hover:bg-accent-2 active:scale-95"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }
}
