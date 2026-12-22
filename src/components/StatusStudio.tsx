"use client";

// Status studio (1.50.0): settings UI for status rotation + AFK auto-status.
// Rendered inside Settings → Account, under the custom-status field. Both
// features are device-local (localStorage) and write through updateMyProfile
// from their hooks in AppShell.

import { useState } from "react";
import { Label, Toggle } from "@/components/modals/settingsUi";
import {
  MAX_ROTATION_ITEMS,
  currentRotationStatus,
  loadRotation,
  saveRotation,
  sanitizeRotation,
  type StatusRotationState,
} from "@/lib/statusRotation";
import { DEFAULT_AFK_MESSAGE, loadAfk, saveAfk, sanitizeAfk, type AfkState } from "@/lib/afkStatus";
import { cn } from "@/lib/utils";

const INTERVALS = [5, 10, 15, 30, 60, 120, 240];
const AFK_MINUTES = [3, 5, 10, 15, 20, 30, 45, 60];

export default function StatusStudio() {
  const [rotation, setRotation] = useState<StatusRotationState>(() => loadRotation());
  const [afk, setAfk] = useState<AfkState>(() => loadAfk());
  const [lines, setLines] = useState(() => loadRotation().items.join("\n"));

  const applyRotation = (next: StatusRotationState) => {
    const clean = saveRotation(next);
    setRotation(clean);
  };
  const applyAfk = (next: AfkState) => {
    const clean = saveAfk(next);
    setAfk(clean);
  };
  const commitLines = (text: string) => {
    setLines(text);
    const items = text.split("\n");
    applyRotation(sanitizeRotation({ ...rotation, items }));
  };

  const preview = currentRotationStatus(rotation);

  return (
    <div className="space-y-6">
      {/* ---- status rotation ---- */}
      <div>
        <Label>Status rotation</Label>
        <p className="-mt-1 mb-2 text-xs text-sub">
          Cycle your custom status through a list — one status per line (up to {MAX_ROTATION_ITEMS}). Applied from this device while Nexus is open.
        </p>
        <Toggle
          label="Rotate my status"
          hint={rotation.items.length < 2 ? "Add at least two statuses below" : undefined}
          checked={rotation.enabled}
          onChange={(v) => applyRotation({ ...rotation, enabled: v })}
        />
        <textarea
          value={lines}
          rows={4}
          maxLength={1000}
          onChange={(e) => commitLines(e.target.value)}
          placeholder={"🎧 cooking beats\n🎮 gaming\n💤 probably asleep"}
          className="mt-3 w-full resize-y rounded-md bg-rail px-3 py-2 outline-none focus:ring-2 focus:ring-accent/60"
          aria-label="Statuses to rotate, one per line"
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-sm text-sub">Switch every</span>
          <select
            value={rotation.intervalMin}
            onChange={(e) => applyRotation({ ...rotation, intervalMin: Number(e.target.value) })}
            className="rounded-md bg-rail px-2 py-1.5 text-sm outline-none"
            aria-label="Rotation interval"
          >
            {INTERVALS.map((m) => (
              <option key={m} value={m}>
                {m >= 60 ? `${m / 60} hour${m > 60 ? "s" : ""}` : `${m} min`}
              </option>
            ))}
          </select>
          {preview && (
            <span className="text-xs text-faint">
              Now showing: <span className="text-sub">{preview}</span>
            </span>
          )}
        </div>
      </div>

      {/* ---- AFK auto-status ---- */}
      <div>
        <Label>AFK auto-status</Label>
        <p className="-mt-1 mb-2 text-xs text-sub">
          When you stop using Nexus for a while, your status switches to an away message — and comes back when you do.
        </p>
        <Toggle label="Set an AFK status when I'm idle" checked={afk.enabled} onChange={(v) => applyAfk({ ...afk, enabled: v })} />
        <div className={cn("mt-3 flex flex-wrap items-center gap-2", !afk.enabled && "pointer-events-none opacity-50")}>
          <span className="text-sm text-sub">After</span>
          <select
            value={afk.minutes}
            onChange={(e) => applyAfk({ ...afk, minutes: Number(e.target.value) })}
            className="rounded-md bg-rail px-2 py-1.5 text-sm outline-none"
            aria-label="Idle minutes before AFK"
          >
            {AFK_MINUTES.map((m) => (
              <option key={m} value={m}>
                {m} min
              </option>
            ))}
          </select>
          <input
            value={afk.message}
            maxLength={90}
            onChange={(e) => applyAfk({ ...afk, message: e.target.value })}
            onBlur={() => applyAfk(sanitizeAfk(afk))}
            placeholder={DEFAULT_AFK_MESSAGE}
            className="min-w-0 flex-1 rounded-md bg-rail px-3 py-1.5 text-sm outline-none focus:ring-2 focus:ring-accent/60"
            aria-label="AFK status message"
          />
        </div>
        {afk.afk && <p className="mt-2 text-xs font-semibold text-idle">You&apos;re marked AFK right now — move or type to restore your status.</p>}
      </div>
    </div>
  );
}
