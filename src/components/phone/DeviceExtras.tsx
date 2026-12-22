"use client";

import { useEffect, useMemo, useState } from "react";
import { BellRing, Download, MapPinned, MessageSquare, Moon, Share2, ShieldAlert, Smartphone, Zap } from "lucide-react";
import PinMap from "@/components/maps/PinMap";
import { toast } from "@/store/app";
import { sendCommand, setDeviceFocus } from "@/lib/phoneLink";
import { clearDeviceHistory, deviceHistory, setDeviceFlags, startDeviceShare } from "@/lib/locator";
import { ageLabel, chargeEtaMinutes, drainRatePerHour, healthSnapshot, readingsToCsv, sparkPointsWindow, windowReadings } from "@/lib/deviceReadings";
import { markItemHere, setItemPlace } from "@/lib/nexusItems";
import { setDevicePrefs } from "@/lib/devicePrefs";
import { AIRPODS_MODELS, airpodsModelFor, estimateHoursLeft, hoursText, itemsToCsv, sparkPoints, type Reading } from "@/lib/deviceTools";
import { NOT_FIND_MY, PACK35, packLines, sparkPoints as packSpark } from "@/lib/pack35";
import { cn } from "@/lib/utils";
import type { DeviceBarData } from "./useDeviceBar";

const fail = (e: unknown) => toast(e instanceof Error ? e.message : "Something went wrong", "error");

function Chip({ on, children, onClick }: { on?: boolean; children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={cn("rounded-full px-3 py-1.5 text-xs font-semibold transition", on ? "bg-accent text-white" : "bg-menu text-sub hover:text-txt")}>
      {children}
    </button>
  );
}
function Act({ children, onClick, disabled, tone }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; tone?: "accent" | "danger" }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={cn("flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold transition active:scale-95 disabled:opacity-40", tone === "accent" ? "bg-accent text-white" : tone === "danger" ? "bg-dnd/15 text-dnd" : "bg-hover text-txt")}>
      {children}
    </button>
  );
}
function Card({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl bg-rail p-3">
      <h3 className="text-sm font-bold">{title}</h3>
      {hint && <p className="text-xs text-sub">{hint}</p>}
      <div className="mt-2">{children}</div>
    </section>
  );
}
function Row<T extends number>({ label, value, options, fmt, onPick }: { label: string; value: T; options: readonly T[]; fmt: (v: T) => string; onPick: (v: T) => void }) {
  return (
    <div className="mb-2 last:mb-0">
      <div className="mb-1 text-xs text-sub">{label}</div>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <Chip key={o} on={value === o} onClick={() => onPick(o)}>
            {fmt(o)}
          </Chip>
        ))}
      </div>
    </div>
  );
}

/** 24 h battery graph + "time left" estimate. */
export function BatteryGraph({ history, now }: { history: Reading[]; now: number }) {
  // Memoized (1.49.0): the device sheet re-renders on every age tick and
  // realtime row update; the chart math must not re-run for a label change.
  const pts = useMemo(() => sparkPoints(history, now), [history, now]);
  const left = useMemo(() => estimateHoursLeft(history), [history]);
  return (
    <div>
      {pts ? (
        <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="h-20 w-full rounded-lg bg-menu" role="img" aria-label="Battery over the last 24 hours">
          {[10, 20, 30].map((y) => (
            <line key={y} x1="0" x2="100" y1={y} y2={y} stroke="currentColor" strokeOpacity=".08" strokeWidth=".4" />
          ))}
          <polyline points={pts} fill="none" stroke="#63d36a" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
        </svg>
      ) : (
        <p className="rounded-lg bg-menu p-3 text-xs text-sub">The graph fills in as Nexus sees the battery change. Open this on a phone with battery access (the Nexus app).</p>
      )}
      <p className="mt-1 text-xs text-sub">Estimated time left on battery: <span className="font-semibold text-txt">{hoursText(left)}</span></p>
    </div>
  );
}

export function AirpodsGuide({ defaultName }: { defaultName: string }) {
  const [id, setId] = useState(() => airpodsModelFor(defaultName).id);
  const m = AIRPODS_MODELS.find((x) => x.id === id) ?? AIRPODS_MODELS[0];
  return (
    <div>
      <select value={id} onChange={(e) => setId(e.target.value)} className="w-full rounded-lg bg-input px-3 py-2 text-sm">
        {AIRPODS_MODELS.map((x) => (
          <option key={x.id} value={x.id}>
            {x.label}
          </option>
        ))}
      </select>
      <div className="mt-2 grid grid-cols-2 gap-2 text-center">
        <div className="rounded-lg bg-menu p-2">
          <div className="text-lg font-bold">{m.listenH} h</div>
          <div className="text-[0.65rem] text-sub">listening per charge*</div>
        </div>
        <div className="rounded-lg bg-menu p-2">
          <div className="text-lg font-bold">{m.totalH ? `${m.totalH} h` : "—"}</div>
          <div className="text-[0.65rem] text-sub">{m.totalH ? "total with case*" : "no battery case"}</div>
        </div>
      </div>
      <ul className="mt-2 space-y-0.5 text-xs text-sub">
        {m.notes.map((n) => (
          <li key={n}>• {n}</li>
        ))}
      </ul>
      <p className="mt-1 text-[0.65rem] text-sub">*Apple's “up to” figures; real life varies.</p>
    </div>
  );
}

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Battery history from the timestamped readings store (7 days): chart, drain rate, charge ETA, health snapshot, CSV. */
function BatteryHistoryCard({ d }: { d: DeviceBarData }) {
  const [range, setRange] = useState<24 | 168>(24);
  const readings = d.readings;
  // Memoized (1.49.0): these walk up to ~1,500 readings; they used to re-run
  // on every render of the sheet (age tick, realtime updates, tab switches).
  const stats = useMemo(
    () => ({
      pts: sparkPointsWindow(readings, range, d.now),
      drain: drainRatePerHour(readings),
      eta: chargeEtaMinutes(readings, d.phone?.full_in_sec ?? null),
      health: healthSnapshot(readings),
      inWindow: windowReadings(readings, range, d.now).length,
    }),
    [readings, range, d.now, d.phone?.full_in_sec],
  );
  const { pts, drain, eta, health, inWindow } = stats;
  const historyLeft = useMemo(() => estimateHoursLeft(d.history), [d.history]);
  return (
    <Card title="Battery history & health" hint="From this phone's real timestamped readings (kept 7 days on this device). Nothing here is estimated from a model.">
      <div className="mb-2 flex gap-1.5">
        {([24, 168] as const).map((h) => (
          <Chip key={h} on={range === h} onClick={() => setRange(h)}>
            {h === 24 ? "24 h" : "7 days"}
          </Chip>
        ))}
      </div>
      {pts ? (
        <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="h-20 w-full rounded-lg bg-menu" role="img" aria-label={`Battery over the last ${range === 24 ? "24 hours" : "7 days"}`}>
          {[10, 20, 30].map((y) => (
            <line key={y} x1="0" x2="100" y1={y} y2={y} stroke="currentColor" strokeOpacity=".08" strokeWidth=".4" />
          ))}
          <polyline points={pts} fill="none" stroke="#63d36a" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
        </svg>
      ) : (
        <p className="rounded-lg bg-menu p-3 text-xs text-sub">Not enough readings in this window yet ({inWindow} point{inWindow === 1 ? "" : "s"}). Readings land about every minute while Nexus is open on the phone.</p>
      )}
      <dl className="mt-2 grid grid-cols-2 gap-2 text-center">
        <div className="rounded-lg bg-menu p-2">
          <dt className="text-[0.65rem] text-sub">Drain rate</dt>
          <dd className="text-base font-bold">{drain != null ? `${drain}%/h` : "—"}</dd>
        </div>
        <div className="rounded-lg bg-menu p-2">
          <dt className="text-[0.65rem] text-sub">{d.phone?.charging ? "Charge ETA" : "Time left (est.)"}</dt>
          <dd className="text-base font-bold">{d.phone?.charging ? (eta != null ? `${eta} min` : "—") : hoursText(historyLeft)}</dd>
        </div>
        <div className="rounded-lg bg-menu p-2">
          <dt className="text-[0.65rem] text-sub">Observed cycles*</dt>
          <dd className="text-base font-bold">{health.samples >= 2 ? health.estCycles : "—"}</dd>
        </div>
        <div className="rounded-lg bg-menu p-2">
          <dt className="text-[0.65rem] text-sub">Range seen</dt>
          <dd className="text-base font-bold">{health.lowest != null ? `${health.lowest}% – ${health.highest}%` : "—"}</dd>
        </div>
      </dl>
      <p className="mt-1 text-[0.65rem] text-sub">*A Nexus-side estimate from your recorded readings ({health.samples} readings over {health.days} d) — not an Apple battery-health diagnostic.</p>
      <div className="mt-2">
        <Act disabled={!readings.length} onClick={() => download("nexus-battery-readings.csv", readingsToCsv(readings), "text/csv")}>
          <Download className="size-4" /> Export readings CSV
        </Act>
      </div>
    </Card>
  );
}

/** The phone's recorded location points (nexus_locator_points), with a clear button. */
function LocationHistoryCard({ d }: { d: DeviceBarData }) {
  const phoneId = d.phone?.device_id ?? "";
  const [points, setPoints] = useState<{ id: number; lat: number; lng: number; accuracy_m: number | null; recorded_at: string }[]>([]);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open || !phoneId) return;
    void deviceHistory(phoneId).then(setPoints).catch(() => setPoints([]));
  }, [open, phoneId, d.now]);
  if (!d.phone) return null;
  return (
    <Card title="Location history" hint="Fixes this phone recorded while location sharing was on. Only you can see them.">
      <Act onClick={() => setOpen((v) => !v)}>{open ? "Hide history" : "Show history"}</Act>
      {open && (
        <div className="mt-2">
          {points.length === 0 ? (
            <p className="text-xs text-sub">No recorded fixes yet.</p>
          ) : (
            <ol className="max-h-48 space-y-1 overflow-y-auto text-xs text-sub">
              {points.map((p) => (
                <li key={p.id} className="flex items-baseline justify-between gap-2">
                  <span className="font-mono">{p.lat.toFixed(5)}, {p.lng.toFixed(5)}{p.accuracy_m != null ? ` · ±${Math.round(p.accuracy_m)} m` : ""}</span>
                  <span className="shrink-0">{ageLabel(Date.parse(p.recorded_at), d.now)}</span>
                </li>
              ))}
            </ol>
          )}
          {points.length > 0 && (
            <div className="mt-2">
              <Act
                tone="danger"
                onClick={() => {
                  void clearDeviceHistory(phoneId).then(() => {
                    setPoints([]);
                    toast("Location history cleared", "success");
                  });
                }}
              >
                Clear history
              </Act>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

export function ToolsTab({ d }: { d: DeviceBarData }) {
  const { phone, prefs } = d;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [lostMsg, setLostMsg] = useState(phone?.lost_message ?? "");
  const [allMap, setAllMap] = useState(false);
  const guard = (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    void fn()
      .then(() => {
        if (ok) toast(ok, "success");
        d.reload();
      })
      .catch(fail)
      .finally(() => setBusy(false));
  };
  const remote = !!phone && !d.isThisPhone;
  const pins = useMemo(() => {
    const out: { id: string; lat: number; lng: number; label: string }[] = [];
    for (const it of d.items) {
      const dev = it.linked_device_id ? d.rows.find((r) => r.device_id === it.linked_device_id) : null;
      const lat = dev?.lat ?? it.lat;
      const lng = dev?.lng ?? it.lng;
      if (lat != null && lng != null) out.push({ id: it.id, lat, lng, label: it.name });
    }
    if (phone?.lat != null && phone.lng != null) out.push({ id: "phone", lat: phone.lat, lng: phone.lng, label: phone.label });
    return out;
  }, [d.items, d.rows, phone]);
  const here = phone?.lat != null && phone.lng != null ? { lat: phone.lat, lng: phone.lng, acc: phone.accuracy_m ?? null } : null;
  const air = d.airpods;

  // Memoized (1.49.0): the 35 checks + spark used to recompute on every
  // render of the sheet — every 15 s age tick and every realtime row update
  // re-ran them over the full item list and history.
  const packInput = useMemo(
    () => ({
      // Only the phone this sheet is showing — merging every phone record on the account
      // (e.g. an old iPhone11,8 next to the current iPhone16,1) made the checks describe a
      // phone that isn't this one.
      phones: phone ? [{ id: phone.device_id, label: phone.label, battery: phone.battery, charging: !!phone.charging, lastSeen: phone.last_seen }] : [],
      items: d.items.map((item) => ({ id: item.id, name: item.name, kind: item.kind, seenAt: item.seen_at, batteryL: item.battery_l, batteryR: item.battery_r, batteryC: item.battery_c, linked: !!item.linked_device_id, hasPlace: item.lat != null })),
      history: d.history,
      threshold: prefs.airpodsLow || 20,
      chargeLimit: prefs.chargeLimit,
      now: d.now,
      titles: d.items.map((item) => item.name),
    }),
    [phone, d.items, d.history, prefs.airpodsLow, prefs.chargeLimit, d.now],
  );
  const checks = useMemo(
    () =>
      packLines({
        ...packInput,
        lessonStart: null,
        words: 0,
        statuses: [],
        dropExpires: [],
        queueSec: [],
        links: [],
        lastCallName: null,
        lastCallAgo: "",
      }),
    [packInput],
  );
  const spark = useMemo(() => packSpark(d.history.map((row) => row.pct)), [d.history]);
  return (
    <div className="space-y-3">
      <Card title="35 checks" hint={NOT_FIND_MY}>
        {spark && <svg viewBox="0 0 80 24" className="mb-2 h-6 w-full" aria-hidden><path d={spark} fill="none" stroke="currentColor" strokeWidth="2" /></svg>}
        <ol className="max-h-48 space-y-1 overflow-y-auto text-xs text-sub">
          {checks.map((line) => <li key={line.slice(0, 4)}>{line}</li>)}
        </ol>
        <p className="mt-2 text-[11px] text-faint">{PACK35.length} named checks across Nexus, Acetate, Distro, Untitled, Link, Call, Browser, and KRÉTA.</p>
      </Card>
      <Card title="Alerts" hint="While Nexus is open. Saved on this device.">
        <Row label="AirPods low battery" value={prefs.airpodsLow} options={[0, 10, 20, 30] as const} fmt={(v) => (v ? `${v}%` : "Off")} onPick={(v) => setDevicePrefs({ airpodsLow: v })} />
        <Row label="AirPods case battery reminder" value={prefs.caseLow} options={[0, 10, 20, 30] as const} fmt={(v) => (v ? `${v}%` : "Off")} onPick={(v) => setDevicePrefs({ caseLow: v })} />
        <Row label="Phone charge limit (tell me to unplug)" value={prefs.chargeLimit} options={[0, 80, 90] as const} fmt={(v) => (v ? `${v}%` : "Off")} onPick={(v) => setDevicePrefs({ chargeLimit: v })} />
        <Row label="Ear-rest reminder while music plays" value={prefs.breakEvery} options={[0, 45, 60, 90] as const} fmt={(v) => (v ? `${v} min` : "Off")} onPick={(v) => setDevicePrefs({ breakEvery: v })} />
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={prefs.fahrenheit} onChange={(e) => setDevicePrefs({ fahrenheit: e.target.checked })} /> Show temperature in °F
        </label>
        <div className="mt-2">
          <Act
            onClick={() => {
              const fired: string[] = [];
              if (prefs.airpodsLow > 0) fired.push(`AirPods low battery (at ${prefs.airpodsLow}%) — test`);
              if (prefs.caseLow > 0) fired.push(`AirPods case reminder (at ${prefs.caseLow}%) — test`);
              if (prefs.chargeLimit > 0) fired.push(`Charge limit ${prefs.chargeLimit}% — test: you can unplug`);
              if (prefs.breakEvery > 0) fired.push(`Ear-rest reminder (${prefs.breakEvery} min) — test`);
              if (!fired.length) {
                toast("No alerts are switched on — enable one above, then test.", "info");
                return;
              }
              fired.forEach((body, i) => window.setTimeout(() => toast(body, "info"), i * 350));
              if ("Notification" in window && Notification.permission === "granted") {
                try {
                  new Notification("Nexus alert test", { body: fired[0] });
                } catch {
                  /* toasts already cover it */
                }
              }
            }}
          >
            <BellRing className="size-4" /> Test my alerts
          </Act>
        </div>
      </Card>

      <Card title="Phone battery · last 24 h">
        <BatteryGraph history={d.history} now={d.now} />
      </Card>

      <BatteryHistoryCard d={d} />

      <LocationHistoryCard d={d} />

      <Card title="AirPods guide">
        <AirpodsGuide defaultName={air?.name ?? "AirPods Pro"} />
      </Card>

      <Card title="Remote actions" hint={remote ? `On ${phone!.label}. Phone Link must be on, with Nexus open or awake.` : "Use these from your laptop to control your phone."}>
        {remote ? (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <Act disabled={busy} onClick={() => guard(() => sendCommand(phone!.device_id, "vibrate"), "Vibrating")}>
                <Smartphone className="size-4" /> Vibrate
              </Act>
              <Act disabled={busy} onClick={() => guard(() => sendCommand(phone!.device_id, "torch"), "Flashlight toggled")}>
                <Zap className="size-4" /> Flashlight
              </Act>
              <Act disabled={busy} onClick={() => guard(() => sendCommand(phone!.device_id, "ring"), "Ringing")}>
                <BellRing className="size-4" /> Ring
              </Act>
            </div>
            <div className="flex gap-2">
              <input value={msg} maxLength={240} onChange={(e) => setMsg(e.target.value)} placeholder="Show a message on the phone…" className="min-w-0 flex-1 rounded-lg bg-input px-3 py-2 text-sm outline-none" />
              <Act disabled={busy || !msg.trim()} onClick={() => guard(() => sendCommand(phone!.device_id, "message", { text: msg.trim() }).then(() => setMsg("")), "Sent")}>
                <MessageSquare className="size-4" /> Send
              </Act>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-sub">Silence phone:</span>
              {[30, 60, 120, 0].map((m) => (
                <Chip key={m} onClick={() => guard(() => setDeviceFocus(phone!.device_id, m), m ? `Silenced for ${m} min` : "Silence ended")}>
                  {m ? `${m} min` : "End"}
                </Chip>
              ))}
              <Moon className="size-3.5 text-sub" />
            </div>
            <div className="flex gap-2">
              <input value={lostMsg} maxLength={280} onChange={(e) => setLostMsg(e.target.value)} placeholder="Lost-mode message (e.g. call +36…)" className="min-w-0 flex-1 rounded-lg bg-input px-3 py-2 text-sm outline-none" />
              <Act tone="danger" disabled={busy} onClick={() => guard(() => setDeviceFlags(phone!.device_id, { lost: !phone!.lost, lost_message: lostMsg.trim() || null }), phone!.lost ? "Lost mode off" : "Lost mode on")}>
                <ShieldAlert className="size-4" /> {phone!.lost ? "End" : "Lost mode"}
              </Act>
            </div>
            <Act
              disabled={busy}
              onClick={() =>
                guard(async () => {
                  const row = await startDeviceShare(phone!.device_id, 60);
                  const link = `${window.location.origin}/locator/s/${row.token}`;
                  try {
                    await navigator.clipboard.writeText(link);
                  } catch {
                    toast(link, "info");
                  }
                }, "One-hour live location link copied")
              }
            >
              <Share2 className="size-4" /> Share live location (1 h link)
            </Act>
          </div>
        ) : (
          <p className="text-sm text-sub">{phone ? "You're on the phone itself. Open Nexus on a laptop to use these." : "No phone linked yet."}</p>
        )}
      </Card>

      <Card title="Items" hint={`${d.items.length} saved`}>
        <div className="flex flex-wrap gap-2">
          <Act
            tone="accent"
            disabled={busy || !d.items.length}
            onClick={() =>
              guard(async () => {
                const targets = d.items.filter((i) => !i.linked_device_id);
                if (here) await Promise.all(targets.map((i) => setItemPlace(i.id, { lat: here.lat, lng: here.lng, accuracy: here.acc, seenBy: phone?.label ?? null })));
                else await Promise.all(targets.map((i) => markItemHere(i.id, "This device")));
              }, "Everything marked here")
            }
          >
            Mark all here
          </Act>
          <Act disabled={!pins.length} onClick={() => setAllMap((v) => !v)}>
            <MapPinned className="size-4" /> {allMap ? "Hide map" : "All on map"}
          </Act>
          <Act disabled={!d.items.length} onClick={() => download("nexus-items.csv", itemsToCsv(d.items), "text/csv")}>
            <Download className="size-4" /> Export CSV
          </Act>
        </div>
        {allMap && pins.length > 0 && (
          <div className="mt-2 h-56 overflow-hidden rounded-xl">
            <PinMap calm pins={pins} className="h-full w-full" />
          </div>
        )}
      </Card>
    </div>
  );
}
