"use client";

import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { armPhoneAudio, startRing, stopFindEffects } from "@/lib/phoneLink";
import { pluginReport, ringPath, type PhonePluginName } from "@/lib/phonePlugins";
import { getDeviceLocation } from "@/lib/location";
import { fixLine } from "@/lib/locateDesk";
import { cn } from "@/lib/utils";

function installedPlugins() {
  const cap = (window as unknown as { Capacitor?: { Plugins?: Record<string, unknown> } }).Capacitor?.Plugins ?? {};
  const present = {} as Partial<Record<PhonePluginName, boolean>>;
  for (const name of ["Haptics", "LocalNotifications", "Geolocation", "Device", "PushNotifications", "Badge"] as const) {
    present[name] = !!cap[name];
  }
  return pluginReport(present);
}

/** Shows the native modules on this phone and plays the same ring a computer would send. */
export default function PhoneCheck({ mobile, onBack }: { mobile?: boolean; onBack: () => void }) {
  const [rows, setRows] = useState<{ name: string; on: boolean }[]>([]);
  useEffect(() => {
    setRows(installedPlugins());
  }, []);
  const path = ringPath(rows);
  const [place, setPlace] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#070709] text-[#f4f1ea]">
      <header className={cn("flex shrink-0 items-center gap-2 border-b border-white/10 px-3", mobile ? "pt-safe-3 pb-2" : "h-12")}>
        <button type="button" onClick={onBack} className="grid size-9 place-items-center rounded-full hover:bg-white/10" aria-label="Back to apps">
          <ArrowLeft className="size-5" />
        </button>
        <span className="font-bold">Phone check</span>
      </header>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <p className="text-sm text-[#a39e96]">
          This plays the ring on the phone you are holding. A computer can only ring this app while it is open and Phone Link is on. Haptics and the notification banner come from the installed modules. A browser without those modules still flashes the screen.
        </p>
        <ul className="space-y-1">
          {rows.map((row) => (
            <li key={row.name} className="flex items-center justify-between rounded-2xl bg-white/5 px-3 py-2 text-sm">
              <span>{row.name}</span>
              <span className={row.on ? "text-[#7ee0c6]" : "text-[#e4a15a]"}>{row.on ? "Installed" : "Not in this app"}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-[#8d8880]">
          {path.haptics ? "Haptics can buzz." : "No haptics module, so this build cannot buzz."} {path.banner ? "A banner can play the system sound." : "No notification module, so the banner sound is unavailable."} {path.location ? "Location can read a fix." : "No location module. The browser may still share a fix."}
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="rounded-full bg-[#f4f1ea] px-4 py-2 text-sm font-semibold text-[#070709]"
            onClick={() => {
              armPhoneAudio();
              startRing();
              setNote("Ringing for 30 seconds. Tap Stop on the white screen.");
            }}
          >
            Play the ring
          </button>
          <button type="button" className="rounded-full bg-white/10 px-4 py-2 text-sm" onClick={() => { stopFindEffects(); setNote("Stopped."); }}>
            Stop
          </button>
          <button
            type="button"
            className="rounded-full bg-white/10 px-4 py-2 text-sm"
            onClick={() => {
              setNote("Reading location…");
              void getDeviceLocation({ highAccuracy: true })
                .then((fix) => {
                  setPlace(fixLine(fix.lat, fix.lng, fix.accuracy));
                  setNote(null);
                })
                .catch(() => setNote("This phone did not share a location."));
            }}
          >
            Read location
          </button>
        </div>
        {place && <p className="font-mono text-sm">{place}</p>}
        {note && <p className="text-sm text-[#e4a15a]">{note}</p>}
      </div>
    </div>
  );
}
