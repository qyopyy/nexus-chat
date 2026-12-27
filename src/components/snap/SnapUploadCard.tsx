"use client";

import type { ReactNode } from "react";
import { friendlyUploadError } from "@/lib/snapQueueCore";
import { sizeText } from "@/lib/storageLimits";

export type UploadPhase = "idle" | "saving" | "queued" | "done" | "failed";

type Props = {
  phase: UploadPhase;
  /** 0–1 */
  progress: number;
  online: boolean;
  name: string;
  bytes: number;
  /** "0:42" for videos */
  length?: string | null;
  link?: string;
  message?: string;
  onCopy: () => void;
  onRetry: () => void;
  onUpload: () => void;
};

const svg = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" className="size-[1.15rem]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);
const IconUp = svg(<><path d="M4 14.9A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 2.5 8.2" /><path d="M12 12v9" /><path d="m16 16-4-4-4 4" /></>);
const IconOff = svg(<><path d="m2 2 20 20" /><path d="M5.8 5.8A7 7 0 0 0 7 19h10.5a4.5 4.5 0 0 0 1.9-.4" /><path d="M9.6 4.6A7 7 0 0 1 15.7 8h1.8A4.5 4.5 0 0 1 21 12.5" /></>);
const IconOk = svg(<path d="m5 12.5 4.5 4.5L19 7.5" />);
const IconWarn = svg(<><path d="M12 9v4" /><path d="M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /></>);
const IconCopy = svg(<><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></>);

const TONE = {
  idle: { ring: "ring-white/10", chip: "bg-white/10 text-white/80" },
  saving: { ring: "ring-sky-400/25", chip: "bg-sky-400/15 text-sky-300" },
  queued: { ring: "ring-amber-400/30", chip: "bg-amber-400/15 text-amber-300" },
  done: { ring: "ring-emerald-400/30", chip: "bg-emerald-400/15 text-emerald-300" },
  failed: { ring: "ring-rose-400/30", chip: "bg-rose-400/15 text-rose-300" },
} as const;

/** The upload status under a finished photo or video: uploading, waiting for internet, done with link, or needs attention. */
export default function SnapUploadCard({ phase, progress, online, name, bytes, length, link, message, onCopy, onRetry, onUpload }: Props) {
  const tone = TONE[phase];
  const pct = Math.round(Math.min(1, Math.max(0, progress)) * 100);
  const meta = [name.replace(/^snap-/, "").slice(0, 26), sizeText(bytes), length].filter(Boolean).join(" · ");
  const fail = phase === "failed" ? friendlyUploadError(message) : null;

  const title =
    phase === "idle" ? "Ready to upload"
    : phase === "saving" ? "Uploading to Nexus Drive"
    : phase === "queued" ? (online ? "Retrying upload" : "Waiting for internet")
    : phase === "done" ? "Uploaded"
    : fail!.title;
  const sub =
    phase === "queued" ? (online ? "Connection is weak. Trying again automatically." : "Keep this page open. It uploads by itself when you're back online.")
    : phase === "failed" ? fail!.hint
    : meta;

  return (
    <div className={`rounded-3xl bg-white/[0.07] p-3.5 shadow-lg ring-1 backdrop-blur-md transition-colors ${tone.ring}`} role="status" aria-live="polite">
      <div className="flex items-center gap-3">
        <span className={`relative grid size-10 shrink-0 place-items-center rounded-full ${tone.chip}`}>
          {phase === "saving" && <span className="absolute inset-0 animate-ping rounded-full bg-sky-400/20" />}
          <span className="relative">{phase === "done" ? IconOk : phase === "failed" ? IconWarn : phase === "queued" && !online ? IconOff : IconUp}</span>
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold leading-tight text-white">{title}</div>
          <div className={`mt-0.5 text-xs leading-snug ${phase === "failed" ? "text-rose-200/80" : "text-white/55"} ${phase === "queued" || phase === "failed" ? "" : "truncate"}`}>{sub}</div>
        </div>
        {phase === "saving" && <span className="text-sm font-bold tabular-nums text-sky-300">{pct}%</span>}
        {phase === "idle" && (
          <button type="button" onClick={onUpload} className="rounded-full bg-white px-4 py-2 text-xs font-bold text-black shadow transition active:scale-95">
            Upload
          </button>
        )}
        {(phase === "queued" || phase === "failed") && (
          <button type="button" onClick={onRetry} className="rounded-full bg-white px-4 py-2 text-xs font-bold text-black shadow transition active:scale-95">
            {phase === "queued" ? "Try now" : "Try again"}
          </button>
        )}
      </div>

      {phase === "saving" && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-gradient-to-r from-sky-400 to-cyan-300 transition-[width] duration-300" style={{ width: `${Math.max(4, pct)}%` }} />
        </div>
      )}
      {phase === "queued" && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
          <div className="h-full w-1/3 animate-pulse rounded-full bg-amber-300/70" />
        </div>
      )}
      {phase === "done" && !link && (
        <button type="button" onClick={onCopy} className="mt-3 flex w-full items-center gap-2 rounded-2xl bg-black/30 py-2 pl-3.5 pr-2 text-left ring-1 ring-white/10 transition active:scale-[0.99]">
          <span className="min-w-0 flex-1 text-xs text-white/85">It&apos;s in your gallery. The share link couldn&apos;t be made yet: tap to make it.</span>
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/15 text-white">{IconCopy}</span>
        </button>
      )}
      {phase === "done" && link && (
        <button type="button" onClick={onCopy} className="mt-3 flex w-full items-center gap-2 rounded-2xl bg-black/30 py-2 pl-3.5 pr-2 text-left ring-1 ring-white/10 transition active:scale-[0.99]" aria-label="Copy link">
          <span className="min-w-0 flex-1 truncate font-mono text-xs text-white/85">{link.replace(/^https?:\/\//, "")}</span>
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/15 text-white">{IconCopy}</span>
        </button>
      )}
    </div>
  );
}
