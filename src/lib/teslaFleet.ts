/** Tesla Fleet API helpers. No secrets and no network — safe to unit test. */

export const TESLA_AUTHORIZE = "https://auth.tesla.com/oauth2/v3/authorize";
export const TESLA_TOKEN = "https://fleet-auth.prd.vn.cloud.tesla.com/oauth2/v3/token";

export const TESLA_SCOPES = ["openid", "offline_access", "vehicle_device_data", "vehicle_location"] as const;

export type TeslaRegion = "na" | "eu" | "cn";

const FLEET: Record<TeslaRegion, string> = {
  na: "https://fleet-api.prd.na.vn.cloud.tesla.com",
  eu: "https://fleet-api.prd.eu.vn.cloud.tesla.com",
  cn: "https://fleet-api.prd.cn.vn.cloud.tesla.com",
};

export function teslaConfigured() {
  return Boolean(process.env.TESLA_CLIENT_ID?.trim() && process.env.TESLA_CLIENT_SECRET?.trim());
}

export function teslaClientId() {
  return process.env.TESLA_CLIENT_ID?.trim() || "";
}

export function fleetBase(region: TeslaRegion) {
  return FLEET[region];
}

/** Tesla prefixes the authorization code with the owner's region. Unknown codes try Europe first. */
export function regionFromAuthCode(code: string): TeslaRegion {
  const head = code.trim().slice(0, 2).toUpperCase();
  if (head === "EU") return "eu";
  if (head === "NA") return "na";
  if (head === "CN") return "cn";
  return "eu";
}

export function regionFromAccessToken(token: string): TeslaRegion | null {
  const part = token.split(".")[1];
  if (!part) return null;
  try {
    const json = JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as { ou_code?: string; locale?: string };
    const ou = String(json.ou_code || json.locale || "").toUpperCase();
    if (ou.includes("EU")) return "eu";
    if (ou.includes("CN")) return "cn";
    if (ou.includes("NA")) return "na";
  } catch {
    return null;
  }
  return null;
}

export function fallbackRegions(primary: TeslaRegion): TeslaRegion[] {
  const order: TeslaRegion[] = [primary, "eu", "na", "cn"];
  return [...new Set(order)];
}

export function teslaRedirectUri(origin: string) {
  const fixed = process.env.TESLA_REDIRECT_URI?.trim();
  if (fixed) return fixed;
  return `${origin.replace(/\/$/, "")}/api/tesla/callback`;
}

export function authorizeUrl(redirectUri: string, state: string) {
  const url = new URL(TESLA_AUTHORIZE);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", teslaClientId());
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("scope", TESLA_SCOPES.join(" "));
  url.searchParams.set("state", state);
  url.searchParams.set("locale", "en-US");
  url.searchParams.set("prompt", "login");
  url.searchParams.set("prompt_missing_scopes", "true");
  return url.toString();
}

/** Turn a Vercel env value into a PEM. Refuses to publish a private key. */
export function publicKeyPem(raw: string | undefined): { pem: string } | { error: string } {
  const pem = (raw || "").replace(/\\n/g, "\n").trim();
  if (!pem) return { error: "missing" };
  if (/PRIVATE KEY/.test(pem)) return { error: "private" };
  if (!/BEGIN PUBLIC KEY/.test(pem) && !/BEGIN EC PUBLIC KEY/.test(pem)) return { error: "format" };
  return { pem: pem.endsWith("\n") ? pem : `${pem}\n` };
}

export type TeslaTokenSet = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  scope?: string;
};

export function parseTokenSet(body: unknown): TeslaTokenSet | null {
  if (!body || typeof body !== "object") return null;
  const row = body as { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown; scope?: unknown };
  if (typeof row.access_token !== "string" || !row.access_token) return null;
  if (typeof row.refresh_token !== "string" || !row.refresh_token) return null;
  const expires = typeof row.expires_in === "number" && row.expires_in > 0 ? row.expires_in : 8 * 60 * 60;
  return {
    access_token: row.access_token,
    refresh_token: row.refresh_token,
    expires_in: expires,
    scope: typeof row.scope === "string" ? row.scope : undefined,
  };
}

export type TeslaFailure = { code: "asleep" | "revoked" | "token" | "upstream" | "tesla"; message: string };

/** Safe message for the UI. Never returns Tesla's raw body. */
export function explainTesla(status: number, body: string): TeslaFailure {
  if (status === 408) return { code: "asleep", message: "The car is asleep." };
  let err = "";
  try {
    const parsed = JSON.parse(body) as { error?: string; error_description?: string };
    err = `${parsed.error || ""} ${parsed.error_description || ""}`;
  } catch {
    err = "";
  }
  if (status === 401 || /invalid_grant|login_required|unauthorized|revoked/i.test(err)) {
    return { code: "revoked", message: "Tesla access expired. Connect again." };
  }
  if (/invalid_auth_code/i.test(err)) return { code: "token", message: "That Tesla login expired. Connect again." };
  if (status >= 500 || status === 429) return { code: "upstream", message: "Tesla didn't respond. Try again in a minute." };
  return { code: "tesla", message: "Tesla couldn't complete that request." };
}

/** Live readings. Fleet API distances are miles; these fields are already converted. */
export type TeslaTelemetry = {
  battery: number | null;
  charging: string | null;
  rangeKm: number | null;
  chargeLimit: number | null;
  minutesToFull: number | null;
  chargerKw: number | null;
  insideC: number | null;
  outsideC: number | null;
  climateOn: boolean | null;
  locked: boolean | null;
  odometerKm: number | null;
  sentry: boolean | null;
  gear: string | null;
  lat: number | null;
  lng: number | null;
  heading: number | null;
  speedKmh: number | null;
  /** Instantaneous motor power. Negative means regen. */
  powerKw: number | null;
  /** Usable state of charge. It can sit below the displayed percent when the pack is cold. */
  usableBattery: number | null;
  estimatedKm: number | null;
  idealKm: number | null;
  energyAddedKwh: number | null;
  addedKm: number | null;
  chargeRateKmh: number | null;
  batteryHeater: boolean | null;
  chargerVolts: number | null;
  chargerAmps: number | null;
  /** Acceleration Boost, Ludicrous, Plaid, or Performance, when the car reports one. */
  performance: string | null;
  model: TeslaModelId;
  year: number | null;
  paint: string | null;
  trim: string | null;
  /** Full Self-Driving, Enhanced Autopilot, or Autopilot, when the car reports a package. */
  autopilot: AutopilotPackage | null;
  hardware: AutopilotHardware | null;
  software: string | null;
  /** A software update that is available, downloading, or installing. */
  update: string | null;
  autopark: string | null;
  speedLimit: string | null;
};

export type TeslaModelId = "s" | "3" | "x" | "y" | "cybertruck" | "roadster" | "semi" | "tesla";

export type AutopilotPackage = "fsd" | "enhanced" | "autopilot";

export type AutopilotHardware = "ai4" | "hw3" | "hw2.5" | "hw2" | "hw1";

export const MODEL_LABEL: Record<TeslaModelId, string> = {
  s: "Model S",
  "3": "Model 3",
  x: "Model X",
  y: "Model Y",
  cybertruck: "Cybertruck",
  roadster: "Roadster",
  semi: "Semi",
  tesla: "Tesla",
};

export const MODEL_MARK: Record<TeslaModelId, string> = {
  s: "S",
  "3": "3",
  x: "X",
  y: "Y",
  cybertruck: "C",
  roadster: "R",
  semi: "T",
  tesla: "T",
};

export type TeslaVehicle = {
  id: string;
  name: string;
  state: "online" | "asleep" | "offline";
} & TeslaTelemetry;

export function blankTelemetry(): TeslaTelemetry {
  return {
    battery: null,
    charging: null,
    rangeKm: null,
    chargeLimit: null,
    minutesToFull: null,
    chargerKw: null,
    insideC: null,
    outsideC: null,
    climateOn: null,
    locked: null,
    odometerKm: null,
    sentry: null,
    gear: null,
    lat: null,
    lng: null,
    heading: null,
    speedKmh: null,
    powerKw: null,
    usableBattery: null,
    estimatedKm: null,
    idealKm: null,
    energyAddedKwh: null,
    addedKm: null,
    chargeRateKmh: null,
    batteryHeater: null,
    chargerVolts: null,
    chargerAmps: null,
    performance: null,
    model: "tesla",
    year: null,
    paint: null,
    trim: null,
    autopilot: null,
    hardware: null,
    software: null,
    update: null,
    autopark: null,
    speedLimit: null,
  };
}

/** Only the car screen may be used as the OAuth return path. */
export function teslaReturnPath(next: unknown) {
  return next === "/tesla" ? "/tesla" : "/";
}

export function vehicleDataPath(id: string) {
  const endpoints = "charge_state;climate_state;vehicle_state;drive_state;location_data;vehicle_config";
  return `/api/1/vehicles/${encodeURIComponent(id)}/vehicle_data?endpoints=${encodeURIComponent(endpoints)}`;
}

/** How many percent remain before charging stops. */
export function percentUntilLimit(battery: number | null, limit: number | null) {
  if (battery == null || limit == null) return null;
  return Math.max(0, limit - battery);
}

/** Acceleration Boost and the other performance packages Tesla reports. */
export function performanceLabel(input: { optionCodes?: unknown; hasLudicrous?: unknown; performancePackage?: unknown }) {
  const codes = typeof input.optionCodes === "string" ? input.optionCodes.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean) : [];
  const pack = typeof input.performancePackage === "string" ? input.performancePackage.trim() : "";
  if (/plaid/i.test(pack)) return "Plaid";
  if (input.hasLudicrous === true || codes.includes("BP01") || codes.includes("ACL1") || /ludicrous/i.test(pack)) return "Ludicrous";
  if (codes.includes("FM3U") || /acceleration\s*boost/i.test(pack)) return "Acceleration Boost";
  if (codes.includes("FM3P") || codes.includes("BP02") || /^performance$/i.test(pack)) return "Performance";
  return null;
}

const VIN_YEAR: Record<string, number> = {
  A: 2010, B: 2011, C: 2012, D: 2013, E: 2014, F: 2015, G: 2016, H: 2017, J: 2018, K: 2019,
  L: 2020, M: 2021, N: 2022, P: 2023, R: 2024, S: 2025, T: 2026, V: 2027, W: 2028,
};

const VIN_MODEL: Record<string, TeslaModelId> = {
  S: "s", "3": "3", X: "x", Y: "y", C: "cybertruck", R: "roadster", T: "semi",
};

const OPTION_MODEL: Record<string, TeslaModelId> = {
  MDLS: "s", MDL3: "3", MDLX: "x", MDLY: "y",
};

const PAINT: Record<string, string> = {
  PBSB: "Solid Black",
  PPSW: "Pearl White",
  PMNG: "Midnight Silver",
  PMBL: "Deep Blue",
  PPSR: "Red",
  PPMR: "Red",
  PPTI: "Midnight Cherry",
  PMSG: "Stealth Grey",
  PN00: "Midnight Silver",
  PR00: "Red",
  PB00: "Black",
  PW00: "White",
  PBCW: "White",
  PBSL: "Silver",
};

function optionCodes(value: unknown) {
  return typeof value === "string" ? value.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean) : [];
}

export function modelFromCarType(raw: unknown): TeslaModelId | null {
  const value = typeof raw === "string" ? raw.toLowerCase().replace(/[\s_-]/g, "") : "";
  if (!value) return null;
  if (value.includes("cyber")) return "cybertruck";
  if (value.includes("semi")) return "semi";
  if (value.includes("roadster")) return "roadster";
  if (value.includes("model3")) return "3";
  if (value.includes("modely")) return "y";
  if (value.includes("modelx")) return "x";
  if (value.includes("models")) return "s";
  return null;
}

export function modelFromVin(vin: unknown): TeslaModelId | null {
  if (typeof vin !== "string" || vin.length < 4) return null;
  return VIN_MODEL[vin[3].toUpperCase()] ?? null;
}

export function yearFromVin(vin: unknown) {
  if (typeof vin !== "string" || vin.length < 10) return null;
  return VIN_YEAR[vin[9].toUpperCase()] ?? null;
}

export function modelFromOptions(codes: unknown): TeslaModelId | null {
  for (const code of optionCodes(codes)) {
    if (OPTION_MODEL[code]) return OPTION_MODEL[code];
  }
  return null;
}

export function resolveModel(input: { carType?: unknown; optionCodes?: unknown; vin?: unknown }): TeslaModelId {
  return modelFromCarType(input.carType) ?? modelFromOptions(input.optionCodes) ?? modelFromVin(input.vin) ?? "tesla";
}

export function paintName(raw: unknown, codes?: unknown) {
  if (typeof raw === "string" && raw.trim()) {
    const text = raw.trim();
    if (PAINT[text.toUpperCase()]) return PAINT[text.toUpperCase()];
    if (/[a-z]/i.test(text) && text.length > 3 && !/^[A-Z0-9]{2,6}$/.test(text)) return text.replace(/[_-]+/g, " ").slice(0, 32);
  }
  for (const code of optionCodes(codes)) {
    if (PAINT[code]) return PAINT[code];
  }
  return null;
}

export function trimLabel(raw: unknown, performance: string | null) {
  const text = typeof raw === "string" ? raw.trim().replace(/[_-]+/g, " ").replace(/\s+/g, " ") : "";
  let trim: string | null = null;
  if (/cyberbeast|^beast$/i.test(text)) trim = "Cyberbeast";
  else if (/plaid/i.test(text)) trim = "Plaid";
  else if (/ludicrous/i.test(text)) trim = "Ludicrous";
  else if (/performance/i.test(text)) trim = "Performance";
  else if (/long/i.test(text)) trim = "Long Range";
  else if (/^[0-9]{2,3}d$/i.test(text.replace(/\s/g, ""))) trim = text.replace(/\s/g, "").toUpperCase();
  else if (text) trim = text.slice(0, 24);
  if (!trim && performance && performance !== "Acceleration Boost") return performance;
  return trim;
}

const PACKAGE_RANK: Record<string, { id: AutopilotPackage; rank: number }> = {
  APF2: { id: "fsd", rank: 3 },
  APF1: { id: "enhanced", rank: 2 },
  APPB: { id: "enhanced", rank: 2 },
  APF0: { id: "autopilot", rank: 1 },
  APBS: { id: "autopilot", rank: 1 },
};

const PACKAGE_LABEL: Record<AutopilotPackage, string> = {
  fsd: "Full Self-Driving",
  enhanced: "Enhanced Autopilot",
  autopilot: "Autopilot",
};

const HARDWARE_LABEL: Record<AutopilotHardware, string> = {
  ai4: "AI4",
  hw3: "HW3",
  "hw2.5": "HW2.5",
  hw2: "HW2",
  hw1: "HW1",
};

export function autopilotPackage(codes: unknown): AutopilotPackage | null {
  let best: { id: AutopilotPackage; rank: number } | null = null;
  for (const code of optionCodes(codes)) {
    const found = PACKAGE_RANK[code];
    if (found && (!best || found.rank > best.rank)) best = found;
  }
  return best?.id ?? null;
}

export function autopilotHardware(driverAssist: unknown, codes?: unknown): AutopilotHardware | null {
  const listed = optionCodes(codes);
  if (listed.includes("APH4")) return "ai4";
  if (listed.includes("APH3")) return "hw3";
  if (listed.includes("APH2")) return "hw2.5";
  const value = typeof driverAssist === "string" ? driverAssist.toLowerCase().replace(/[\s_-]/g, "") : "";
  if (!value || value === "none") return null;
  if (value.includes("ap4") || value.includes("ai4") || value.includes("hw4")) return "ai4";
  if (value.includes("ap3") || value.includes("hw3")) return "hw3";
  if (value.includes("pascal2") || value.includes("hw25")) return "hw2.5";
  if (value.includes("pascal") || value.includes("hw2")) return "hw2";
  if (value.includes("mono")) return "hw1";
  return null;
}

export function autopilotLabel(id: AutopilotPackage | null) {
  return id ? PACKAGE_LABEL[id] : null;
}

export function hardwareLabel(id: AutopilotHardware | null) {
  return id ? HARDWARE_LABEL[id] : null;
}

export function autopilotLine(car: { autopilot: AutopilotPackage | null; hardware: AutopilotHardware | null }) {
  const bits = [autopilotLabel(car.autopilot), hardwareLabel(car.hardware)].filter(Boolean);
  return bits.length ? bits.join(" · ") : null;
}

export function softwareVersion(raw: unknown) {
  if (typeof raw !== "string") return null;
  const token = raw.trim().split(/\s+/)[0] || "";
  if (!/^\d{4}\.\d+/.test(token)) return null;
  return token.slice(0, 24);
}

export function softwareUpdateLine(update: unknown) {
  if (!update || typeof update !== "object") return null;
  const row = update as { status?: unknown; download_perc?: unknown; install_perc?: unknown; version?: unknown };
  const status = typeof row.status === "string" ? row.status.toLowerCase() : "";
  if (!status || /unavailable|not_available|^none$/.test(status)) return null;
  const version = softwareVersion(row.version);
  const pct = num(row.install_perc) ?? num(row.download_perc);
  const pctBit = pct != null && pct > 0 && pct <= 100 ? ` ${Math.round(pct)}%` : "";
  const named = version ? ` ${version}` : "";
  if (status.includes("install")) return `Installing${named}${pctBit}.`;
  if (status.includes("download")) return `Downloading${named}${pctBit}.`;
  if (status.includes("schedul")) return `Update scheduled${named}.`;
  if (status.includes("available")) return `Update available${named}.`;
  return null;
}

export function autoparkLine(raw: unknown) {
  const value = typeof raw === "string" ? raw.toLowerCase() : "";
  if (value === "ready" || value === "available") return "Autopark is ready.";
  if (value === "active" || value === "in_progress" || value === "started") return "Autopark is active.";
  return null;
}

export function speedLimitLine(mode: unknown) {
  if (!mode || typeof mode !== "object") return null;
  const row = mode as { active?: unknown; current_limit_mph?: unknown };
  if (row.active !== true) return null;
  const mph = num(row.current_limit_mph);
  if (mph == null || mph <= 0 || mph > 200) return "Speed limit mode is on.";
  return `Speed limit mode is on, at ${Math.round(mph * 1.609344)} km/h.`;
}

export type AssistCar = {
  state: TeslaVehicle["state"];
  battery: number | null;
  usableBattery: number | null;
  rangeKm: number | null;
  charging: string | null;
  minutesToFull: number | null;
  speedKmh: number | null;
  autopilot: AutopilotPackage | null;
  hardware: AutopilotHardware | null;
  software: string | null;
  update: string | null;
  autopark: string | null;
  speedLimit: string | null;
};

const COMMAND_ASK = /\b(drive|steer|engage|enable|activate|summon|honk|unlock|lock|remote start|start climate|turn on)\b/i;

export function assistBrief(car: AssistCar) {
  const lines: string[] = [];
  if ((car.speedKmh ?? 0) >= 5) lines.push("The car is moving. This screen is for a passenger, or while parked.");
  const usable = car.usableBattery ?? car.battery;
  if (usable != null && usable < 20) lines.push(`Usable battery is ${usable}%. Charge soon.`);
  const who = autopilotLine(car);
  if (who) lines.push(`${who}.`);
  if (car.update) lines.push(car.update);
  else if (car.software) lines.push(`Software ${car.software}.`);
  if (car.state === "asleep") lines.push("The car is asleep. Nexus left it asleep.");
  else if (car.charging && /charg/i.test(car.charging)) lines.push(car.minutesToFull != null ? `Charging. About ${car.minutesToFull} min to the limit.` : "Charging.");
  else if (car.rangeKm != null) lines.push(`Rated range is ${car.rangeKm} km.`);
  if (car.speedLimit) lines.push(car.speedLimit);
  if (car.autopark) lines.push(car.autopark);
  return lines.slice(0, 4);
}

export function answerAssist(car: AssistCar, question: string) {
  const q = question.trim().slice(0, 300);
  if (!q) return assistBrief(car).join(" ");
  if (COMMAND_ASK.test(q)) return "Nexus only reads this car. It cannot drive it, engage Autopilot, or send a command.";
  if (/autopilot|self-driving|\bfsd\b|hardware|\bai4\b|\bhw[1-4]\b/i.test(q)) {
    const who = autopilotLine(car);
    if (!who) return "This reading does not include an Autopilot package. Nexus cannot turn Autopilot on.";
    return `This car reports ${who}. Nexus cannot turn it on. The driver stays in charge.`;
  }
  if (/charg|battery|limit/i.test(q)) {
    const usable = car.usableBattery ?? car.battery;
    if (car.charging && /charg/i.test(car.charging)) {
      return car.minutesToFull != null ? `Charging. About ${car.minutesToFull} min to the limit.` : "The car is charging.";
    }
    if (usable == null) return "Battery is not in this reading.";
    if (usable < 20) return `Usable battery is ${usable}%. Charge soon.`;
    return `Battery is ${car.battery ?? usable}%${car.rangeKm != null ? `, with ${car.rangeKm} km of rated range` : ""}.`;
  }
  if (/range|trip|\bkm\b|far/i.test(q)) {
    if (car.rangeKm == null) return "Rated range is not in this reading.";
    return `Rated range is ${car.rangeKm} km. That is the car's rated figure, not a route.`;
  }
  if (/software|update|version/i.test(q)) {
    if (car.update) return car.update;
    if (car.software) return `Software ${car.software}.`;
    return "Software version is not in this reading.";
  }
  if (/park/i.test(q)) return car.autopark || "Autopark is not reporting as ready.";
  const brief = assistBrief(car).join(" ");
  return brief || "No Autopilot or battery reading yet.";
}

export function carSpecLine(car: { year: number | null; model: TeslaModelId; paint: string | null; trim: string | null; performance: string | null }) {
  const head = [car.year, MODEL_LABEL[car.model]].filter(Boolean).join(" ");
  const boost = car.performance === "Acceleration Boost" && car.trim !== "Acceleration Boost" ? "Speed boost" : null;
  const performance = car.performance && car.performance !== "Acceleration Boost" && car.trim !== car.performance ? car.performance : null;
  return [head, car.trim, boost, performance, car.paint].filter(Boolean).join(" · ");
}

export type TeslaListed = {
  id: string;
  name: string;
  state: TeslaVehicle["state"];
  performance: string | null;
  model: TeslaModelId;
  year: number | null;
  paint: string | null;
  trim: string | null;
  autopilot: AutopilotPackage | null;
  hardware: AutopilotHardware | null;
};

export function mergeVehicle(car: TeslaListed, live: TeslaTelemetry): TeslaVehicle {
  const model = live.model !== "tesla" ? live.model : car.model;
  return {
    ...car,
    ...live,
    performance: live.performance ?? car.performance,
    model,
    year: live.year ?? car.year,
    paint: live.paint ?? car.paint,
    trim: live.trim ?? car.trim,
    autopilot: live.autopilot ?? car.autopilot,
    hardware: live.hardware ?? car.hardware,
  };
}

export function modelChoices(cars: { model: TeslaModelId }[]) {
  const seen = new Set<TeslaModelId>();
  const choices: { id: TeslaModelId; label: string; mark: string }[] = [];
  for (const car of cars) {
    if (seen.has(car.model)) continue;
    seen.add(car.model);
    choices.push({ id: car.model, label: MODEL_LABEL[car.model], mark: MODEL_MARK[car.model] });
  }
  return choices;
}

export function pickCars<T extends { id: string; model: TeslaModelId }>(cars: T[], type: TeslaModelId | "all", selectedId: string) {
  const typed = type === "all" ? cars : cars.filter((car) => car.model === type);
  const list = typed.length ? typed : cars;
  const selected = list.find((car) => car.id === selectedId) || list[0] || null;
  return { cars: list, selected };
}

const CHOICE_TYPES = new Set<string>(["all", "s", "3", "x", "y", "cybertruck", "roadster", "semi", "tesla"]);

export function readTeslaChoice(): { type: TeslaModelId | "all"; id: string } {
  if (typeof localStorage === "undefined") return { type: "all", id: "" };
  try {
    const type = localStorage.getItem("nx-tesla-type") || "all";
    const id = localStorage.getItem("nx-tesla-car") || "";
    return { type: CHOICE_TYPES.has(type) ? (type as TeslaModelId | "all") : "all", id };
  } catch {
    return { type: "all", id: "" };
  }
}

export function writeTeslaChoice(type: TeslaModelId | "all", id: string) {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem("nx-tesla-type", type);
    if (id) localStorage.setItem("nx-tesla-car", id);
    window.dispatchEvent(new Event("nx-tesla-choice"));
  } catch {
    /* private mode */
  }
}

export function formatChargeMinutes(minutes: number | null) {
  if (minutes == null || minutes <= 0) return null;
  const whole = Math.round(minutes);
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  if (hours <= 0) return `${rest} min`;
  if (rest === 0) return `${hours} h`;
  return `${hours} h ${rest} min`;
}

function num(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function milesToKm(value: unknown) {
  const miles = num(value);
  if (miles == null || miles < 0 || miles > 1_000_000) return null;
  return Math.round(miles * 1.609344);
}

function tempC(value: unknown) {
  const n = num(value);
  if (n == null || n < -60 || n > 80) return null;
  return Math.round(n * 10) / 10;
}

function percent(value: unknown) {
  const n = num(value);
  if (n == null) return null;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function flag(value: unknown) {
  return typeof value === "boolean" ? value : null;
}

function gearLabel(value: unknown) {
  if (typeof value !== "string") return null;
  const gear = value.toUpperCase();
  if (gear === "P") return "Parked";
  if (gear === "D") return "Driving";
  if (gear === "R") return "Reverse";
  if (gear === "N") return "Neutral";
  return null;
}

export function chargingLabel(state: unknown) {
  const raw = typeof state === "string" ? state : "";
  if (/^charging$/i.test(raw)) return "Charging";
  if (/complete/i.test(raw)) return "Charged";
  if (/stopped|connected/i.test(raw)) return "Plugged in";
  if (/disconnected/i.test(raw)) return "Not plugged in";
  if (/nopower/i.test(raw)) return "No power";
  if (/starting/i.test(raw)) return "Starting";
  return null;
}

export function vehicleState(raw: unknown): TeslaVehicle["state"] {
  const value = typeof raw === "string" ? raw.toLowerCase() : "";
  if (value === "online") return "online";
  if (value === "asleep") return "asleep";
  return "offline";
}

export function parseVehicleList(body: unknown): TeslaListed[] {
  const response = body && typeof body === "object" && "response" in body ? (body as { response: unknown }).response : body;
  if (!Array.isArray(response)) return [];
  return response.flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const item = row as { id?: unknown; id_s?: unknown; vin?: unknown; display_name?: unknown; state?: unknown; option_codes?: unknown; color?: unknown };
    const id = typeof item.id_s === "string" && item.id_s ? item.id_s : item.id != null ? String(item.id) : typeof item.vin === "string" ? item.vin : "";
    if (!id) return [];
    const name = typeof item.display_name === "string" && item.display_name.trim() ? item.display_name.trim() : "Tesla";
    const performance = performanceLabel({ optionCodes: item.option_codes });
    return [{
      id,
      name: name.slice(0, 40),
      state: vehicleState(item.state),
      performance,
      model: resolveModel({ optionCodes: item.option_codes, vin: item.vin }),
      year: yearFromVin(item.vin),
      paint: paintName(item.color, item.option_codes),
      trim: trimLabel(null, performance),
      autopilot: autopilotPackage(item.option_codes),
      hardware: autopilotHardware(null, item.option_codes),
    }];
  });
}

export function parseVehicleData(body: unknown, shareLocation: boolean): TeslaTelemetry {
  const response = body && typeof body === "object" && "response" in body ? (body as { response: unknown }).response : body;
  const row = response && typeof response === "object" ? (response as {
    charge_state?: {
      battery_level?: unknown;
      charging_state?: unknown;
      battery_range?: unknown;
      est_battery_range?: unknown;
      ideal_battery_range?: unknown;
      charge_limit_soc?: unknown;
      time_to_full_charge?: unknown;
      minutes_to_full_charge?: unknown;
      charger_power?: unknown;
      usable_battery_level?: unknown;
      charge_energy_added?: unknown;
      charge_miles_added_rated?: unknown;
      charge_rate?: unknown;
      battery_heater_on?: unknown;
      charger_voltage?: unknown;
      charger_actual_current?: unknown;
    };
    climate_state?: { inside_temp?: unknown; outside_temp?: unknown; is_climate_on?: unknown };
    vin?: unknown;
    vehicle_state?: {
      locked?: unknown;
      odometer?: unknown;
      sentry_mode?: unknown;
      car_version?: unknown;
      software_update?: unknown;
      autopark_state_v2?: unknown;
      autopark_state?: unknown;
      speed_limit_mode?: unknown;
    };
    vehicle_config?: {
      has_ludicrous_mode?: unknown;
      performance_package?: unknown;
      car_type?: unknown;
      trim_badging?: unknown;
      exterior_color?: unknown;
      driver_assist?: unknown;
    };
    drive_state?: { latitude?: unknown; longitude?: unknown; heading?: unknown; speed?: unknown; shift_state?: unknown; power?: unknown };
    location_data?: { latitude?: unknown; longitude?: unknown; heading?: unknown };
    option_codes?: unknown;
  }) : {};
  const charge = row.charge_state;
  const drive = row.drive_state;
  const located = row.location_data;
  const lat = shareLocation ? num(drive?.latitude) ?? num(located?.latitude) : null;
  const lng = shareLocation ? num(drive?.longitude) ?? num(located?.longitude) : null;
  const heading = shareLocation ? num(drive?.heading) ?? num(located?.heading) : null;
  const inRange = lat != null && lng != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
  const directMinutes = num(charge?.minutes_to_full_charge);
  const hourMinutes = num(charge?.time_to_full_charge);
  const minutes = directMinutes != null && directMinutes > 0 && directMinutes < 24 * 60
    ? Math.round(directMinutes)
    : hourMinutes != null && hourMinutes > 0 && hourMinutes <= 48
      ? Math.round(hourMinutes * 60)
      : null;
  const kw = num(charge?.charger_power);
  const mph = shareLocation ? num(drive?.speed) : null;
  const power = num(drive?.power);
  const energy = num(charge?.charge_energy_added);
  const volts = num(charge?.charger_voltage);
  const amps = num(charge?.charger_actual_current);
  const ratedKm = milesToKm(charge?.battery_range);
  const estimatedKm = milesToKm(charge?.est_battery_range);
  const idealKm = milesToKm(charge?.ideal_battery_range);
  const config = row.vehicle_config;
  const performance = performanceLabel({
    optionCodes: row.option_codes,
    hasLudicrous: config?.has_ludicrous_mode,
    performancePackage: config?.performance_package,
  });
  return {
    battery: percent(charge?.battery_level),
    charging: chargingLabel(charge?.charging_state),
    rangeKm: ratedKm ?? estimatedKm ?? idealKm,
    chargeLimit: percent(charge?.charge_limit_soc),
    minutesToFull: minutes,
    chargerKw: kw != null && kw >= 0 && kw <= 500 ? Math.round(kw) : null,
    insideC: tempC(row.climate_state?.inside_temp),
    outsideC: tempC(row.climate_state?.outside_temp),
    climateOn: flag(row.climate_state?.is_climate_on),
    locked: flag(row.vehicle_state?.locked),
    odometerKm: milesToKm(row.vehicle_state?.odometer),
    sentry: flag(row.vehicle_state?.sentry_mode),
    gear: gearLabel(drive?.shift_state),
    lat: inRange ? lat : null,
    lng: inRange ? lng : null,
    heading: inRange ? heading : null,
    speedKmh: mph != null && mph >= 0 && mph <= 250 ? Math.round(mph * 1.609344) : null,
    powerKw: power != null && power >= -500 && power <= 800 ? Math.round(power) : null,
    usableBattery: percent(charge?.usable_battery_level),
    estimatedKm,
    idealKm,
    energyAddedKwh: energy != null && energy >= 0 && energy <= 200 ? Math.round(energy * 10) / 10 : null,
    addedKm: milesToKm(charge?.charge_miles_added_rated),
    chargeRateKmh: milesToKm(charge?.charge_rate),
    batteryHeater: flag(charge?.battery_heater_on),
    chargerVolts: volts != null && volts >= 0 && volts <= 1000 ? Math.round(volts) : null,
    chargerAmps: amps != null && amps >= 0 && amps <= 1000 ? Math.round(amps) : null,
    performance,
    model: resolveModel({ carType: config?.car_type, optionCodes: row.option_codes, vin: row.vin }),
    year: yearFromVin(row.vin),
    paint: paintName(config?.exterior_color, row.option_codes),
    trim: trimLabel(config?.trim_badging, performance),
    autopilot: autopilotPackage(row.option_codes),
    hardware: autopilotHardware(config?.driver_assist, row.option_codes),
    software: softwareVersion(row.vehicle_state?.car_version),
    update: softwareUpdateLine(row.vehicle_state?.software_update),
    autopark: autoparkLine(row.vehicle_state?.autopark_state_v2 ?? row.vehicle_state?.autopark_state),
    speedLimit: speedLimitLine(row.vehicle_state?.speed_limit_mode),
  };
}

export function scopeAllowsLocation(scope: string) {
  return scope.split(/[\s,]+/).includes("vehicle_location");
}
