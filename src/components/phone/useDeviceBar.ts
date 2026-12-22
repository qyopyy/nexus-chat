"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp, toast } from "@/store/app";
import { isPhoneDevice, thisDeviceId, type Handset } from "@/lib/handset";
import { myDevices, subscribeDevices } from "@/lib/locator";
import { listItems, needsSetup, useItemsFeed, watchedItems, type NexusItem } from "@/lib/nexusItems";
import { wumpGeocode } from "@/lib/wumpGeocode";
import { distanceM, leftBehind, placeLine } from "@/lib/deviceBar";
import { addListen, chargeAlert, diffLow, lowParts, pushReading, type Reading } from "@/lib/deviceTools";
import { getDevicePrefs, loadHistory, saveHistory, useDevicePrefs } from "@/lib/devicePrefs";
import { useAcetatePlayer } from "@/lib/acetatePlayer";
import { heartbeatMs } from "@/lib/handset";
import {
  airpodsSourceFor,
  freshestReading,
  loadReadings,
  makePart,
  makeReading,
  readingState,
  recordReading,
  type AirpodsBatteries,
  type BatteryReading,
  type BatterySource,
} from "@/lib/deviceReadings";
import type { WeatherNow } from "@/app/api/weather/route";

/** Everything the home Device bar and its sheet show: your phone, AirPods, items, place and weather. */
export function useDeviceBar() {
  const userId = useApp((s) => s.userId);
  const [rows, setRows] = useState<Handset[]>([]);
  const [items, setItems] = useState<NexusItem[]>([]);
  const [itemsError, setItemsError] = useState<string | null>(null);
  const [needSetup, setNeedSetup] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [place, setPlace] = useState("");
  const [weather, setWeather] = useState<WeatherNow | null>(null);
  const [history, setHistory] = useState<Reading[]>([]);
  const prefs = useDevicePrefs();
  const mine = thisDeviceId();

  const loadDevices = useCallback(() => {
    void myDevices().then(setRows, () => undefined);
  }, []);
  const loadItems = useCallback(() => {
    void listItems().then(
      (r) => {
        setItems(r);
        setItemsError(null);
        setNeedSetup(false);
      },
      (e: Error) => {
        if (needsSetup(e.message)) setNeedSetup(true);
        else setItemsError(e.message);
      },
    );
  }, []);

  const lastReload = useRef(0);
  useEffect(() => {
    if (!userId) return;
    loadDevices();
    lastReload.current = Date.now();
    const off = subscribeDevices(userId, loadDevices);
    // One shared timer for the whole bar: a 15 s tick keeps the "updated Xs ago" labels
    // honest, and device data reloads every 60 s (5 min under Data Saver) or the moment
    // the tab/app becomes visible again.
    const t = window.setInterval(() => {
      // Hidden tabs don't tick: the age labels are invisible anyway, and the
      // tick used to re-render the whole device sheet (maps, charts, the 35
      // checks) every 15 s for nobody. visibilitychange below refreshes the
      // moment the tab comes back. (Part of the 1.49.0 freeze fix.)
      if (document.hidden) return;
      setNow(Date.now());
      if (Date.now() - lastReload.current >= heartbeatMs()) {
        lastReload.current = Date.now();
        loadDevices();
      }
    }, 15_000);
    const onVis = () => {
      if (!document.hidden) {
        setNow(Date.now());
        lastReload.current = Date.now();
        loadDevices();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      off();
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [userId, loadDevices]);
  useItemsFeed(userId, loadItems);

  const phones = useMemo(() => rows.filter((r) => r.kind === "phone"), [rows]);
  const phone = useMemo(() => {
    // This device's own phone row wins; otherwise the MOST RECENTLY SEEN phone — never an
    // arbitrary/first row, so an old phone's record can't impersonate the current one.
    return phones.find((r) => r.device_id === mine) ?? phones.slice().sort((a, b) => Date.parse(b.last_seen) - Date.parse(a.last_seen))[0] ?? null;
  }, [phones, mine]);
  const airpods = useMemo(() => items.find((i) => i.kind === "airpods") ?? null, [items]);

  const lat = phone?.lat ?? null;
  const lng = phone?.lng ?? null;
  const gridKey = lat != null && lng != null ? `${lat.toFixed(2)},${lng.toFixed(2)}` : "";
  useEffect(() => {
    if (lat == null || lng == null) {
      setPlace("");
      setWeather(null);
      return;
    }
    let dead = false;
    void wumpGeocode(lat, lng).then((g) => {
      if (!dead) setPlace(placeLine(g?.city || g?.locality, g?.country) || g?.display || "");
    });
    void fetch(`/api/weather?lat=${lat.toFixed(3)}&lng=${lng.toFixed(3)}`)
      .then((r) => (r.ok ? (r.json() as Promise<WeatherNow>) : null))
      .then((w) => {
        if (!dead) setWeather(w && w.ok ? w : null);
      })
      .catch(() => undefined);
    return () => {
      dead = true;
    };
    // refetch only when the phone moved to another ~1 km cell (or on a refresh tick of ~10 minutes)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gridKey, Math.floor(now / 600_000)]);

  const isThisPhone = !!phone && phone.device_id === mine && isPhoneDevice();

  // phone battery history (24 h, kept on this browser) for the graph and the time-left estimate
  const phoneId = phone?.device_id ?? "";
  const pBat = phone?.battery ?? null;
  const pChg = !!phone?.charging;
  useEffect(() => {
    if (!phoneId) {
      setHistory([]);
      return;
    }
    // Points are filed at the reading's OWN time (battery_at), never at "now": re-rendering
    // an old percent must not mint a fresh point on the graph (that was part of how a stale
    // 55% kept looking current).
    const at = Date.parse(phone?.battery_at ?? phone?.bg_seen ?? phone?.last_seen ?? "");
    const next = pushReading(loadHistory(phoneId), pBat, pChg, Number.isFinite(at) ? at : Date.now());
    saveHistory(phoneId, next);
    setHistory(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phoneId, pBat, pChg, phone?.battery_at, phone?.bg_seen]);

  // Timestamped readings (7 days, this device's store): the phone card and Tools read
  // ONLY from here / from battery_at, so a percent always carries its true age + source.
  const [readings, setReadings] = useState<BatteryReading[]>([]);
  const batteryAtIso = phone?.battery_at ?? null;
  const bgSeenIso = phone?.bg_seen ?? null;
  useEffect(() => {
    if (!phoneId) {
      setReadings([]);
      return;
    }
    setReadings(loadReadings(phoneId));
    if (pBat == null) return;
    const at = Date.parse(batteryAtIso ?? bgSeenIso ?? phone?.last_seen ?? "");
    if (!Number.isFinite(at)) return;
    const fromBg = !!batteryAtIso && !!bgSeenIso && Date.parse(bgSeenIso) >= Date.parse(batteryAtIso) - 5000;
    const source: BatterySource = fromBg ? "background" : phoneId === mine ? "native" : "phone-link";
    const r = makeReading(phoneId, pBat, pChg, at, source);
    if (r) setReadings(recordReading(r));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phoneId, pBat, pChg, batteryAtIso, bgSeenIso]);
  const batteryReading = useMemo(() => {
    const stored = freshestReading(readings, phoneId);
    if (stored) return stored;
    // First paint before the recorder effect runs: synthesize from the row itself, at the
    // reading's own timestamp (never "now"), so the age shown is the true one.
    if (!phone || phone.battery == null) return null;
    const at = Date.parse(phone.battery_at ?? phone.bg_seen ?? phone.last_seen ?? "");
    return Number.isFinite(at) ? makeReading(phone.device_id, phone.battery, !!phone.charging, at, "phone-link") : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readings, phoneId, phone?.battery, phone?.battery_at, phone?.bg_seen, phone?.last_seen]);
  const batteryState = readingState(batteryReading, now);

  // AirPods parts with per-part source: Nexus Link (a linked phone reports), Bluetooth or
  // manual — remembered per battery_at on this device, else derived from the link state.
  const airpodsBatteries = useMemo<AirpodsBatteries | null>(() => {
    if (!airpods) return null;
    const at = airpods.battery_at ? Date.parse(airpods.battery_at) : null;
    const remembered = airpodsSourceFor(airpods.id, airpods.battery_at);
    const source: BatterySource = remembered ?? (airpods.linked_device_id ? "nexus-link" : "manual");
    return {
      l: makePart(airpods.battery_l, at, source),
      r: makePart(airpods.battery_r, at, source),
      c: makePart(airpods.battery_c, at, source),
    };
  }, [airpods]);

  // alerts (while Nexus is open): AirPods low, charge limit
  const lowSeen = useRef<string[]>([]);
  const aL = airpods?.battery_l ?? null;
  const aR = airpods?.battery_r ?? null;
  const aC = airpods?.battery_c ?? null;
  useEffect(() => {
    const { added, next } = diffLow(lowSeen.current, lowParts({ l: aL, r: aR, c: aC }, prefs.airpodsLow));
    lowSeen.current = next;
    if (added.length) toast(`${added.join(" and ")} low — charge your AirPods`, "info");
  }, [aL, aR, aC, prefs.airpodsLow]);
  const chargeSent = useRef(false);
  useEffect(() => {
    const r = chargeAlert(pBat, pChg, prefs.chargeLimit, chargeSent.current);
    chargeSent.current = r.sent;
    if (r.alert) toast(`${phone?.label ?? "Phone"} reached ${pBat}% — you can unplug`, "success");
  }, [pBat, pChg, prefs.chargeLimit, phone?.label]);

  // AirPods case reminder (per item, once per low episode)
  const caseSent = useRef(false);
  useEffect(() => {
    const c = airpods?.battery_c ?? null;
    const limit = prefs.caseLow;
    if (c == null || !(limit > 0)) {
      caseSent.current = false;
      return;
    }
    if (c <= limit && !caseSent.current) {
      caseSent.current = true;
      toast(`${airpods?.name ?? "AirPods"} case is at ${c}% — charge the case`, "info");
    }
    if (c > limit + 5) caseSent.current = false;
  }, [airpods?.battery_c, airpods?.name, prefs.caseLow]);

  // ear-rest reminder: counts minutes while music plays in Nexus
  const listened = useRef(0);
  useEffect(() => {
    const t = window.setInterval(() => {
      const every = getDevicePrefs().breakEvery;
      const r = addListen(listened.current, useAcetatePlayer.getState().playing, every);
      listened.current = r.mins;
      if (r.due) toast(`You've been listening for ${every} minutes — give your ears a short break`, "info");
    }, 60_000);
    return () => window.clearInterval(t);
  }, []);

  // "Left behind" warning: you were next to a watched item and walked away from it (while Nexus is open on this phone)
  const near = useRef<Record<string, boolean>>({});
  useEffect(() => {
    if (!isThisPhone || lat == null || lng == null) return;
    for (const id of watchedItems()) {
      const it = items.find((i) => i.id === id);
      if (!it || it.lat == null || it.lng == null || it.linked_device_id) continue;
      const r = leftBehind(!!near.current[id], distanceM({ lat, lng }, { lat: it.lat, lng: it.lng }));
      near.current[id] = r.near;
      if (r.alert) toast(`You left ${it.name}${it.place ? ` at ${it.place}` : ""}`, "info");
    }
  }, [isThisPhone, lat, lng, items]);
  return { userId, history, prefs, rows, items, itemsError, needSetup, now, phone, phones, airpods, airpodsBatteries, readings, batteryReading, batteryState, place, weather, isThisPhone, mine, reload: () => { loadDevices(); loadItems(); } };
}

export type DeviceBarData = ReturnType<typeof useDeviceBar>;
