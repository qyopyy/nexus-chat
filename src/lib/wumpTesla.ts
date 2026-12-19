/** Readings the Wump map and the Tesla screen share. No network. */

export type TeslaReading = {
  name: string;
  state: "online" | "asleep" | "offline";
  battery: number | null;
  usableBattery: number | null;
  rangeKm: number | null;
  chargeLimit: number | null;
  charging: string | null;
  chargerKw: number | null;
  speedKmh: number | null;
  gear: string | null;
  insideC: number | null;
  outsideC: number | null;
  climateOn: boolean | null;
};

function percentLeft(battery: number | null, limit: number | null) {
  if (battery == null || limit == null) return null;
  return Math.max(0, limit - battery);
}

function metersBetween(a: [number, number], b: [number, number]) {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b[0] - a[0]);
  const dLng = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Hosts the Wump IPA webview must allow so Tesla sign-in can finish inside the app. */
export const TESLA_IPA_HOSTS = [
  "auth.tesla.com",
  "*.tesla.com",
  "*.vn.cloud.tesla.com",
] as const;

export type CarMotion = "asleep" | "offline" | "charging" | "driving" | "parked" | "online";

export function rangeRingMeters(rangeKm: number | null) {
  if (rangeKm == null || !Number.isFinite(rangeKm) || rangeKm <= 0) return null;
  return Math.round(Math.min(rangeKm, 800) * 1000);
}

export function headingDegrees(heading: number | null) {
  if (heading == null || !Number.isFinite(heading)) return null;
  return Math.round(((heading % 360) + 360) % 360);
}

export function carMotion(car: Pick<TeslaReading, "state" | "speedKmh" | "gear" | "charging" | "chargerKw">): CarMotion {
  if (car.state === "asleep") return "asleep";
  if (car.state === "offline") return "offline";
  if (/charg/i.test(car.charging || "") || (car.chargerKw != null && car.chargerKw > 0)) return "charging";
  if ((car.speedKmh != null && car.speedKmh > 0) || car.gear === "D" || car.gear === "R") return "driving";
  if (car.gear === "P" || car.speedKmh === 0) return "parked";
  return "online";
}

export function motionLabel(motion: CarMotion) {
  if (motion === "asleep") return "Asleep";
  if (motion === "offline") return "Offline";
  if (motion === "charging") return "Charging";
  if (motion === "driving") return "Driving";
  if (motion === "parked") return "Parked";
  return "Online";
}

export function batteryBand(car: Pick<TeslaReading, "usableBattery" | "battery">) {
  const level = car.usableBattery ?? car.battery;
  if (level == null || !Number.isFinite(level)) return "unknown" as const;
  if (level < 20) return "low" as const;
  if (level >= 80) return "high" as const;
  return "ok" as const;
}

export function carStatusLine(car: TeslaReading) {
  const bits = [car.name];
  if (car.battery != null) bits.push(`${car.battery}%`);
  if (car.rangeKm != null) bits.push(`${car.rangeKm} km`);
  bits.push(motionLabel(carMotion(car)));
  if (car.speedKmh != null && car.speedKmh > 0) bits.push(`${car.speedKmh} km/h`);
  return bits.join(" · ");
}

export function comfortLine(car: Pick<TeslaReading, "insideC" | "outsideC" | "climateOn">) {
  const bits: string[] = [];
  if (car.insideC != null) bits.push(`Cabin ${car.insideC}°`);
  if (car.outsideC != null) bits.push(`outside ${car.outsideC}°`);
  if (car.climateOn != null) bits.push(car.climateOn ? "climate on" : "climate off");
  return bits.length ? bits.join(" · ") : null;
}

export function pinCaption(car: TeslaReading) {
  const bits = [car.name];
  if (car.battery != null) bits.push(`${car.battery}%`);
  if (car.rangeKm != null) bits.push(`${car.rangeKm} km`);
  if (car.speedKmh != null && car.speedKmh > 0) bits.push(`${car.speedKmh} km/h`);
  const until = percentLeft(car.battery, car.chargeLimit);
  if (until != null && carMotion(car) === "charging") bits.push(`${until}% to limit`);
  return bits.join(" · ");
}

export function pathMeters(points: [number, number][]) {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    if (!a || !b) continue;
    total += metersBetween(a, b);
  }
  return total;
}

export function tripFitsRange(distanceMetersValue: number, rangeKm: number | null) {
  if (rangeKm == null || !Number.isFinite(rangeKm) || rangeKm <= 0 || !Number.isFinite(distanceMetersValue) || distanceMetersValue < 0) {
    return { fits: null as boolean | null, spareKm: null as number | null, shortfallKm: null as number | null };
  }
  const spare = Math.round((rangeKm * 1000 - distanceMetersValue) / 1000);
  if (spare >= 0) return { fits: true, spareKm: spare, shortfallKm: null };
  return { fits: false, spareKm: null, shortfallKm: -spare };
}

export function tripFitMessage(fit: ReturnType<typeof tripFitsRange>, name: string) {
  if (fit.fits == null) return null;
  if (fit.fits) return `${name} can cover this path, with about ${fit.spareKm} km spare.`;
  return `${name} is about ${fit.shortfallKm} km short of this path.`;
}

export function lowBatteryMessage(car: TeslaReading) {
  if (batteryBand(car) !== "low") return null;
  const level = car.usableBattery ?? car.battery;
  const range = car.rangeKm != null ? ` About ${car.rangeKm} km left.` : "";
  return `Usable battery is ${level}%.${range}`;
}

/** How far to look for a charger. Sparse on the map, so the search is wider than coffee, and never past 8 km. */
export function chargerRadiusMeters(rangeKm: number | null) {
  if (rangeKm == null || !Number.isFinite(rangeKm) || rangeKm <= 0) return 4000;
  return Math.max(2500, Math.min(8000, Math.round(rangeKm * 1000 * 0.05)));
}

/** Rated range minus the road distance. Percent is a straight share of the current charge, not the car's own energy model. */
export function arrivalCharge(rangeKm: number | null, battery: number | null, distanceMeters: number) {
  if (rangeKm == null || !Number.isFinite(rangeKm) || rangeKm <= 0 || !Number.isFinite(distanceMeters) || distanceMeters < 0) return null;
  const leftKm = rangeKm - distanceMeters / 1000;
  const arrivalKm = Math.max(0, Math.round(leftKm));
  const arrivalPercent = battery == null ? null : Math.max(0, Math.round(battery * Math.max(0, leftKm) / rangeKm));
  return { arrivalKm, arrivalPercent, fits: leftKm >= 0 };
}

export function arrivalMessage(charge: ReturnType<typeof arrivalCharge>) {
  if (!charge) return null;
  if (!charge.fits) return "This drive is past the rated range.";
  const percent = charge.arrivalPercent != null ? `, about ${charge.arrivalPercent}%` : "";
  return `About ${charge.arrivalKm} km left on arrival${percent}.`;
}

export type DriveLog = {
  carId: string;
  startedAt: number;
  lastAt: number;
  lastLat: number | null;
  lastLng: number | null;
  meters: number;
  energyWh: number;
  startBattery: number | null;
  lastBattery: number | null;
};

export type DriveSample = {
  at: number;
  lat: number | null;
  lng: number | null;
  powerKw: number | null;
  battery: number | null;
  online: boolean;
};

export function startDriveLog(carId: string, at: number, battery: number | null): DriveLog {
  return {
    carId,
    startedAt: at,
    lastAt: 0,
    lastLat: null,
    lastLng: null,
    meters: 0,
    energyWh: 0,
    startBattery: battery,
    lastBattery: battery,
  };
}

/** Add one reading. A repeat timestamp is ignored. A gap over 45 seconds does not invent distance or energy. */
export function stepDriveLog(log: DriveLog, sample: DriveSample): DriveLog {
  if (sample.at <= log.lastAt) return log;
  const first = log.lastAt === 0;
  const dt = sample.at - log.lastAt;
  const gapOk = !first && dt <= 45_000;
  let meters = log.meters;
  let energyWh = log.energyWh;
  if (gapOk && sample.online && sample.lat != null && sample.lng != null && log.lastLat != null && log.lastLng != null) {
    const moved = metersBetween([log.lastLat, log.lastLng], [sample.lat, sample.lng]);
    if (moved >= 12 && moved <= 2000) meters += moved;
  }
  if (gapOk && sample.online && sample.powerKw != null) energyWh += sample.powerKw * (dt / 3_600_000) * 1000;
  return {
    ...log,
    lastAt: sample.at,
    lastLat: sample.lat ?? log.lastLat,
    lastLng: sample.lng ?? log.lastLng,
    meters,
    energyWh,
    startBattery: log.startBattery ?? sample.battery,
    lastBattery: sample.battery ?? log.lastBattery,
  };
}

export function driveSummary(log: DriveLog) {
  const minutes = log.lastAt > log.startedAt ? Math.max(0, Math.round((log.lastAt - log.startedAt) / 60_000)) : 0;
  const km = Math.round(log.meters / 100) / 10;
  const kwh = Math.round(log.energyWh / 100) / 10;
  const whPerKm = log.meters >= 500 ? Math.round(log.energyWh / (log.meters / 1000)) : null;
  const batteryDrop = log.startBattery != null && log.lastBattery != null ? Math.round((log.startBattery - log.lastBattery) * 10) / 10 : null;
  return { minutes, km, kwh, whPerKm, batteryDrop };
}
