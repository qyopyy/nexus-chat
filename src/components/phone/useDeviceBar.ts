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

  useEffect(() => {
    if (!userId) return;
    loadDevices();
    const off = subscribeDevices(userId, loadDevices);
    const t = window.setInterval(() => {
      loadDevices();
      setNow(Date.now());
    }, 30_000);
    return () => {
      off();
      window.clearInterval(t);
    };
  }, [userId, loadDevices]);
  useItemsFeed(userId, loadItems);

  const phone = useMemo(() => {
    const phones = rows.filter((r) => r.kind === "phone");
    return phones.find((r) => r.device_id === mine) ?? phones[0] ?? null;
  }, [rows, mine]);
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
    const next = pushReading(loadHistory(phoneId), pBat, pChg, Date.now());
    saveHistory(phoneId, next);
    setHistory(next);
  }, [phoneId, pBat, pChg, Math.floor(now / 600_000)]);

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
  return { userId, history, prefs, rows, items, itemsError, needSetup, now, phone, airpods, place, weather, isThisPhone, mine, reload: () => { loadDevices(); loadItems(); } };
}

export type DeviceBarData = ReturnType<typeof useDeviceBar>;
