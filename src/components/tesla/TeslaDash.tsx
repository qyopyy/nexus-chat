"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { MODEL_MARK, carSpecLine, formatChargeMinutes, modelChoices, percentUntilLimit, pickCars, readTeslaChoice, writeTeslaChoice, type TeslaModelId, type TeslaVehicle } from "@/lib/teslaFleet";
import { carMotion, carStatusLine, comfortLine, driveSummary, lowBatteryMessage, motionLabel, startDriveLog, stepDriveLog, type DriveLog } from "@/lib/wumpTesla";
import TeslaAssist from "@/components/tesla/TeslaAssist";
import { publishWumpPin } from "@/lib/wumpOpen";

type Payload = { connected?: boolean; location?: boolean; vehicles?: TeslaVehicle[]; error?: string; code?: string };

async function sessionJwt() {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token || "";
}

function statusLine(car: TeslaVehicle) {
  const bits = [motionLabel(carMotion(car)), car.gear, car.charging && carMotion(car) !== "charging" ? car.charging : null, formatChargeMinutes(car.minutesToFull)].filter(Boolean);
  return bits.join(" · ");
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-h-32 flex-col justify-center rounded-3xl bg-white/5 px-5 py-4 ring-1 ring-white/10">
      <div className="text-sm font-semibold uppercase tracking-wide text-white/55">{label}</div>
      <div className="mt-1 text-3xl font-black leading-tight tabular-nums">{value}</div>
    </div>
  );
}

const DRIVE_KEY = "nx-tesla-drive";

function readDrive(id: string): DriveLog | null {
  try {
    const raw = sessionStorage.getItem(DRIVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DriveLog;
    return parsed.carId === id ? parsed : null;
  } catch {
    return null;
  }
}

function writeDrive(log: DriveLog) {
  try {
    sessionStorage.setItem(DRIVE_KEY, JSON.stringify(log));
  } catch {
    /* private mode */
  }
}

function km(value: number | null) {
  return value == null ? null : `${value.toLocaleString("en-US")} km`;
}

function showSpeedCard(car: TeslaVehicle) {
  return car.state === "online" && (car.speedKmh != null || (car.powerKw != null && car.powerKw !== 0) || car.performance != null);
}

function tilesFor(car: TeslaVehicle) {
  const temp = (value: number | null) => (value == null ? "—" : `${value}°`);
  const tiles: { label: string; value: string }[] = [];
  const rated = km(car.rangeKm);
  if (rated) tiles.push({ label: "Rated range", value: rated });
  if (car.estimatedKm != null && Math.abs(car.estimatedKm - (car.rangeKm ?? -1)) >= 2) {
    const estimated = km(car.estimatedKm);
    if (estimated) tiles.push({ label: "Estimated", value: estimated });
  }
  if (car.idealKm != null && Math.abs(car.idealKm - (car.rangeKm ?? -1)) >= 2 && Math.abs(car.idealKm - (car.estimatedKm ?? -1)) >= 2) {
    const ideal = km(car.idealKm);
    if (ideal) tiles.push({ label: "Ideal", value: ideal });
  }
  if ((car.energyAddedKwh != null && car.energyAddedKwh > 0) || (car.addedKm != null && car.addedKm > 0)) {
    const bits = [
      car.energyAddedKwh != null && car.energyAddedKwh > 0 ? `${car.energyAddedKwh} kWh` : null,
      car.addedKm != null && car.addedKm > 0 ? km(car.addedKm) : null,
    ].filter(Boolean);
    tiles.push({ label: "Added", value: bits.join(" · ") });
  }
  if (car.chargeRateKmh != null && car.chargeRateKmh > 0) tiles.push({ label: "Adding", value: `${car.chargeRateKmh} km/h` });
  if (car.batteryHeater) tiles.push({ label: "Battery heater", value: "On" });
  if (car.chargerVolts != null && car.chargerVolts > 0 && car.chargerAmps != null && car.chargerAmps > 0) {
    tiles.push({ label: "Supply", value: `${car.chargerVolts} V · ${car.chargerAmps} A` });
  }
  if (!showSpeedCard(car) && car.performance) {
    tiles.push({ label: car.performance === "Acceleration Boost" ? "Speed boost" : "Performance", value: car.performance === "Acceleration Boost" ? "On" : car.performance });
  }
  if (car.insideC != null) tiles.push({ label: "Inside", value: temp(car.insideC) });
  if (car.outsideC != null) tiles.push({ label: "Outside", value: temp(car.outsideC) });
  if (car.climateOn != null) tiles.push({ label: "Climate", value: car.climateOn ? "On" : "Off" });
  if (car.locked != null) tiles.push({ label: "Doors", value: car.locked ? "Locked" : "Unlocked" });
  if (car.chargerKw != null && car.chargerKw > 0) tiles.push({ label: "Charger", value: `${car.chargerKw} kW` });
  if (car.odometerKm != null) tiles.push({ label: "Odometer", value: km(car.odometerKm) || "" });
  if (car.sentry != null) tiles.push({ label: "Sentry", value: car.sentry ? "On" : "Off" });
  return tiles;
}

export default function TeslaDash() {
  const [ready, setReady] = useState(false);
  const [copied, setCopied] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [connected, setConnected] = useState(false);
  const [location, setLocation] = useState(true);
  const [vehicles, setVehicles] = useState<TeslaVehicle[]>([]);
  const [selected, setSelected] = useState("");
  const [type, setType] = useState<TeslaModelId | "all">("all");
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState("");
  const [note, setNote] = useState("");
  const [updated, setUpdated] = useState<Date | null>(null);
  const driveRef = useRef<DriveLog | null>(null);
  const [drive, setDrive] = useState<DriveLog | null>(null);

  const load = useCallback(async () => {
    try {
      const jwt = await sessionJwt();
      if (!jwt) {
        setSignedIn(false);
        setConnected(false);
        setVehicles([]);
        return;
      }
      setSignedIn(true);
      const res = await fetch("/api/tesla/vehicles", { headers: { Authorization: `Bearer ${jwt}` }, cache: "no-store" });
      const body = (await res.json()) as Payload;
      if (res.status === 503 || body.code === "config") {
        setNote("Tesla isn't configured on this server yet.");
        setConnected(false);
        setVehicles([]);
        return;
      }
      if (res.status === 401 && body.code === "revoked") {
        setNote(body.error || "Tesla access expired. Connect again.");
        setConnected(false);
        setVehicles([]);
        return;
      }
      if (!res.ok) {
        setNote(body.error || "Couldn't load your cars.");
        return;
      }
      setNote("");
      setConnected(!!body.connected);
      setLocation(body.location !== false);
      setVehicles(body.vehicles || []);
      setUpdated(new Date());
      setSelected((current) => {
        const cars = body.vehicles || [];
        if (current && cars.some((item) => item.id === current)) return current;
        const saved = readTeslaChoice().id;
        if (saved && cars.some((item) => item.id === saved)) return saved;
        return cars[0]?.id || "";
      });
    } catch (error) {
      setNote(error instanceof Error ? error.message : "Couldn't load your cars.");
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const flag = q.get("tesla");
    if (flag) {
      const reason = q.get("reason");
      window.history.replaceState(null, "", "/tesla");
      if (flag === "connected") setBanner("Tesla connected.");
      else if (reason === "denied") setBanner("Tesla connection was cancelled.");
      else if (reason === "config") setBanner("Tesla isn't configured on this server.");
      else if (reason === "revoked") setBanner("Tesla access expired. Connect again.");
      else setBanner("Couldn't connect Tesla.");
    }
    const saved = readTeslaChoice();
    setType(saved.type);
    if (saved.id) setSelected(saved.id);
    void load();
  }, [load]);

  useEffect(() => {
    const current = vehicles.find((item) => item.id === selected) || vehicles[0];
    if (!current || !updated) return;
    const sample = {
      at: updated.getTime(),
      lat: current.lat,
      lng: current.lng,
      powerKw: current.powerKw,
      battery: current.usableBattery ?? current.battery,
      online: current.state === "online",
    };
    const stored = driveRef.current?.carId === current.id ? driveRef.current : readDrive(current.id);
    const base = stored ?? startDriveLog(current.id, sample.at, sample.battery);
    const next = stepDriveLog(base, sample);
    driveRef.current = next;
    writeDrive(next);
    setDrive(next);
  }, [vehicles, selected, updated]);

  const refreshing = vehicles.some((car) => car.state === "online");
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "hidden") return;
      void load();
    }, refreshing ? 15_000 : 60_000);
    const onVis = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [load, refreshing]);

  async function connect() {
    setBusy(true);
    setBanner("");
    try {
      const jwt = await sessionJwt();
      if (!jwt) {
        setSignedIn(false);
        setBusy(false);
        return;
      }
      const res = await fetch("/api/tesla/connect", {
        method: "POST",
        headers: { Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
        body: JSON.stringify({ next: "/tesla" }),
      });
      const body = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !body.url) {
        setBanner(body.error || "Couldn't open Tesla.");
        setBusy(false);
        return;
      }
      window.location.href = body.url;
    } catch (error) {
      setBanner(error instanceof Error ? error.message : "Couldn't open Tesla.");
      setBusy(false);
    }
  }

  const garage = pickCars(vehicles, type, selected);
  const car = garage.selected;
  const choices = modelChoices(vehicles);
  const typeActive = type !== "all" && vehicles.some((item) => item.model === type) ? type : "all";
  function chooseType(next: TeslaModelId | "all") {
    const nextCar = pickCars(vehicles, next, selected).selected;
    const id = nextCar?.id || "";
    setType(next);
    setSelected(id);
    writeTeslaChoice(next, id);
  }
  function chooseCar(id: string) {
    setSelected(id);
    writeTeslaChoice(typeActive, id);
  }
  const tiles = car ? tilesFor(car) : [];
  const battery = car?.battery;
  const untilLimit = car ? percentUntilLimit(car.battery, car.chargeLimit) : null;
  const speedCard = car ? showSpeedCard(car) : false;
  const comfort = car ? comfortLine(car) : null;
  const low = car ? lowBatteryMessage(car) : null;
  const summary = drive && drive.carId === car?.id ? driveSummary(drive) : null;
  const showDrive = summary != null && drive != null && (drive.meters >= 100 || Math.abs(drive.energyWh) >= 20);
  const resetDrive = () => {
    if (!car) return;
    const fresh = startDriveLog(car.id, Date.now(), car.usableBattery ?? car.battery);
    driveRef.current = fresh;
    writeDrive(fresh);
    setDrive(fresh);
  };
  const copyStatus = async () => {
    if (!car) return;
    try {
      await navigator.clipboard.writeText(carStatusLine(car));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[1600px] flex-col gap-4 p-4 text-white md:p-6">
      <header className="flex items-center gap-3">
        <div className="grid size-14 shrink-0 place-items-center rounded-2xl bg-[#e11d2e] text-2xl font-black">{car ? MODEL_MARK[car.model] : "T"}</div>
        <div className="min-w-0 flex-1">
          <div className="text-2xl font-black tracking-tight">Tesla</div>
          <div className="text-base leading-snug text-white/70">
            {updated ? `Updated ${updated.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "Battery, climate, and range"}
          </div>
        </div>
        <a href="/" className="grid min-h-14 place-items-center rounded-full bg-white/10 px-5 text-lg font-bold">Chat</a>
      </header>

      {banner ? <p className="rounded-2xl bg-white/10 px-4 py-3 text-lg">{banner}</p> : null}

      {!ready ? (
        <div className="h-64 animate-pulse rounded-3xl bg-white/5" />
      ) : !signedIn ? (
        <section className="mx-auto flex w-full max-w-2xl flex-col items-start gap-4 rounded-3xl bg-white/5 p-8 ring-1 ring-white/10">
          <h1 className="text-4xl font-black">Sign in to see your car</h1>
          <p className="max-w-xl text-xl text-white/70">This screen reads the Tesla account linked to your Nexus login. It does not send commands.</p>
          <a href="/login" className="grid min-h-14 place-items-center rounded-full bg-white px-8 text-lg font-bold text-black">Sign in</a>
        </section>
      ) : !connected ? (
        <section className="mx-auto flex w-full max-w-2xl flex-col items-start gap-4 rounded-3xl bg-white/5 p-8 ring-1 ring-white/10">
          <h1 className="text-4xl font-black">Connect Tesla</h1>
          <p className="max-w-xl text-xl text-white/70">Nexus asks to read vehicle data and location. A sleeping car is left asleep.</p>
          <button type="button" disabled={busy} onClick={() => void connect()} className="min-h-14 rounded-full bg-white px-8 text-lg font-bold text-black disabled:opacity-60">
            {busy ? "Opening Tesla…" : "Connect Tesla"}
          </button>
        </section>
      ) : (
        <>
          {choices.length > 1 ? (
            <div className="flex gap-2 overflow-x-auto pb-1">
              <button type="button" aria-pressed={typeActive === "all"} onClick={() => chooseType("all")} className={`min-h-14 shrink-0 rounded-full px-5 text-lg font-bold ${typeActive === "all" ? "bg-white text-black" : "bg-white/10"}`}>All</button>
              {choices.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={typeActive === item.id}
                  onClick={() => chooseType(item.id)}
                  className={`min-h-14 shrink-0 rounded-full px-5 text-lg font-bold ${typeActive === item.id ? "bg-white text-black" : "bg-white/10"}`}
                >
                  {item.mark} {item.label}
                </button>
              ))}
            </div>
          ) : null}
          {garage.cars.length > 1 ? (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {garage.cars.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={item.id === car?.id}
                  onClick={() => chooseCar(item.id)}
                  className={`min-h-14 shrink-0 rounded-full px-5 text-left text-lg font-bold ${item.id === car?.id ? "bg-white text-black" : "bg-white/10"}`}
                >
                  <span className="mr-2 inline-grid size-7 place-items-center rounded-full bg-[#e11d2e] text-sm text-white">{MODEL_MARK[item.model]}</span>
                  {item.name}
                </button>
              ))}
            </div>
          ) : null}

          {car ? (
            <div className={`grid items-stretch gap-4 ${speedCard ? "xl:grid-cols-[minmax(240px,340px)_minmax(220px,300px)_1fr]" : "lg:grid-cols-[minmax(280px,420px)_1fr]"}`}>
              <section className="flex flex-col justify-between rounded-3xl bg-white/5 p-6 ring-1 ring-white/10">
                <div>
                  <div className="text-xl font-bold text-white/70">{car.name}</div>
                  <div className="mt-1 text-lg font-semibold text-white/80">{carSpecLine(car)}</div>
                  {battery != null ? (
                    <>
                      <div className="mt-3 text-8xl font-black leading-none tabular-nums">
                        {battery}
                        <span className="text-4xl">%</span>
                      </div>
                      <div className="relative mt-5 h-4">
                        <div className="h-4 overflow-hidden rounded-full bg-white/10">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${battery}%`, background: battery < 20 ? "#f0b232" : "#3ddc84" }}
                          />
                        </div>
                        {car.chargeLimit != null ? <div className="absolute -top-1 h-6 w-1 rounded-full bg-white" style={{ left: `calc(${car.chargeLimit}% - 2px)` }} /> : null}
                      </div>
                      <div className="mt-3 space-y-1 text-lg text-white/75">
                        {car.usableBattery != null && car.usableBattery !== battery ? <div>Usable {car.usableBattery}%</div> : null}
                        {untilLimit != null && car.chargeLimit != null ? <div>{untilLimit}% until the {car.chargeLimit}% limit</div> : null}
                      </div>
                      <div className="mt-4 text-xl font-semibold leading-snug">{statusLine(car)}</div>
                      {comfort ? <div className="mt-1 text-lg text-white/80">{comfort}</div> : null}
                      {low ? <div className="mt-3 rounded-2xl bg-[#f0b232] px-4 py-3 text-lg font-bold text-black">{low}</div> : null}
                    </>
                  ) : (
                    <>
                      <div className="mt-3 text-6xl font-black">{car.state === "asleep" ? "Asleep" : car.state === "offline" ? "Offline" : "Online"}</div>
                      <p className="mt-3 text-lg text-white/70">{car.state === "asleep" ? "Left asleep so the battery stays put." : "No live readings yet."}</p>
                    </>
                  )}
                </div>
                <div className="mt-6 flex flex-wrap gap-3">
                  {car.lat != null && car.lng != null ? (
                    <button
                      type="button"
                      onClick={() => {
                        publishWumpPin({ lat: car.lat as number, lng: car.lng as number, name: car.name });
                        window.location.assign("/?bump=1");
                      }}
                      className="min-h-14 rounded-full bg-white px-6 text-lg font-bold text-black"
                    >
                      Show on map
                    </button>
                  ) : null}
                  <button type="button" onClick={() => void load()} className="min-h-14 rounded-full bg-white/10 px-6 text-lg font-bold">Refresh</button>
                  <button type="button" onClick={() => void copyStatus()} className="min-h-14 rounded-full bg-white/10 px-6 text-lg font-bold">{copied ? "Copied" : "Copy status"}</button>
                </div>
              </section>
              {speedCard && car ? (
                <section className="rounded-3xl bg-white/5 p-6 ring-1 ring-white/10">
                  <div className="text-xl font-bold text-white/70">Speed</div>
                  <div className="mt-3 text-7xl font-black leading-none tabular-nums">
                    {car.speedKmh != null ? car.speedKmh : "—"}
                  </div>
                  <div className="mt-2 text-2xl font-semibold text-white/70">{car.speedKmh != null ? "km/h" : "Speed needs location"}</div>
                  {car.powerKw != null && car.powerKw !== 0 ? (
                    <div className={`mt-4 text-2xl font-black ${car.powerKw < 0 ? "text-[#3ddc84]" : "text-white"}`}>
                      {car.powerKw < 0 ? `Regen ${Math.abs(car.powerKw)} kW` : `Power ${car.powerKw} kW`}
                    </div>
                  ) : null}
                  {car.performance ? (
                    <div className="mt-4 text-2xl font-black">{car.performance === "Acceleration Boost" ? "Speed boost on" : car.performance}</div>
                  ) : null}
                </section>
              ) : null}
              <section className="grid content-start grid-cols-2 gap-3 xl:grid-cols-3">
                {tiles.length === 0 ? (
                  <p className="col-span-full text-lg text-white/70">Live range and climate appear when the car is online.</p>
                ) : tiles.map((tile) => <Tile key={tile.label} label={tile.label} value={tile.value} />)}
              </section>
            </div>
          ) : (
            <p className="text-xl text-white/70">No cars on this Tesla account.</p>
          )}

          {car ? <TeslaAssist key={car.id} car={car} /> : null}

          {showDrive && summary ? (
            <section className="rounded-3xl bg-white/5 p-6 ring-1 ring-white/10">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-2xl font-black">This drive</h2>
                <button type="button" onClick={resetDrive} className="min-h-14 rounded-full bg-white/10 px-5 text-lg font-bold">Reset</button>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
                <Tile label="Distance" value={`${summary.km} km`} />
                <Tile label="Time" value={`${summary.minutes} min`} />
                <Tile label={summary.kwh < 0 ? "Regen" : "Energy"} value={`${Math.abs(summary.kwh)} kWh`} />
                <Tile label="Use" value={summary.whPerKm == null ? "—" : `${summary.whPerKm} Wh/km`} />
              </div>
              {summary.batteryDrop != null ? <p className="mt-3 text-lg text-white/75">Battery {summary.batteryDrop >= 0 ? "down" : "up"} {Math.abs(summary.batteryDrop)}% since this screen opened.</p> : null}
              <p className="mt-2 text-base text-white/50">Counted here while the car is online. A gap longer than 45 seconds is skipped. This is not the car's own trip meter.</p>
            </section>
          ) : null}

          {!location ? (
            <button type="button" disabled={busy} onClick={() => void connect()} className="min-h-14 rounded-full bg-white/10 px-6 text-lg font-semibold">
              Location wasn't granted. Connect again to show the car on the map.
            </button>
          ) : null}
        </>
      )}

      {note ? <p className="text-lg text-white/70">{note}</p> : null}
      <p className="text-base text-white/50">For passengers, or while parked. Nexus reads the car. It does not lock it, start the climate, or drive it.</p>
    </div>
  );
}
