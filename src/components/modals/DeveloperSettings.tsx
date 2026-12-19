"use client";

import { useEffect, useState } from "react";
import { applyDeveloper, myDeveloperStatus, type DeveloperStatus } from "@/lib/developer";
import { listCommunityBots, rotateCommunityBotToken, type CommunityBot } from "@/lib/bots";
import { setPref, usePrefs } from "@/lib/prefs";
import { roleRank } from "@/lib/theme";
import { useApp, toast } from "@/store/app";
import { useCall } from "@/lib/call";
import { Label, Toggle } from "./settingsUi";

/** Apply for developer access, then the hidden tools. Staff skip the application. */
export default function DeveloperSettings() {
  const me = useApp((s) => s.userId);
  const staff = useApp((s) => roleRank(s.userId ? s.profiles[s.userId]?.site_role : null) >= 2);
  const devMode = usePrefs((s) => s.devMode);
  const ping = useCall((s) => s.callPingMs);
  const quality = useCall((s) => s.callQuality);
  const inCall = useCall((s) => s.status !== "idle");
  const [status, setStatus] = useState<DeveloperStatus | null>(staff ? "accepted" : null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [bots, setBots] = useState<CommunityBot[]>([]);
  const [rotating, setRotating] = useState<string | null>(null);

  useEffect(() => {
    if (staff) {
      setStatus("accepted");
      return;
    }
    void myDeveloperStatus().then(setStatus);
  }, [staff]);

  useEffect(() => {
    if (status === "accepted" && devMode) void listCommunityBots(true).then(setBots);
  }, [status, devMode]);

  const unlocked = status === "accepted";

  async function apply() {
    setBusy(true);
    try {
      const next = await applyDeveloper(note);
      setStatus(next);
      toast(next === "accepted" ? "You are a developer" : "Application sent", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't send that application", "error");
    }
    setBusy(false);
  }

  return (
    <>
      <Label>Developer</Label>
      {status === null && <div className="mb-3 h-16 animate-pulse rounded-xl bg-side" />}
      {status === "none" || status === "denied" ? (
        <div className="mb-3 space-y-2">
          <p className="text-sm text-sub">
            {status === "denied"
              ? "An admin denied the last application. You can write a new one."
              : "Apply for developer mode. An admin accepts you before you can create bots."}
          </p>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, 400))}
            rows={3}
            placeholder="What do you want to build?"
            className="w-full resize-none rounded-xl border border-line bg-side px-3 py-2 text-sm outline-none focus:border-accent"
          />
          <button type="button" disabled={busy || note.trim().length < 8} className="rounded-full bg-accent px-4 py-2 text-sm font-bold text-white disabled:opacity-50" onClick={() => void apply()}>
            Apply for developer mode
          </button>
        </div>
      ) : status === "pending" ? (
        <p className="mb-3 text-sm text-sub">Waiting for an admin to accept your developer application.</p>
      ) : null}
      {unlocked && (
        <Toggle
          label="Developer mode"
          hint="Shows the hidden developer tools on this device: your account id, bot access, and live call stats."
          checked={devMode}
          onChange={(v) => setPref("devMode", v)}
        />
      )}
      {unlocked && devMode && (
        <div className="mt-3 space-y-2 rounded-xl bg-side p-3 text-sm">
          <p className="text-sub">These stay hidden until developer mode is on.</p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="rounded bg-rail px-2 py-1 text-xs break-all">{me}</code>
            <button
              type="button"
              className="rounded-full bg-hover px-3 py-1.5 text-xs font-semibold"
              onClick={() => {
                if (me) void navigator.clipboard.writeText(me).then(() => toast("Copied your id", "success"));
              }}
            >
              Copy account id
            </button>
          </div>
          <p>Create a bot from the Bots button in a server or a chat. Each accepted developer can have up to 10 bots. Rotate a token if the old webhook link leaked. The old token stops working immediately.</p>
          {bots.length > 0 && (
            <ul className="space-y-2">
              {bots.map((b) => (
                <li key={b.id} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate font-semibold">{b.name}</span>
                  <button
                    type="button"
                    disabled={rotating === b.id}
                    className="rounded-full bg-hover px-3 py-1 text-xs font-semibold disabled:opacity-50"
                    onClick={() => {
                      setRotating(b.id);
                      void rotateCommunityBotToken(b.id).finally(() => setRotating(null));
                    }}
                  >
                    Rotate token
                  </button>
                </li>
              ))}
            </ul>
          )}
          {inCall && (
            <p>
              This call: {ping != null ? `${ping} ms` : "ping not ready"}
              {quality ? ` · ${quality === "good" ? "stable" : quality === "ok" ? "fair" : "weak"}` : ""}
            </p>
          )}
        </div>
      )}
    </>
  );
}
