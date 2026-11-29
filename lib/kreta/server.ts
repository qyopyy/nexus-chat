// Server side of Nexus KRÉTA: talks to e-KRÉTA on the student's behalf, keeps nothing and logs nothing.
// It only ever contacts idp.e-kreta.hu and {school code}.e-kreta.hu (the code is letters and digits only).
import { cleanInstitute, DEFAULT_CONFIG, expiresAt, instituteFromToken, type KretaConfig } from "./auth";
import { parseAbsences, parseGrades, parseHomework, parseLessons, parseStudent, parseTests } from "./parse";
import { addDays, ymd } from "./week";
import type { KretaData } from "./types";

export const IDP = "https://idp.e-kreta.hu";
const UA = process.env.KRETA_USER_AGENT || "hu.ekreta.student/2.9.3/iOS/17.5/1";
export const TOKEN_RE = /^[A-Za-z0-9._~+/=-]{20,6000}$/;

export function kretaConfig(): KretaConfig {
  return {
    authorizeUrl: DEFAULT_CONFIG.authorizeUrl,
    clientId: process.env.KRETA_CLIENT_ID || DEFAULT_CONFIG.clientId,
    redirectUri: process.env.KRETA_REDIRECT_URI || DEFAULT_CONFIG.redirectUri,
    scope: process.env.KRETA_SCOPE || DEFAULT_CONFIG.scope,
  };
}

export class KretaError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
const timeout = () => AbortSignal.timeout(20_000);

export type Tokens = { access: string; refresh: string; expiresAt: number; institute: string };

async function tokenCall(form: Record<string, string>): Promise<Tokens> {
  let res: Response;
  try {
    res = await fetch(`${IDP}/connect/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": UA, Accept: "application/json" },
      body: new URLSearchParams(form).toString(),
      redirect: "manual",
      cache: "no-store",
      signal: timeout(),
    });
  } catch {
    throw new KretaError("KRÉTA did not answer. Try again in a minute.", 502);
  }
  if (res.status === 400 || res.status === 401) throw new KretaError("KRÉTA did not accept that sign-in. Start again and paste the new address.", 401);
  if (!res.ok) throw new KretaError("KRÉTA is having trouble right now.", 502);
  const j = (await res.json().catch(() => null)) as { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown } | null;
  const access = typeof j?.access_token === "string" ? j.access_token : "";
  const refresh = typeof j?.refresh_token === "string" ? j.refresh_token : "";
  const institute = instituteFromToken(access);
  if (!TOKEN_RE.test(access) || !institute) throw new KretaError("KRÉTA answered, but not with a student sign-in.", 502);
  return { access, refresh, institute, expiresAt: expiresAt(access, typeof j?.expires_in === "number" ? j.expires_in : 3000) };
}
export const exchangeCode = (code: string, verifier: string, cfg = kretaConfig()) =>
  tokenCall({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: cfg.redirectUri, client_id: cfg.clientId });
export const refreshTokens = (refresh: string, institute: string | null, cfg = kretaConfig()) =>
  tokenCall({ grant_type: "refresh_token", refresh_token: refresh, client_id: cfg.clientId, ...(institute ? { institute_code: institute } : {}) });

const BASE = "/ellenorzo/V3/Sajat";
export const PATHS = { profile: "TanuloAdatlap", grades: "Ertekelesek", lessons: "OrarendElemek", absences: "Mulasztasok", homework: "HaziFeladatok", tests: "BejelentettSzamonkeresek" } as const;
export type Kind = keyof typeof PATHS;

async function get(institute: string, token: string, kind: Kind, params: Record<string, string> = {}): Promise<unknown> {
  const inst = cleanInstitute(institute);
  if (!inst || !TOKEN_RE.test(token)) throw new KretaError("Bad request", 400);
  const qs = new URLSearchParams(params).toString();
  let res: Response;
  try {
    res = await fetch(`https://${inst}.e-kreta.hu${BASE}/${PATHS[kind]}${qs ? `?${qs}` : ""}`, {
      headers: { Authorization: `Bearer ${token}`, "User-Agent": UA, Accept: "application/json" },
      redirect: "manual",
      cache: "no-store",
      signal: timeout(),
    });
  } catch {
    throw new KretaError("KRÉTA did not answer. Try again in a minute.", 502);
  }
  if (res.status === 401 || res.status === 403) throw new KretaError("expired", 401);
  if (res.status === 429) throw new KretaError("KRÉTA asked us to slow down. Try again in a minute.", 429);
  if (!res.ok) throw new KretaError("KRÉTA is having trouble right now.", 502);
  return res.json().catch(() => null);
}

/** Everything the app shows, in one go. A part that fails is left empty instead of failing the whole screen. */
export async function loadAll(institute: string, token: string, now = new Date(), weekFrom?: string, weekTo?: string, only?: Kind[]): Promise<KretaData & { partial: string[] }> {
  const today = ymd(now);
  const partial: string[] = [];
  const run = async <T>(kind: Kind, params: Record<string, string>, parse: (r: unknown) => T, empty: T): Promise<T> => {
    if (only && !only.includes(kind)) return empty;
    try {
      return parse(await get(institute, token, kind, params));
    } catch (e) {
      if (e instanceof KretaError && e.status === 401) throw e; // an expired token must be refreshed, not hidden
      partial.push(kind);
      return empty;
    }
  };
  const [student, grades, lessons, absences, homework, tests] = await Promise.all([
    run("profile", {}, parseStudent, null),
    run("grades", {}, parseGrades, []),
    run("lessons", { datumTol: weekFrom ?? addDays(today, -7), datumIg: weekTo ?? addDays(today, 14) }, parseLessons, []),
    run("absences", {}, parseAbsences, []),
    run("homework", { datumTol: addDays(today, -14), datumIg: addDays(today, 45) }, parseHomework, []),
    run("tests", { datumTol: addDays(today, -7) }, parseTests, []),
  ]);
  return { student, grades, lessons, absences, homework, tests, at: now.getTime(), partial };
}
