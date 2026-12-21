"use client";

import { Component, type ReactNode } from "react";
import { logDiag } from "@/lib/diagLog";

type Props = { children: ReactNode; label?: string; onReset?: () => void; /** when this changes, a crashed boundary clears itself (e.g. user switched hub) */ resetKey?: string | null };
type State = { err: Error | null };

/** Catches render crashes so one broken panel (e.g. Spaces) doesn't blank the whole app. */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { err: null };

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

  render() {
    if (!this.state.err) return this.props.children;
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
