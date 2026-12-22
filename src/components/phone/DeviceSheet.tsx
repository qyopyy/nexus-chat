"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BatteryCharging, BellRing, BellOff, Bluetooth, Copy, Crosshair, ExternalLink, Link2, LocateFixed, MapPin, Plus, Search, ShieldAlert, Trash2, Volume2, X } from "lucide-react";
import PinMap from "@/components/maps/PinMap";
import { toast } from "@/store/app";
import { sendCommand } from "@/lib/phoneLink";
import { locatorOptIn, refreshLocationNow, setDeviceFlags, setLocatorOptIn } from "@/lib/locator";
import { refreshHandset, platformLabel, setHandsetLinkUrl, clearHandsetLink, type Handset } from "@/lib/handset";
import { makePart } from "@/lib/deviceReadings";
import { addItem, deleteItem, markItemHere, setAirpodsBattery, setItemPlace, setWatched, watchedItems, type NexusItem } from "@/lib/nexusItems";
import { SOUND_PROFILES, getItemProfile, matchProfile, setItemProfile } from "@/lib/soundProfiles";
import { useAcetatePlayer } from "@/lib/acetatePlayer";
import { DEVICE_PRESETS, ITEM_KINDS, agoText, clampPct, coordPlain, coordText, distanceM, distanceText, isAudioKind, kindIcon, mapLinks, nearestFirst, searchItems, tempText, weatherText } from "@/lib/deviceBar";
import { cn } from "@/lib/utils";
import { ToolsTab } from "./DeviceExtras";
import { directionsLink, fmtBytes, imbalance, iphoneGuess, kindGroup, shareText, staleDays, airpodsModelFor, type KindGroup } from "@/lib/deviceTools";
import { NOT_FIND_MY, SHARE_HOUR_CHOICES, listenHoursLeft, placeSentence, separatedBuds, tagFreshness } from "@/lib/pack35";
import { myItemShares, revokeItemShare, shareItemPlace, type ItemShare } from "@/lib/itemShares";
import { SOURCE_LABEL, ageLabel, clampLinkHours, linkExpiresAt, linkForItem, linkLive, linkOfferUrl, lowerBud, makeLinkCode, parseBatteryServiceValue, parseLinkOffer, rememberAirpodsSource, saveLink } from "@/lib/deviceReadings";
import { circleFriends } from "@/lib/circle";
import { useApp } from "@/store/app";
import { updateItem } from "@/lib/nexusItems";
import type { DeviceBarData } from "./useDeviceBar";

type Spot = { lat: number; lng: number; accuracy: number | null; at: string | null };

/** Where an item is: a linked device's live position wins over the saved spot. */
function spotOf(item: NexusItem, rows: Handset[]): Spot | null {
  const dev = item.linked_device_id ? rows.find((r) => r.device_id === item.linked_device_id) : null;
  if (dev?.lat != null && dev.lng != null) return { lat: dev.lat, lng: dev.lng, accuracy: dev.accuracy_m ?? null, at: dev.loc_at ?? null };
  if (item.lat != null && item.lng != null) return { lat: item.lat, lng: item.lng, accuracy: item.accuracy_m, at: item.seen_at };
  return null;
}

const fail = (e: unknown) => toast(e instanceof Error ? e.message : "Something went wrong", "error");
async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast("Copied", "success");
  } catch {
    toast(text, "info");
  }
}

function Btn({ children, onClick, disabled, tone }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; tone?: "accent" | "danger" }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={cn("flex items-center justify-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold transition active:scale-95 disabled:opacity-40", tone === "accent" ? "bg-accent text-white" : tone === "danger" ? "bg-dnd/15 text-dnd" : "bg-hover text-txt")}>
      {children}
    </button>
  );
}

function ItemShare({ itemId }: { itemId: string }) {
  const profiles = useApp((s) => s.profiles);
  const [friends, setFriends] = useState<string[]>([]);
  const [viewer, setViewer] = useState("");
  const [hours, setHours] = useState<(typeof SHARE_HOUR_CHOICES)[number]>(8);
  const [shares, setShares] = useState<ItemShare[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void circleFriends().then(setFriends).catch(() => setFriends([]));
    void myItemShares(itemId).then(setShares).catch(() => setShares([]));
  }, [itemId]);
  return (
    <div className="rounded-xl bg-menu p-3 text-xs">
      <p className="font-semibold text-txt">Share this place</p>
      <p className="mt-1 text-sub">One person can see the name and the last place until the time runs out. They do not see notes or battery.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <select value={viewer} onChange={(e) => setViewer(e.target.value)} className="rounded-lg bg-input px-2 py-1 text-sm text-txt">
          <option value="">Friend</option>
          {friends.map((id) => (
            <option key={id} value={id}>{profiles[id]?.display_name || profiles[id]?.username || "Friend"}</option>
          ))}
        </select>
        <select value={hours} onChange={(e) => setHours(Number(e.target.value) as typeof hours)} className="rounded-lg bg-input px-2 py-1 text-sm text-txt">
          {SHARE_HOUR_CHOICES.map((n) => (
            <option key={n} value={n}>{n}h</option>
          ))}
        </select>
        <button
          type="button"
          disabled={busy || !viewer}
          className="rounded-full bg-accent px-3 py-1 font-semibold text-white disabled:opacity-40"
          onClick={() => {
            setBusy(true);
            void shareItemPlace(itemId, viewer, hours)
              .then(() => myItemShares(itemId))
              .then(setShares)
              .then(() => toast("Place shared", "success"))
              .catch((e: Error) => toast(e.message, "error"))
              .finally(() => setBusy(false));
          }}
        >
          Share
        </button>
      </div>
      <ul className="mt-2 space-y-1">
        {shares.filter((row) => !row.revoked).map((row) => (
          <li key={row.id} className="flex items-center justify-between gap-2">
            <span>{profiles[row.viewer_id]?.display_name || "Friend"} until {new Date(row.expires_at).toLocaleString()}</span>
            <button type="button" className="text-dnd" onClick={() => void revokeItemShare(row.id).then(() => setShares((list) => list.map((item) => item.id === row.id ? { ...item, revoked: true } : item))).catch((e: Error) => toast(e.message, "error"))}>Revoke</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Coords({ s, label }: { s: Spot; label?: string }) {
  const links = mapLinks(s.lat, s.lng);
  return (
    <div className="rounded-xl bg-rail p-3">
      <div className="text-[0.7rem] font-bold tracking-wide text-faint uppercase">{label ?? "Exact location"}</div>
      <div className="mt-1 font-mono text-sm break-all select-all">{coordText(s.lat, s.lng)}</div>
      <div className="font-mono text-xs text-sub select-all">{coordPlain(s.lat, s.lng)}</div>
      <div className="mt-1 text-xs text-sub">
        {s.accuracy != null ? `±${Math.round(s.accuracy)} m · ` : ""}
        updated {agoText(s.at)}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <Btn onClick={() => void copy(coordPlain(s.lat, s.lng))}>
          <Copy className="size-4" /> Copy
        </Btn>
        <a href={links.apple} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 rounded-full bg-hover px-3.5 py-2 text-sm font-semibold">
          <ExternalLink className="size-4" /> Apple Maps
        </a>
        <a href={links.google} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 rounded-full bg-hover px-3.5 py-2 text-sm font-semibold">
          <ExternalLink className="size-4" /> Google Maps
        </a>
      </div>
    </div>
  );
}

export default function DeviceSheet({ d, onClose }: { d: DeviceBarData; onClose: () => void }) {
  const [tab, setTab] = useState<"phone" | "items" | "tools">("phone");
  return (
    <div className="fixed inset-0 z-[80] grid place-items-end bg-black/60 sm:place-items-center" onClick={onClose}>
      <div className="flex max-h-[92dvh] w-full max-w-lg animate-pop flex-col overflow-hidden rounded-t-3xl bg-menu text-txt shadow-2xl ring-1 ring-white/10 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 px-4 pt-4 pb-2">
          <h2 className="flex-1 text-lg font-bold">Devices & items</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-9 place-items-center rounded-full text-sub hover:bg-hover">
            <X className="size-5" />
          </button>
        </div>
        <div className="mx-4 mb-2 grid grid-cols-3 rounded-full bg-rail p-1 text-sm font-semibold">
          {(["phone", "items", "tools"] as const).map((t) => (
            <button key={t} type="button" onClick={() => setTab(t)} className={cn("rounded-full py-1.5 transition", tab === t ? "bg-accent text-white" : "text-sub")}>
              {t === "phone" ? "Phone" : t === "items" ? `Items${d.items.length ? ` (${d.items.length})` : ""}` : "Tools"}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-5">{tab === "phone" ? <PhoneTab d={d} /> : tab === "items" ? <ItemsTab d={d} /> : <ToolsTab d={d} />}</div>
      </div>
    </div>
  );
}

function PhoneTab({ d }: { d: DeviceBarData }) {
  const { phone } = d;
  const [busy, setBusy] = useState("");
  const guess = typeof window !== "undefined" && d.isThisPhone ? iphoneGuess(window.screen.width, window.screen.height, window.devicePixelRatio) : null;
  if (!phone) {
    return (
      <div className="rounded-xl bg-rail p-4 text-sm text-sub">
        No phone is linked yet. Open Nexus on your phone and sign in, then turn on Phone Link.{" "}
        <Link href="/phone" className="font-semibold text-accent">
          Open Phone Link
        </Link>
      </div>
    );
  }
  const spot: Spot | null = phone.lat != null && phone.lng != null ? { lat: phone.lat, lng: phone.lng, accuracy: phone.accuracy_m ?? null, at: phone.loc_at ?? null } : null;
  const online = d.now - Date.parse(phone.last_seen) < 3 * 60_000;
  const run = async (name: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(name);
    try {
      await fn();
      if (ok) toast(ok, "success");
      d.reload();
    } catch (e) {
      fail(e);
    } finally {
      setBusy("");
    }
  };
  const send = (kind: "ring" | "find_stop" | "locate") => sendCommand(phone.device_id, kind);
  return (
    <div className="space-y-3">
      {d.isThisPhone && <NexusLinkOffer d={d} />}
      <div className="rounded-xl bg-rail p-3">
        <div className="flex items-center gap-2">
          <span className="flex-1 truncate font-semibold">{phone.label}</span>
          <span className={cn("text-xs font-semibold", online ? "text-[#63d36a]" : "text-sub")}>{online ? "Online" : `Seen ${agoText(phone.last_seen)}`}</span>
        </div>
        <div className="mt-0.5 text-xs text-sub">
          {[platformLabel(phone.platform), phone.model].filter(Boolean).join(" · ")}
          {phone.storage_bytes ? ` · ${fmtBytes(phone.storage_bytes)} used by Nexus` : ""}
        </div>
        {d.batteryReading ? (
          <div className="mt-1 text-xs">
            <span className="font-semibold text-txt">{d.batteryReading.pct}%</span>
            {d.batteryReading.charging || phone.charging ? <span className="text-sub"> charging</span> : null}
            <span className="text-sub"> · updated {agoText(new Date(d.batteryReading.at).toISOString(), d.now)} · via {SOURCE_LABEL[d.batteryReading.source]}</span>
            {d.batteryState === "stale" && <span className="ml-1 rounded-full bg-[#ffb340]/15 px-2 py-0.5 font-bold text-[#ffb340]">Stale — not current</span>}
          </div>
        ) : (
          <div className="mt-1 text-xs text-sub">No battery reading yet — iPhone Safari can't share battery; the Nexus app can.</div>
        )}
        {d.phones.length > 1 && <div className="mt-1 text-xs text-sub">Showing your most recently seen phone ({phone.label}); {d.phones.length - 1} older phone record{d.phones.length > 2 ? "s are" : " is"} kept separate, never merged into this card.</div>}
        {d.isThisPhone && guess && <div className="mt-0.5 text-xs text-sub">Looks like: {guess}</div>}
        {(d.place || d.weather) && (
          <div className="mt-2 flex items-center gap-2 text-sm">
            <MapPin className="size-4 shrink-0 text-sub" />
            <span className="min-w-0 flex-1 truncate">{d.place || "—"}</span>
            {d.weather && (
              <span className="shrink-0 font-semibold">
                {weatherText(d.weather.code, d.weather.isDay).icon} {tempText(d.weather.tempC, d.prefs.fahrenheit)} · {weatherText(d.weather.code, d.weather.isDay).text}
              </span>
            )}
          </div>
        )}
      </div>

      {spot ? (
        <>
          <Coords s={spot} label="Exact location of this phone" />
          <div className="h-48 overflow-hidden rounded-xl">
            <PinMap calm pins={[{ id: phone.device_id, lat: spot.lat, lng: spot.lng, label: phone.label, accuracy: spot.accuracy }]} className="h-full w-full" />
          </div>
        </>
      ) : (
        <div className="rounded-xl bg-rail p-3 text-sm text-sub">Location is off for this phone. {d.isThisPhone ? "Turn it on below." : "Turn on location sharing in Nexus on the phone (Phone Link → Locator)."}</div>
      )}

      {d.isThisPhone ? (
        <div className="flex flex-wrap gap-2">
          <Btn tone="accent" disabled={busy === "share"} onClick={() => void run("share", async () => { if (!locatorOptIn()) await setLocatorOptIn(true); await refreshLocationNow(); await refreshHandset(); }, "Location updated")}>
            <LocateFixed className="size-4" /> {locatorOptIn() ? "Update my location" : "Share my location"}
          </Btn>
          <Btn disabled={busy === "bat"} onClick={() => void run("bat", () => refreshHandset(), "Fresh battery reading sent")}>
            <BatteryCharging className="size-4" /> Request fresh reading
          </Btn>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <Btn tone="accent" disabled={!!busy} onClick={() => void run("ring", () => send("ring"), "Ringing your phone")}>
              <BellRing className="size-4" /> Ring phone
            </Btn>
            <Btn disabled={!!busy} onClick={() => void run("bat", () => sendCommand(phone.device_id, "battery_now"), "Asked the phone for a fresh battery reading")}>
              <BatteryCharging className="size-4" /> Request fresh reading
            </Btn>
            <Btn disabled={!!busy} onClick={() => void run("stop", () => send("find_stop"), "Stopped")}>
              <BellOff className="size-4" /> Stop
            </Btn>
            <Btn disabled={!!busy} onClick={() => void run("loc", () => send("locate"), "Asked the phone for a fresh location")}>
              <Crosshair className="size-4" /> Locate now
            </Btn>
            <Btn tone="danger" disabled={!!busy} onClick={() => void run("lost", () => setDeviceFlags(phone.device_id, { lost: !phone.lost }), phone.lost ? "Lost mode off" : "Lost mode on")}>
              <ShieldAlert className="size-4" /> {phone.lost ? "End lost mode" : "Lost mode"}
            </Btn>
          </div>
          <p className="text-xs text-sub">
            {phone.control_enabled ? "Ring and Locate run while Nexus is open or awake. If the phone is asleep, your command sends it a notification; tapping it runs the command. iPhone can't ring a phone that has fully closed the app." : "Phone Link is off on this phone. Open Nexus there once and it switches on, or enable it under Phone Link."}
          </p>
          <p className="text-xs text-sub">Battery and location refresh about every minute while Nexus is open on the phone — including with the screen off inside the installed app. A fully closed app is suspended by iOS/Android, so then only the background report (about every 15 min, OS-timed) lands, and the age above always tells the truth.</p>
        </>
      )}
    </div>
  );
}

/** On the phone itself: a pending Nexus Link offer (written to this phone's link_url by the owner's other device) waits for a tap. */
function NexusLinkOffer({ d }: { d: DeviceBarData }) {
  const offer = parseLinkOffer(d.phone?.link_url);
  const item = offer ? d.items.find((i) => i.id === offer.itemId) : null;
  const [busy, setBusy] = useState(false);
  if (!offer || !item) return null;
  const done = (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    void fn().then(() => { toast(ok, "success"); d.reload(); }).catch(fail).finally(() => setBusy(false));
  };
  return (
    <div className="rounded-xl bg-accent/15 p-3">
      <div className="flex items-center gap-2 text-sm font-semibold"><Link2 className="size-4" /> Nexus Link request</div>
      <p className="mt-1 text-xs text-sub">
        Report for <span className="font-semibold text-txt">{item.name}</span> from this phone? Code <span className="font-mono font-bold text-txt">{offer.code}</span> · expires {new Date(offer.expiresAt).toLocaleString()}. This phone becomes the reporter: you type the Left / Right / Case percentages here (iPhone doesn't let apps read AirPods battery directly), and the item's place follows this phone.
      </p>
      <div className="mt-2 flex gap-2">
        <Btn
          tone="accent"
          disabled={busy}
          onClick={() =>
            done(async () => {
              await updateItem(item.id, { linked_device_id: d.mine });
              saveLink({ itemId: item.id, code: offer.code, phoneDeviceId: d.mine, createdAt: Date.now(), expiresAt: offer.expiresAt, revoked: false });
              await clearHandsetLink();
            }, "This phone now reports for " + item.name)
          }
        >
          Confirm link
        </Btn>
        <Btn disabled={busy} onClick={() => done(() => clearHandsetLink(), "Link request dismissed")}>Dismiss</Btn>
      </div>
    </div>
  );
}

/** Desktop side of Nexus Link + the linked-phone actions (Locate / Play sound) for an AirPods item. */
function AirpodsLinkSection({ item, d }: { item: NexusItem; d: DeviceBarData }) {
  const [hours, setHours] = useState(24);
  const [busy, setBusy] = useState(false);
  const link = linkForItem(item.id);
  const live = linkLive(link, d.now);
  const linkedPhone = item.linked_device_id ? d.rows.find((r) => r.device_id === item.linked_device_id) : null;
  const target = d.phone && d.phone.device_id !== d.mine ? d.phone : d.rows.find((r) => r.kind === "phone" && r.device_id !== d.mine) ?? null;
  const guard = (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    void fn().then(() => { if (ok) toast(ok, "success"); d.reload(); }).catch(fail).finally(() => setBusy(false));
  };
  if (item.linked_device_id === d.mine) {
    return (
      <div className="rounded-xl bg-menu p-3">
        <div className="text-sm font-semibold">Nexus Link · this phone reports</div>
        <p className="mt-1 text-xs text-sub">Type the Left / Right / Case percentages in the battery box above whenever you check them — they are saved as a Nexus Link report with the time, and this item's place follows this phone. Nexus can't read AirPods battery by itself on iPhone, and it doesn't use Find My.</p>
        <div className="mt-2">
          <Btn disabled={busy} onClick={() => guard(() => updateItem(item.id, { linked_device_id: null }), "Unlinked")}>Stop reporting from this phone</Btn>
        </div>
      </div>
    );
  }
  return (
    <div className="rounded-xl bg-menu p-3">
      <div className="text-sm font-semibold">Nexus Link</div>
      <p className="mt-1 text-xs text-sub">
        Link a Nexus phone to report these AirPods: the phone confirms a one-time code, then its Nexus shows the Left / Right / Case entry and the item's place follows that phone. Nexus can't ring AirPods directly or use Apple's Find My network — “Play sound” plays a loud find-me sound on the linked phone (through the AirPods if they're its active output).
      </p>
      {linkedPhone ? (
        <p className="mt-2 text-xs text-sub">Reporting phone: <span className="font-semibold text-txt">{linkedPhone.label}</span>{live && link ? ` · code ${link.code} until ${new Date(link.expiresAt).toLocaleString()}` : ""}</p>
      ) : live && link ? (
        <p className="mt-2 text-xs text-sub">Waiting for the phone to confirm code <span className="font-mono font-bold text-txt">{link.code}</span> (expires {new Date(link.expiresAt).toLocaleString()}). Open Nexus on the phone and tap Confirm.</p>
      ) : target ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <select value={hours} onChange={(e) => setHours(Number(e.target.value))} className="rounded-lg bg-input px-2 py-1.5 text-sm" aria-label="Link lasts">
            {[1, 8, 24, 72].map((h) => (
              <option key={h} value={h}>{h}h</option>
            ))}
          </select>
          <Btn
            tone="accent"
            disabled={busy}
            onClick={() =>
              guard(async () => {
                const fresh = { itemId: item.id, code: makeLinkCode(), phoneDeviceId: target.device_id, createdAt: Date.now(), expiresAt: linkExpiresAt(Date.now(), clampLinkHours(hours)), revoked: false };
                saveLink(fresh);
                await setHandsetLinkUrl(target.device_id, linkOfferUrl(fresh));
              }, `Code sent to ${target.label} — confirm it there`)
            }
          >
            <Link2 className="size-4" /> Add AirPods Pro with Nexus Link
          </Btn>
        </div>
      ) : (
        <p className="mt-2 text-xs text-sub">No other Nexus phone is linked to this account yet — open Nexus on the phone first.</p>
      )}
      {(live || linkedPhone) && (
        <div className="mt-2">
          <Btn
            disabled={busy}
            onClick={() =>
              guard(async () => {
                if (link) saveLink({ ...link, revoked: true });
                if (target) await setHandsetLinkUrl(target.device_id, null);
                if (linkedPhone) await setHandsetLinkUrl(linkedPhone.device_id, null);
                if (item.linked_device_id) await updateItem(item.id, { linked_device_id: null });
              }, "Nexus Link revoked")
            }
          >
            Revoke link
          </Btn>
        </div>
      )}
    </div>
  );
}

function ItemsTab({ d }: { d: DeviceBarData }) {
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [group, setGroup] = useState<KindGroup | "all">("all");
  const here = d.phone?.lat != null && d.phone?.lng != null ? { lat: d.phone.lat, lng: d.phone.lng } : null;
  const shown = useMemo(
    () =>
      nearestFirst(searchItems(d.items, q).filter((it) => group === "all" || kindGroup(it.kind) === group), (it) => {
        const s = spotOf(it, d.rows);
        return s && here ? distanceM(here, s) : null;
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [d.items, d.rows, q, group, here?.lat, here?.lng],
  );
  if (d.needSetup) return <div className="rounded-xl bg-rail p-4 text-sm text-sub">Items need a one-time database setup (the file <code>20261129120000_nexus_items.sql</code>). Ask the owner to run it, then reopen this.</div>;
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-sub" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search items, places…" className="w-full rounded-full bg-rail py-2 pr-3 pl-9 text-sm outline-none ring-accent/60 placeholder:text-sub focus:ring-2" />
        </div>
        <Btn tone="accent" onClick={() => setAdding((v) => !v)}>
          <Plus className="size-4" /> Add
        </Btn>
      </div>
      <div className="flex gap-1.5">
        {([["all", "All"], ["audio", "🎧 Audio"], ["devices", "📱 Devices"], ["everyday", "🔑 Everyday"]] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setGroup(id)} className={cn("rounded-full px-3 py-1 text-xs font-semibold transition", group === id ? "bg-accent text-white" : "bg-rail text-sub hover:text-txt")}>
            {label}
          </button>
        ))}
      </div>
      <p className="rounded-xl bg-menu p-3 text-xs text-sub">{NOT_FIND_MY}</p>
      {d.itemsError && <p className="text-xs text-dnd">{d.itemsError}</p>}
      {adding && <AddForm d={d} done={() => setAdding(false)} />}
      {shown.length === 0 && !adding && <p className="rounded-xl bg-rail p-4 text-sm text-sub">{d.items.length ? "Nothing matches." : "Add AirPods, keys, a bag, a laptop — anything. Mark where it is, search for it later, and see it on the map."}</p>}
      {shown.map((it) => (
        <ItemCard key={it.id} item={it} d={d} />
      ))}
    </div>
  );
}

function AddForm({ d, done }: { d: DeviceBarData; done: () => void }) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState("airpods");
  const [dev, setDev] = useState("");
  const [busy, setBusy] = useState(false);
  const label = ITEM_KINDS.find((k) => k.id === kind)?.label ?? "";
  return (
    <div className="space-y-2 rounded-xl bg-rail p-3">
      <div className="flex flex-wrap gap-1.5">
        {DEVICE_PRESETS.map((p) => (
          <button
            key={p.name}
            type="button"
            onClick={() => {
              setName(p.name);
              setKind(p.kind);
            }}
            className={cn("rounded-full px-2.5 py-1 text-xs font-semibold transition", name === p.name && kind === p.kind ? "bg-accent text-white" : "bg-menu text-sub hover:text-txt")}
          >
            {kindIcon(p.kind)} {p.name}
          </button>
        ))}
      </div>
      <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder={`Name (e.g. My ${label})`} className="w-full rounded-lg bg-input px-3 py-2 text-sm outline-none ring-accent/60 focus:ring-2" />
      <select value={kind} onChange={(e) => setKind(e.target.value)} className="w-full rounded-lg bg-input px-3 py-2 text-sm">
        {ITEM_KINDS.map((k) => (
          <option key={k.id} value={k.id}>
            {k.icon} {k.label}
          </option>
        ))}
      </select>
      {d.rows.length > 0 && (
        <select value={dev} onChange={(e) => setDev(e.target.value)} className="w-full rounded-lg bg-input px-3 py-2 text-sm">
          <option value="">Not a Nexus device (I'll mark its place)</option>
          {d.rows.map((r) => (
            <option key={r.device_id} value={r.device_id}>
              Follow {r.label} live
            </option>
          ))}
        </select>
      )}
      <div className="flex gap-2">
        <Btn
          tone="accent"
          disabled={busy || !name.trim()}
          onClick={() => {
            setBusy(true);
            void addItem({ name, kind, linked_device_id: dev || null })
              .then(() => {
                d.reload();
                done();
              })
              .catch(fail)
              .finally(() => setBusy(false));
          }}
        >
          Save
        </Btn>
        <Btn onClick={done}>Cancel</Btn>
      </div>
    </div>
  );
}

type WebBluetooth = {
  requestDevice: (opts: unknown) => Promise<{ gatt?: { connect: () => Promise<{ getPrimaryService: (s: string) => Promise<{ getCharacteristic: (c: string) => Promise<{ readValue: () => Promise<DataView> }> }> }> } }>;
};

/** Desktop Chrome can read the Bluetooth Battery Service (one percent — you pick which part it belongs to). */
function BluetoothRead({ item, d, bat, setBat }: { item: NexusItem; d: DeviceBarData; bat: { l: string; r: string; c: string }; setBat: (b: { l: string; r: string; c: string }) => void }) {
  const [part, setPart] = useState<"l" | "r" | "c">("c");
  const [busy, setBusy] = useState(false);
  const bt = (navigator as unknown as { bluetooth?: WebBluetooth }).bluetooth;
  if (!bt) return null;
  return (
    <span className="flex items-center gap-1.5">
      <select value={part} onChange={(e) => setPart(e.target.value as "l" | "r" | "c")} className="rounded-lg bg-input px-2 py-1.5 text-xs" aria-label="Apply Bluetooth reading to">
        <option value="l">Left</option>
        <option value="r">Right</option>
        <option value="c">Case</option>
      </select>
      <Btn
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void (async () => {
            const device = await bt.requestDevice({ filters: [{ services: ["battery_service"] }] });
            const server = await device.gatt!.connect();
            const service = await server.getPrimaryService("battery_service");
            const ch = await service.getCharacteristic("battery_level");
            const v = parseBatteryServiceValue(await ch.readValue());
            if (v == null) throw new Error("That device did not report a battery level");
            const next = { ...bat, [part]: String(v) };
            setBat(next);
            await setAirpodsBattery(item.id, { l: next.l === "" ? null : clampPct(Number(next.l)), r: next.r === "" ? null : clampPct(Number(next.r)), c: next.c === "" ? null : clampPct(Number(next.c)) });
            rememberAirpodsSource(item.id, new Date().toISOString(), "bluetooth");
            toast(`Bluetooth read: ${v}% saved`, "success");
            d.reload();
          })().catch(fail).finally(() => setBusy(false));
        }}
      >
        <Bluetooth className="size-4" /> Read via Bluetooth
      </Btn>
    </span>
  );
}

function ItemCard({ item, d }: { item: NexusItem; d: DeviceBarData }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const spot = spotOf(item, d.rows);
  const stale = staleDays(spot?.at);
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState({ name: item.name, kind: item.kind, note: item.note ?? "" });
  const here = d.phone?.lat != null && d.phone?.lng != null ? { lat: d.phone.lat, lng: d.phone.lng } : null;
  const dist = spot && here ? distanceText(distanceM(here, spot)) : "";
  const linked = item.linked_device_id ? d.rows.find((r) => r.device_id === item.linked_device_id) : null;
  const [bat, setBat] = useState({ l: item.battery_l?.toString() ?? "", r: item.battery_r?.toString() ?? "", c: item.battery_c?.toString() ?? "" });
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
  const pct = (s: string) => (s.trim() === "" ? null : clampPct(Number(s)));
  return (
    <div className="rounded-xl bg-rail">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-3 p-3 text-left">
        <span className="text-2xl">{kindIcon(item.kind)}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{item.name}</span>
          <span className="block truncate text-xs text-sub">{spot ? `${item.place || "Saved spot"} · ${agoText(spot.at)}${dist ? ` · ${dist} from your phone` : ""}` : "No location yet"}</span>
        </span>
        {linked && <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[0.65rem] font-bold text-accent">LIVE</span>}
        {!linked && stale != null && stale >= 7 && <span className="rounded-full bg-dnd/15 px-2 py-0.5 text-[0.65rem] font-bold text-dnd">{stale} d</span>}
      </button>
      {open && (
        <div className="space-y-2 px-3 pb-3">
          {spot ? (
            <>
              <Coords s={spot} label={linked ? `Live from ${linked.label}` : "Last known spot"} />
              <div className="h-40 overflow-hidden rounded-xl">
                <PinMap calm pins={[{ id: item.id, lat: spot.lat, lng: spot.lng, label: item.name, accuracy: spot.accuracy }]} className="h-full w-full" />
              </div>
            </>
          ) : (
            <p className="text-sm text-sub">Mark where it is so you can find it later.</p>
          )}
          {item.kind === "airpods" && imbalance(item.battery_l, item.battery_r) && <p className="rounded-xl bg-orange-500/15 p-3 text-xs text-orange-300">{imbalance(item.battery_l, item.battery_r)}</p>}
          {item.kind === "airpods" && separatedBuds(item.battery_l, item.battery_r) && <p className="text-xs text-orange-200">The buds are far apart in charge. Put both in the case.</p>}
          {item.kind === "airpods" && (() => {
            const hours = listenHoursLeft(airpodsModelFor(item.name).listenH, item.battery_l, item.battery_r);
            return hours != null ? <p className="text-xs text-sub">About {hours} h of listening left on the lower bud. That is a published estimate, not a live Apple reading.</p> : null;
          })()}
          <p className="text-xs text-sub">Place is {tagFreshness(spot?.at ?? null, Date.now())}. {placeSentence(item.name, item.place, agoText(spot?.at))}</p>
          <ItemShare itemId={item.id} />
          <label className="block text-xs text-sub">
            Follow a Nexus phone
            <select
              className="mt-1 w-full rounded-lg bg-input px-2 py-1.5 text-sm text-txt"
              value={item.linked_device_id ?? ""}
              onChange={(e) => guard(() => updateItem(item.id, { linked_device_id: e.target.value || null }), e.target.value ? "This item now follows that phone" : "Unlinked")}
            >
              <option value="">Marked spot only</option>
              {d.rows.map((row) => (
                <option key={row.device_id} value={row.device_id}>{row.label}</option>
              ))}
            </select>
          </label>
          {item.kind === "airpods" && (() => {
            const atMs = item.battery_at ? Date.parse(item.battery_at) : null;
            const src = (d.airpods?.id === item.id ? d.airpodsBatteries?.l.source : null) ?? (item.linked_device_id ? "nexus-link" : "manual");
            const stale = atMs != null && d.now - atMs > 10 * 60_000;
            const low = lowerBud({ l: makePart(item.battery_l, atMs, src), r: makePart(item.battery_r, atMs, src), c: makePart(item.battery_c, atMs, src) });
            return (
              <div className="rounded-xl bg-menu p-3">
                <div className="text-xs text-sub">
                  Left / Right / Case, each with its source and age. iPhone doesn't let apps read AirPods battery directly, so values come from a Nexus Link phone report, a Bluetooth read (desktop Chrome), or what you type.
                  {atMs != null && <> Last report <span className="font-semibold text-txt">{ageLabel(atMs, d.now)}</span> · via {SOURCE_LABEL[src as keyof typeof SOURCE_LABEL] ?? "Manual"}{stale && <span className="ml-1 rounded-full bg-[#ffb340]/15 px-2 py-0.5 font-bold text-[#ffb340]">Stale</span>}</>}
                  {low != null && <> · lower bud {low}%</>}
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {([["l", "Left"], ["r", "Right"], ["c", "Case"]] as const).map(([k, label]) => (
                    <label key={k} className="text-xs text-sub">
                      {label} %
                      <input inputMode="numeric" value={bat[k]} onChange={(e) => setBat({ ...bat, [k]: e.target.value.replace(/[^0-9]/g, "").slice(0, 3) })} className="mt-1 w-full rounded-lg bg-input px-2 py-1.5 text-sm text-txt outline-none" />
                    </label>
                  ))}
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Btn
                    disabled={busy}
                    onClick={() =>
                      guard(async () => {
                        await setAirpodsBattery(item.id, { l: pct(bat.l), r: pct(bat.r), c: pct(bat.c) });
                        rememberAirpodsSource(item.id, new Date().toISOString(), item.linked_device_id === d.mine ? "nexus-link" : "manual");
                        if (item.linked_device_id === d.mine && d.phone?.lat != null && d.phone?.lng != null) {
                          await setItemPlace(item.id, { lat: d.phone.lat, lng: d.phone.lng, accuracy: d.phone.accuracy_m ?? null, seenBy: d.phone.label });
                        }
                      }, "Battery saved")
                    }
                  >
                    Save battery
                  </Btn>
                  <BluetoothRead item={item} d={d} setBat={setBat} bat={bat} />
                </div>
              </div>
            );
          })()}
          {item.kind === "airpods" && <AirpodsLinkSection item={item} d={d} />}
          {isAudioKind(item.kind) && <SoundTools itemId={item.id} />}
          {!linked && spot && <WatchToggle itemId={item.id} />}
          {edit && (
            <div className="space-y-2 rounded-xl bg-menu p-3">
              <input value={draft.name} maxLength={40} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="w-full rounded-lg bg-input px-3 py-2 text-sm outline-none" aria-label="Name" />
              <select value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value })} className="w-full rounded-lg bg-input px-3 py-2 text-sm">
                {ITEM_KINDS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.icon} {k.label}
                  </option>
                ))}
              </select>
              <textarea value={draft.note} maxLength={200} onChange={(e) => setDraft({ ...draft, note: e.target.value })} placeholder="Notes (serial number, color, where it usually lives…)" className="h-16 w-full rounded-lg bg-input px-3 py-2 text-sm outline-none" />
              <Btn tone="accent" disabled={busy || !draft.name.trim()} onClick={() => guard(() => updateItem(item.id, { name: draft.name.trim(), kind: draft.kind, note: draft.note.trim() || null }).then(() => setEdit(false)), "Saved")}>
                Save
              </Btn>
            </div>
          )}
          {!edit && item.note && <p className="text-xs text-sub">{item.note}</p>}
          <div className="flex flex-wrap gap-2">
            {!linked && (
              <Btn tone="accent" disabled={busy} onClick={() => guard(() => markItemHere(item.id, d.phone?.label ?? "This device"), "Marked here")}>
                <MapPin className="size-4" /> Mark here
              </Btn>
            )}
            {!linked && d.phone?.lat != null && d.phone.lng != null && (
              <Btn disabled={busy} onClick={() => guard(() => setItemPlace(item.id, { lat: d.phone!.lat!, lng: d.phone!.lng!, accuracy: d.phone!.accuracy_m ?? null, seenBy: d.phone!.label }), "Saved at your phone's spot")}>
                At my phone
              </Btn>
            )}
            {linked && linked.kind === "phone" && (
              <Btn disabled={busy} onClick={() => guard(() => sendCommand(linked.device_id, "ring"), "Ringing")}>
                <BellRing className="size-4" /> Ring
              </Btn>
            )}
            {item.kind === "airpods" && linked && linked.kind === "phone" && (
              <>
                <Btn disabled={busy} onClick={() => guard(() => sendCommand(linked.device_id, "locate"), "Asked the linked phone for a fresh location")}>
                  <Crosshair className="size-4" /> Locate
                </Btn>
                <Btn disabled={busy} onClick={() => guard(() => sendCommand(linked.device_id, "ring"), "Playing the find-me sound on the linked phone")}>
                  <Volume2 className="size-4" /> Play sound via phone
                </Btn>
              </>
            )}
            {spot && (
              <a href={directionsLink(spot.lat, spot.lng)} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 rounded-full bg-hover px-3.5 py-2 text-sm font-semibold">
                <ExternalLink className="size-4" /> Walk there
              </a>
            )}
            {spot && (
              <Btn onClick={() => void copy(shareText(item.name, item.place, spot.lat, spot.lng))}>
                <Copy className="size-4" /> Copy share text
              </Btn>
            )}
            <Btn onClick={() => setEdit((v) => !v)}>Edit</Btn>
            <Btn tone="danger" disabled={busy} onClick={() => guard(() => deleteItem(item.id))}>
              <Trash2 className="size-4" /> Remove
            </Btn>
          </div>
        </div>
      )}
    </div>
  );
}

const BAND_LABELS = ["80 Hz", "250 Hz", "1 kHz", "4 kHz", "12 kHz"];

/** Sound profiles for headphones: shapes what Nexus plays (music player EQ). iPhone doesn't let apps change AirPods' own settings. */
function SoundTools({ itemId }: { itemId: string }) {
  const eq = useAcetatePlayer((s) => s.eq);
  const eqOn = useAcetatePlayer((s) => s.eqOn);
  const setBand = useAcetatePlayer((s) => s.setEqBand);
  const [mine, setMine] = useState(() => getItemProfile(itemId));
  const active = eqOn ? matchProfile(eq) : "off";
  const apply = (id: string) => {
    const p = SOUND_PROFILES.find((x) => x.id === id);
    if (!p) return;
    p.eq.forEach((g, i) => setBand(i, g));
    setItemProfile(itemId, id);
    setMine(id);
    toast(`${p.label} on`, "success");
  };
  return (
    <div className="rounded-xl bg-menu p-3">
      <div className="text-sm font-semibold">Sound</div>
      <div className="text-xs text-sub">Shapes the music you play in Nexus. Noise control and system EQ stay in iPhone Settings.</div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {SOUND_PROFILES.map((p) => (
          <button key={p.id} type="button" title={p.hint} onClick={() => apply(p.id)} className={cn("rounded-full px-2.5 py-1 text-xs font-semibold transition", active === p.id ? "bg-accent text-white" : mine === p.id ? "bg-accent/20 text-accent" : "bg-rail text-sub hover:text-txt")}>
            {p.label}
          </button>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-5 gap-2">
        {BAND_LABELS.map((l, i) => (
          <label key={l} className="flex flex-col items-center gap-1 text-[0.65rem] text-sub">
            <input type="range" min={-12} max={12} step={1} value={eq[i] ?? 0} onChange={(e) => setBand(i, Number(e.target.value))} className="h-20 w-5 accent-[var(--accent,#2aabee)] [writing-mode:vertical-lr] [direction:rtl]" aria-label={`${l} gain`} />
            <span className="tabular-nums">{eq[i] ?? 0}</span>
            <span>{l}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

function WatchToggle({ itemId }: { itemId: string }) {
  const [on, setOn] = useState(() => watchedItems().includes(itemId));
  return (
    <label className="flex items-center gap-2 rounded-xl bg-menu p-3 text-sm">
      <input type="checkbox" checked={on} onChange={(e) => { setWatched(itemId, e.target.checked); setOn(e.target.checked); }} />
      <span className="flex-1">
        Warn me if I walk away from it
        <span className="block text-xs text-sub">While Nexus is open on this phone</span>
      </span>
    </label>
  );
}
