/**
 * TURN configuration check (nightly 2026-12-28) — assesses how call
 * relay credentials are configured and what the founder should do
 * about it, from presence facts only (never credential values).
 *
 * Three states:
 *  - "ephemeral": the server mints short-lived credentials (the safe
 *    end state once TURN_SECRET + coturn use_auth_secret are set).
 *  - "static": a long-lived credential ships to every client under a
 *    NEXT_PUBLIC_ name — anyone can extract it from the page and reuse
 *    the relay. Works, but it's the known accepted risk from the
 *    2026-12-24 security audit, and this card keeps it visible.
 *  - "none": no relay at all; calls rely on direct/STUN paths.
 *
 * Pure module — no imports — unit-testable.
 */

export type TurnConfigFacts = {
  /** NEXT_PUBLIC_TURN_URL present (a relay is configured at all). */
  hasTurnUrl: boolean;
  /** A static username/credential pair ships to clients. */
  hasStaticCredential: boolean;
  /** The server answered /api/turn-credentials with a minted credential. */
  ephemeralReady: boolean;
};

export type TurnAssessment = {
  state: "ephemeral" | "static" | "none";
  tone: "ok" | "warn" | "info";
  headline: string;
  detail: string;
  /** Exact fix steps for the founder; empty when there is nothing to do. */
  steps: string[];
};

export function assessTurnConfig(facts: TurnConfigFacts): TurnAssessment {
  if (facts.ephemeralReady) {
    return {
      state: "ephemeral",
      tone: "ok",
      headline: "Short-lived TURN credentials",
      detail: "The server mints per-call relay credentials that expire within the hour. No long-lived credential ships to clients.",
      steps: [],
    };
  }
  if (facts.hasTurnUrl && facts.hasStaticCredential) {
    return {
      state: "static",
      tone: "warn",
      headline: "Long-lived TURN credential ships to clients",
      detail:
        "Calls work, but the relay username and password are bundled into the public app code (NEXT_PUBLIC_TURN_*), so anyone can extract them and use your relay for free, forever.",
      steps: [
        "Install coturn with use_auth_secret and a strong random static-auth-secret.",
        "In Vercel → nexus-chato → Environment Variables, add that same value as TURN_SECRET (server-only — no NEXT_PUBLIC_ prefix).",
        "Redeploy. The app now mints short-lived credentials from /api/turn-credentials automatically.",
        "Once calls connect on the new path, remove NEXT_PUBLIC_TURN_USERNAME and NEXT_PUBLIC_TURN_CREDENTIAL from Vercel and redeploy again.",
      ],
    };
  }
  if (facts.hasTurnUrl) {
    return {
      state: "static",
      tone: "warn",
      headline: "TURN relay URL set without credentials",
      detail: "A relay URL is configured but no usable credential reaches it, so relayed calls will fail authentication.",
      steps: ["Either finish the ephemeral setup (TURN_SECRET + coturn use_auth_secret) or remove NEXT_PUBLIC_TURN_URL until it is ready."],
    };
  }
  return {
    state: "none",
    tone: "info",
    headline: "No TURN relay configured",
    detail: "Calls use direct and STUN-assisted paths only. Most networks connect fine; strict NATs and some mobile carriers need a relay.",
    steps: ["Optional: add a coturn relay with use_auth_secret and set TURN_SECRET in Vercel — the app already knows how to mint credentials from it."],
  };
}

/** Presence facts from the public env names, as the client can see them. */
export function turnFactsFromEnv(env: {
  NEXT_PUBLIC_TURN_URL?: string;
  NEXT_PUBLIC_TURN_USERNAME?: string;
  NEXT_PUBLIC_TURN_CREDENTIAL?: string;
}): TurnConfigFacts {
  return {
    hasTurnUrl: !!(env.NEXT_PUBLIC_TURN_URL && env.NEXT_PUBLIC_TURN_URL.trim()),
    hasStaticCredential: !!(env.NEXT_PUBLIC_TURN_USERNAME && env.NEXT_PUBLIC_TURN_CREDENTIAL),
    ephemeralReady: false,
  };
}
