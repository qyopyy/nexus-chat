import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  TESLA_TOKEN,
  explainTesla,
  fallbackRegions,
  fleetBase,
  parseTokenSet,
  publicKeyPem,
  regionFromAccessToken,
  regionFromAuthCode,
  scopeAllowsLocation,
  teslaClientId,
  teslaConfigured,
  teslaRedirectUri,
  type TeslaRegion,
  type TeslaTokenSet,
  type TeslaVehicle,
  blankTelemetry,
  parseVehicleData,
  parseVehicleList,
  vehicleDataPath,
} from "./teslaFleet";

export const TESLA_COOKIE = "nx_tesla_oauth";

type Pending = { state: string; jwt: string; exp: number; next?: string };

export function teslaCookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

function mac(payload: string) {
  return createHmac("sha256", process.env.TESLA_CLIENT_SECRET || "").update(payload).digest("base64url");
}

export function sealPending(pending: Pending) {
  const payload = Buffer.from(JSON.stringify(pending)).toString("base64url");
  return `${payload}.${mac(payload)}`;
}

export function openPending(token: string | undefined): Pending | null {
  if (!token || !process.env.TESLA_CLIENT_SECRET) return null;
  const cut = token.lastIndexOf(".");
  if (cut <= 0) return null;
  const payload = token.slice(0, cut);
  const given = token.slice(cut + 1);
  const expected = mac(payload);
  const left = Buffer.from(given);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  try {
    const pending = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Pending;
    if (!pending.state || !pending.jwt || pending.exp < Date.now()) return null;
    return pending;
  } catch {
    return null;
  }
}

export function newOauthState() {
  return randomBytes(24).toString("base64url");
}

export function bearerJwt(req: Request) {
  const header = req.headers.get("authorization") || "";
  const match = /^Bearer\s+(\S+)/i.exec(header);
  return match?.[1] || "";
}

export function readCookie(req: Request, name: string) {
  const raw = (req.headers.get("cookie") || "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  if (!raw) return "";
  try {
    return decodeURIComponent(raw.slice(name.length + 1));
  } catch {
    return raw.slice(name.length + 1);
  }
}

function userClient(jwt: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export async function teslaUserId(jwt: string) {
  const db = userClient(jwt);
  if (!db) return null;
  const { data, error } = await db.auth.getUser(jwt);
  if (error || !data.user) return null;
  return data.user.id;
}

type AccountRow = {
  user_id: string;
  access_token: string;
  refresh_token: string;
  expires_at: string;
  scope: string;
  region: TeslaRegion;
};

async function exchange(body: URLSearchParams) {
  const res = await fetch(TESLA_TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
  });
  const text = await res.text();
  if (!res.ok) {
    const explained = explainTesla(res.status, text);
    const error = new Error(explained.message) as Error & { code: string; status: number };
    error.code = explained.code;
    error.status = res.status;
    throw error;
  }
  const parsed = parseTokenSet(JSON.parse(text) as unknown);
  if (!parsed) {
    const error = new Error("Tesla couldn't complete that request.") as Error & { code: string; status: number };
    error.code = "token";
    error.status = 502;
    throw error;
  }
  return parsed;
}

export async function exchangeAuthCode(code: string, redirectUri: string): Promise<{ tokens: TeslaTokenSet; region: TeslaRegion }> {
  const primary = regionFromAuthCode(code);
  let last: Error & { code?: string; status?: number } = Object.assign(new Error("Tesla couldn't complete that request."), { code: "token", status: 502 });
  for (const region of fallbackRegions(primary)) {
    const body = new URLSearchParams({
      grant_type: "authorization_code",
      client_id: teslaClientId(),
      client_secret: process.env.TESLA_CLIENT_SECRET || "",
      code,
      redirect_uri: redirectUri,
      audience: fleetBase(region),
    });
    try {
      const tokens = await exchange(body);
      return { tokens, region: regionFromAccessToken(tokens.access_token) || region };
    } catch (error) {
      last = error as Error & { code?: string; status?: number };
    }
  }
  throw last;
}

async function refreshTokens(refreshToken: string, region: TeslaRegion) {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: teslaClientId(),
    client_secret: process.env.TESLA_CLIENT_SECRET || "",
    refresh_token: refreshToken,
    audience: fleetBase(region),
  });
  return exchange(body);
}

async function saveAccount(db: SupabaseClient, userId: string, tokens: TeslaTokenSet, region: TeslaRegion, scope: string) {
  const { error } = await db.from("tesla_accounts").upsert({
    user_id: userId,
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
    scope: tokens.scope || scope,
    region,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error("Couldn't save the Tesla connection.");
}

export async function storeTeslaAccount(jwt: string, tokens: TeslaTokenSet, region: TeslaRegion) {
  const db = userClient(jwt);
  const userId = await teslaUserId(jwt);
  if (!db || !userId) throw new Error("Sign in again, then connect Tesla.");
  await saveAccount(db, userId, tokens, region, tokens.scope || "openid offline_access vehicle_device_data vehicle_location");
}

export async function disconnectTesla(jwt: string) {
  const db = userClient(jwt);
  const userId = await teslaUserId(jwt);
  if (!db || !userId) return false;
  const { error } = await db.from("tesla_accounts").delete().eq("user_id", userId);
  return !error;
}

async function freshAccount(jwt: string): Promise<AccountRow | null> {
  const db = userClient(jwt);
  const userId = await teslaUserId(jwt);
  if (!db || !userId) return null;
  const { data, error } = await db.from("tesla_accounts").select("user_id, access_token, refresh_token, expires_at, scope, region").eq("user_id", userId).maybeSingle();
  if (error || !data) return null;
  const row = data as AccountRow;
  if (new Date(row.expires_at).getTime() > Date.now() + 60_000) return row;
  try {
    const tokens = await refreshTokens(row.refresh_token, row.region);
    const region = regionFromAccessToken(tokens.access_token) || row.region;
    await saveAccount(db, userId, tokens, region, row.scope);
    return { ...row, access_token: tokens.access_token, refresh_token: tokens.refresh_token, region, expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString() };
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "revoked" || code === "token") await db.from("tesla_accounts").delete().eq("user_id", userId);
    throw error;
  }
}

async function fleetGet(account: AccountRow, path: string) {
  const res = await fetch(`${fleetBase(account.region)}${path}`, {
    headers: { Authorization: `Bearer ${account.access_token}` },
    cache: "no-store",
  });
  const text = await res.text();
  if (!res.ok) {
    const explained = explainTesla(res.status, text);
    const error = new Error(explained.message) as Error & { code: string; status: number };
    error.code = explained.code;
    error.status = res.status;
    throw error;
  }
  return JSON.parse(text) as unknown;
}

async function readVehicleData(account: AccountRow, id: string) {
  try {
    return await fleetGet(account, vehicleDataPath(id));
  } catch (error) {
    const status = (error as { status?: number }).status;
    const code = (error as { code?: string }).code;
    if (code === "asleep" || status === 408 || status !== 400) throw error;
    return fleetGet(account, `/api/1/vehicles/${encodeURIComponent(id)}/vehicle_data`);
  }
}

export async function listTeslaVehicles(jwt: string): Promise<{ connected: boolean; region: TeslaRegion | null; location: boolean; vehicles: TeslaVehicle[] }> {
  if (!teslaConfigured()) {
    const error = new Error("Tesla isn't configured on this server.") as Error & { code: string; status: number };
    error.code = "config";
    error.status = 503;
    throw error;
  }
  const account = await freshAccount(jwt);
  if (!account) return { connected: false, region: null, location: false, vehicles: [] };
  const shareLocation = scopeAllowsLocation(account.scope);
  let listed: ReturnType<typeof parseVehicleList>;
  try {
    listed = parseVehicleList(await fleetGet(account, "/api/1/vehicles"));
  } catch (error) {
    if ((error as { code?: string }).code === "revoked") await disconnectTesla(jwt);
    throw error;
  }
  const vehicles: TeslaVehicle[] = [];
  for (const car of listed) {
    if (car.state !== "online") {
      vehicles.push({ ...car, ...blankTelemetry(), performance: car.performance });
      continue;
    }
    try {
      const data = await readVehicleData(account, car.id);
      const live = parseVehicleData(data, shareLocation);
      vehicles.push({ ...car, ...live, performance: live.performance ?? car.performance });
    } catch (error) {
      const code = (error as { code?: string; status?: number }).code;
      const status = (error as { status?: number }).status;
      if (code === "asleep" || status === 408) {
        vehicles.push({ ...car, state: "asleep", ...blankTelemetry(), performance: car.performance });
        continue;
      }
      vehicles.push({ ...car, ...blankTelemetry(), performance: car.performance });
    }
  }
  return { connected: true, region: account.region, location: shareLocation, vehicles };
}

export function hostedPublicKey() {
  return publicKeyPem(process.env.TESLA_PUBLIC_KEY);
}

export { teslaConfigured, teslaRedirectUri };
