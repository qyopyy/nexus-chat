/**
 * Upstream health (nightly 2026-12-28) — which outside services the
 * server is wired for, as booleans only. The Admin health route fills
 * this in from server-side environment *presence*; a key's value never
 * leaves the server, and this module never sees one — it only shapes
 * presence flags into the rows the Admin panel and the founder launch
 * checklist render.
 *
 * Pure module — no imports — unit-testable.
 */

export type UpstreamId = "anthropic" | "giphy" | "cobalt" | "resend" | "turnStatic" | "turnSecret";

export type UpstreamRow = {
  id: UpstreamId;
  label: string;
  /** True when the server has the configuration this service needs. */
  ready: boolean;
  /** What breaks while it is missing (or, for TURN static, what the risk is). */
  impact: string;
  /** The exact next step for the founder when it is not ready. */
  fix: string | null;
};

export type UpstreamFlags = Record<UpstreamId, boolean>;

/**
 * Build the rows. `flags.turnStatic` means a long-lived TURN credential
 * is being shipped to clients (the pre-1.110 arrangement); for that row
 * "ready" means the *safe* end state — an ephemeral-credential secret
 * is set server-side instead.
 */
export function upstreamRows(flags: UpstreamFlags): UpstreamRow[] {
  return [
    {
      id: "anthropic",
      label: "AI (Anthropic)",
      ready: flags.anthropic,
      impact: "Translate, speech-translate and Nexus Write's AI modes answer “not set up”; translation retries pile up as 503/429.",
      fix: flags.anthropic ? null : "Vercel → nexus-chato → Settings → Environment Variables → add ANTHROPIC_API_KEY (Production), then redeploy.",
    },
    {
      id: "giphy",
      label: "GIFs (GIPHY)",
      ready: flags.giphy,
      impact: "The GIF picker has no source and shows its empty state.",
      fix: flags.giphy ? null : "Vercel → nexus-chato → Environment Variables → add GIPHY_API_KEY (Production).",
    },
    {
      id: "cobalt",
      label: "YouTube extraction (cobalt)",
      ready: flags.cobalt,
      impact: "The Music Bot and MP3 downloader can't take YouTube links (SoundCloud still works).",
      fix: flags.cobalt ? null : "Run cobalt on your Mac, expose its tunnel URL, then set COBALT_API_URL in Vercel (Production).",
    },
    {
      id: "resend",
      label: "Email a copy (Resend)",
      ready: flags.resend,
      impact: "Drive's “email me a copy” can't send from the web app.",
      fix: flags.resend ? null : "Vercel → nexus-chato → Environment Variables → add RESEND_API_KEY (Production).",
    },
    {
      id: "turnSecret",
      label: "Call relay credentials (TURN)",
      ready: flags.turnSecret,
      impact: flags.turnStatic
        ? "Calls relay through a long-lived credential that ships to every client — anyone can extract and reuse it."
        : "No TURN relay configured: calls fall back to direct connections and some networks can't connect.",
      fix: flags.turnSecret
        ? null
        : "Set a server-only TURN_SECRET in Vercel and configure coturn with the same secret (use_auth_secret); the app then mints short-lived credentials from /api/turn-credentials.",
    },
  ];
}

/** One-line summary for cards: "3 of 5 upstreams ready". */
export function upstreamSummary(rows: UpstreamRow[]): { ready: number; total: number; worst: UpstreamRow | null } {
  const ready = rows.filter((r) => r.ready).length;
  const worst = rows.find((r) => !r.ready) ?? null;
  return { ready, total: rows.length, worst };
}
