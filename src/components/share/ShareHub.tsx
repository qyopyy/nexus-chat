"use client";

import { useState } from "react";
import Link from "next/link";
import { Headphones, MonitorSmartphone, Satellite, Smartphone, Wrench, type LucideIcon } from "lucide-react";
import { useApp } from "@/store/app";
import { useDropHub } from "@/lib/dropHub";
import { useDeviceBar, type DeviceBarData } from "@/components/phone/useDeviceBar";
import { Ring } from "@/components/phone/DeviceBar";
import DeviceSheet from "@/components/phone/DeviceSheet";
import { STALE_MS, ageLabel, airpodsFreshestAt, lowerBud } from "@/lib/deviceReadings";
import { freshIso } from "@/lib/syncMath";
import DropCenter from "./DropCenter";

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl bg-[#1C1C1E] p-5 ring-1 ring-white/[.09]">
      <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Tile({ href, icon: Icon, chip, title, body }: { href: string; icon: LucideIcon; chip: string; title: string; body: string }) {
  const cls = "flex flex-col gap-2 rounded-3xl bg-[#1C1C1E] p-4 ring-1 ring-white/[.09] transition hover:bg-[#232326] active:scale-[0.98]";
  const inner = (
    <>
      <span className={`grid size-11 place-items-center rounded-2xl ${chip}`}>
        <Icon className="size-5" strokeWidth={1.9} />
      </span>
      <span className="text-lg font-bold">{title}</span>
      <span className="text-[13px] leading-snug text-[#A7A7AD]">{body}</span>
    </>
  );
  return href.startsWith("/drop") ? (
    <a href={href} className={cls}>{inner}</a>
  ) : (
    <Link href={href} className={cls}>{inner}</Link>
  );
}

/** Live status strip: what's linked, what's online, what's waiting — read
 *  from the real device and drop stores, never invented numbers. */
function StatusStrip({ d }: { d: DeviceBarData }) {
  const { incoming } = useDropHub();
  const online = d.phones.filter((p) => freshIso(p.last_seen, 90_000)).length;
  const bud = d.airpodsBatteries ? lowerBud(d.airpodsBatteries) : null;
  const bits: string[] = [];
  bits.push(d.phones.length ? `${d.phones.length} linked device${d.phones.length === 1 ? "" : "s"} · ${online} online now` : "No devices linked yet");
  if (d.airpods) bits.push(bud != null ? `AirPods lowest bud ${bud}%` : "AirPods linked · battery not reported yet");
  bits.push(incoming.length ? `${incoming.length} drop${incoming.length === 1 ? "" : "s"} waiting below` : "No drops waiting");
  return (
    <div className="mt-6 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-3xl bg-[#1C1C1E] px-5 py-3.5 text-sm ring-1 ring-white/[.09]" role="status">
      <span className={`size-2 shrink-0 rounded-full ${online > 0 ? "bg-emerald-400" : "bg-[#8E8E93]"}`} aria-hidden />
      <span className="text-[#D8D8DE]">{bits.join("  ·  ")}</span>
    </div>
  );
}

function DeviceRows({ d }: { d: DeviceBarData }) {
  if (!d.phones.length) {
    return <p className="text-sm text-[#A7A7AD]">No phone or computer is linked yet. Open Nexus on your iPhone, go to Phone Link, and it appears here — then you can ring it, send it notes and files, and see its battery here.</p>;
  }
  return (
    <ul className="space-y-2">
      {d.phones.map((p) => {
        const live = freshIso(p.last_seen, 90_000);
        const batteryAt = p.battery_at ? Date.parse(p.battery_at) : null;
        const batteryStale = p.battery != null && (batteryAt == null || d.now - batteryAt > STALE_MS);
        return (
          <li key={p.device_id} className="flex items-center gap-3 rounded-2xl bg-[#26262A] p-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/[.07] text-[#B7A6FF]" aria-hidden>
              {p.kind === "computer" ? <MonitorSmartphone className="size-5" /> : <Smartphone className="size-5" />}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-semibold">{p.label}</span>
                <span className={`size-1.5 shrink-0 rounded-full ${live ? "bg-emerald-400" : "bg-[#8E8E93]"}`} aria-hidden />
                <span className="text-xs text-[#8E8E93]">{live ? "Online" : `Last seen ${ageLabel(Date.parse(p.last_seen), d.now)}`}</span>
              </div>
              <div className="text-xs text-[#8E8E93]">
                Battery {p.battery != null ? `${p.battery}%${p.charging ? " · charging" : ""}${batteryStale ? ` · reported ${ageLabel(batteryAt, d.now)} — may have changed` : ""}` : "— (not reported)"}
                {d.place && p.device_id === d.phone?.device_id ? ` · ${d.place}` : ""}
              </div>
            </div>
            <Link href="/phone" className="shrink-0 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold">Control</Link>
          </li>
        );
      })}
    </ul>
  );
}

function AirpodsCard({ d, onOpen }: { d: DeviceBarData; onOpen: () => void }) {
  const b = d.airpodsBatteries;
  if (!d.airpods || !b) return null;
  const freshest = airpodsFreshestAt(b);
  const stale = freshest == null || d.now - freshest > STALE_MS;
  const parts: { label: string; pct: number | null }[] = [
    { label: "Left", pct: b.l.pct },
    { label: "Right", pct: b.r.pct },
    { label: "Case", pct: b.c.pct },
  ];
  return (
    <Card title="AirPods">
      <div className="flex items-start gap-4">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[rgba(124,92,255,.16)] text-[#B7A6FF]" aria-hidden>
          <Headphones className="size-5" strokeWidth={1.9} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold">{d.airpods.name}</div>
          <div className="text-xs text-[#8E8E93]">
            {freshest != null ? `Battery as reported ${ageLabel(freshest, d.now)}${stale ? " — treat it as a last-known reading, not live" : ""}` : "No battery reading yet — open the device sheet to add one from your iPhone's battery widget."}
          </div>
        </div>
        <button type="button" onClick={onOpen} className="shrink-0 rounded-full bg-[#7C5CFF] px-3.5 py-1.5 text-xs font-bold text-white">Details &amp; controls</button>
      </div>
      <div className="mt-4 flex items-center justify-center gap-6">
        {parts.map((part) => (
          <div key={part.label} className="flex flex-col items-center gap-1">
            <Ring pct={part.pct}>
              <span className="text-[13px] font-bold">{part.pct != null ? `${part.pct}%` : "—"}</span>
            </Ring>
            <span className="text-[11px] font-semibold tracking-wide text-[#8E8E93] uppercase">{part.label}</span>
          </div>
        ))}
      </div>
      <p className="mt-4 text-xs leading-relaxed text-[#8E8E93]">
        Honest limits: iPhone doesn&apos;t let Nexus read AirPods battery directly — these numbers come from a linked phone&apos;s report or a reading you typed in. Nexus can&apos;t ring AirPods or use Apple&apos;s Find My network; &ldquo;Play sound&rdquo; in the controls plays a loud find-me sound on the linked phone instead.
      </p>
    </Card>
  );
}

/** The signed-in hub body: live devices + AirPods, then Drop, then setup. */
function HubBody() {
  const d = useDeviceBar();
  const [sheetOpen, setSheetOpen] = useState(false);
  return (
    <>
      <StatusStrip d={d} />
      <div className="mt-4 space-y-4">
        <Card title="Your devices">
          <DeviceRows d={d} />
          {d.needSetup && <p className="mt-3 text-xs text-[#8E8E93]">Device storage isn&apos;t set up on the server yet, so linked items can&apos;t be saved — drops and Phone Link still work.</p>}
        </Card>
        <AirpodsCard d={d} onOpen={() => setSheetOpen(true)} />
        <DropCenter />
        <Card title="Set up on your iPhone">
          <ol className="list-decimal space-y-2 pl-5 text-sm text-[#D8D8DE]">
            <li>Open the Nexus app (or <b>nexusproject.cc</b> in Safari) on your iPhone and sign in to the same account.</li>
            <li>Open <b>Phone Link</b> there and keep it open for a moment — the iPhone appears under Your devices above.</li>
            <li>To get a file onto the iPhone, tap <b>Save</b> in the Drop inbox, then <b>Save to Files</b> or <b>Save Image</b> in the share sheet.</li>
            <li>On the same Wi-Fi, <b>Nexus Drop</b> (top) moves files directly between devices — no account needed.</li>
          </ol>
          <p className="mt-3 text-xs text-[#8E8E93]">Tip: add Nexus to your Home Screen (Share → Add to Home Screen) so these pages are one tap away. iOS doesn&apos;t let web apps appear in the system Share menu or in Apple AirDrop.</p>
        </Card>
      </div>
      {sheetOpen && <DeviceSheet d={d} onClose={() => setSheetOpen(false)} />}
    </>
  );
}

/** Share & Link, rebuilt as one live surface (v1.85.0): status up top, your
 *  devices and AirPods with honest readings, then the Drop engine. */
export default function ShareHub() {
  const userId = useApp((s) => s.userId);

  return (
    <div className="link-scope min-h-full overflow-y-auto bg-black text-white" data-link-theme="vibely">
      <main className="mx-auto max-w-3xl px-5 py-8 pb-24">
        <Link href="/" className="text-sm text-[#8E8E93]">← Nexus</Link>
        <p className="mt-4 text-[11px] font-semibold tracking-[0.22em] text-[#7C5CFF] uppercase">Devices</p>
        <h1 className="mt-1 text-4xl font-bold tracking-tight">Share &amp; Link</h1>
        <p className="mt-2 max-w-xl text-sm text-[#A7A7AD]">Your phone, your AirPods and your files — one place to see them, control them and move things between them.</p>

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <Tile href="/phone" icon={MonitorSmartphone} chip="bg-[rgba(124,92,255,.16)] text-[#B7A6FF]" title="Phone Link" body="See your iPhone from your computer, send text & links, ring it." />
          <Tile href="/drop/index.html" icon={Satellite} chip="bg-[rgba(56,189,248,.14)] text-[#7DD3FC]" title="Nexus Drop" body="Direct device-to-device transfer on the same Wi-Fi. No account needed." />
          <Tile href="/iphone" icon={Wrench} chip="bg-[rgba(52,211,153,.13)] text-[#6EE7B7]" title="iPhone tools" body="100 handy phone tools and file checks." />
        </div>

        {!userId ? (
          <div className="mt-6">
            <Card title="Sign in first">
              <p className="text-sm text-[#A7A7AD]">Cloud drops, your device list and Phone Link use your Nexus account. <Link href="/login" className="text-[#7C5CFF] underline">Sign in</Link> and come back — Nexus Drop above works without an account.</p>
            </Card>
          </div>
        ) : (
          <HubBody />
        )}
      </main>
    </div>
  );
}
