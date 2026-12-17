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

export type TeslaVehicle = {
  id: string;
  name: string;
  state: "online" | "asleep" | "offline";
  battery: number | null;
  charging: string | null;
  lat: number | null;
  lng: number | null;
  heading: number | null;
};

function num(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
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

export function parseVehicleList(body: unknown): { id: string; name: string; state: TeslaVehicle["state"] }[] {
  const response = body && typeof body === "object" && "response" in body ? (body as { response: unknown }).response : body;
  if (!Array.isArray(response)) return [];
  return response.flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const item = row as { id?: unknown; id_s?: unknown; vin?: unknown; display_name?: unknown; state?: unknown };
    const id = typeof item.id_s === "string" && item.id_s ? item.id_s : item.id != null ? String(item.id) : typeof item.vin === "string" ? item.vin : "";
    if (!id) return [];
    const name = typeof item.display_name === "string" && item.display_name.trim() ? item.display_name.trim() : "Tesla";
    return [{ id, name: name.slice(0, 40), state: vehicleState(item.state) }];
  });
}

export function parseVehicleData(body: unknown, shareLocation: boolean): Pick<TeslaVehicle, "battery" | "charging" | "lat" | "lng" | "heading"> {
  const response = body && typeof body === "object" && "response" in body ? (body as { response: unknown }).response : body;
  const row = response && typeof response === "object" ? (response as { charge_state?: { battery_level?: unknown; charging_state?: unknown }; drive_state?: { latitude?: unknown; longitude?: unknown; heading?: unknown } }) : {};
  const battery = num(row.charge_state?.battery_level);
  const lat = shareLocation ? num(row.drive_state?.latitude) : null;
  const lng = shareLocation ? num(row.drive_state?.longitude) : null;
  const heading = shareLocation ? num(row.drive_state?.heading) : null;
  const inRange = lat != null && lng != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
  return {
    battery: battery != null ? Math.max(0, Math.min(100, Math.round(battery))) : null,
    charging: chargingLabel(row.charge_state?.charging_state),
    lat: inRange ? lat : null,
    lng: inRange ? lng : null,
    heading,
  };
}

export function scopeAllowsLocation(scope: string) {
  return scope.split(/[\s,]+/).includes("vehicle_location");
}
