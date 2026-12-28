// Which ways of signing in are switched on for this Nexus (1.110.0). The
// sign-in screens used to offer all of them, and a button for one that is
// off could only answer "provider is not enabled". This asks the sign-in
// server itself, once per visit.

export interface AuthProviders {
  /** provider ids as Supabase names them, e.g. "google", "apple" */
  on: ReadonlySet<string>;
  passkeys: boolean;
}

/** The public settings of the sign-in server → what is on. Null when that is not what came back. */
export function readProviders(raw: unknown): AuthProviders | null {
  const r = raw as { external?: unknown; passkeys_enabled?: unknown } | null;
  if (!r || typeof r !== "object" || !r.external || typeof r.external !== "object") return null;
  return { on: new Set(Object.entries(r.external as Record<string, unknown>).filter(([, v]) => v === true).map(([k]) => k)), passkeys: r.passkeys_enabled === true };
}

/** `x` is called twitter by the sign-in server. Providers of one's own ("custom:…") are not in its list, so nothing is known about them. */
export function offered(provider: string, known: AuthProviders | null): boolean {
  if (!known) return true; // it could not be asked: offer what there is, as before
  return known.on.has(provider === "x" ? "twitter" : provider);
}

let asked: Promise<AuthProviders | null> | null = null;
export function authProviders(): Promise<AuthProviders | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return Promise.resolve(null);
  asked ??= fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })
    .then((r) => (r.ok ? r.json() : null))
    .then(readProviders)
    .catch(() => null)
    .then((v) => {
      if (!v) asked = null; // ask again next time
      return v;
    });
  return asked;
}
