/**
 * Founder launch checklist (nightly 2026-12-28).
 *
 * One Admin card that answers "what is still between Nexus and a clean
 * launch?" — App Store review state, the TestFlight bridge, the
 * Supabase quota deadline, and the server keys only the founder can
 * set. Each row carries its status and the exact next step, so the
 * list is an action list, not a status page.
 *
 * Facts that can be probed live (upstream key presence) are passed in;
 * facts that can't (Apple's review queue) are dated static entries —
 * the row says when it was last checked, and the checklist builder is
 * pure so the shaping is unit-tested.
 *
 * Pure module — no imports — unit-testable.
 */

export type ChecklistStatus = "done" | "waiting" | "action" | "info";

export type ChecklistItem = {
  id: string;
  title: string;
  status: ChecklistStatus;
  detail: string;
  /** The next step, when one exists. */
  nextStep: string | null;
};

export type LaunchFacts = {
  /** iOS 1.0 / build 17 state, as last checked in App Store Connect. */
  appStore: { state: string; checkedOn: string };
  /** TestFlight public link state. */
  testflight: { publicLinkLive: boolean; buildLabel: string };
  /** Supabase quota restriction date (ISO) from the org warning. */
  quota: { restrictionOn: string };
  /** Upstream readiness (from upstreamHealth rows). */
  upstreams: { anthropic: boolean; cobalt: boolean };
  /** TURN end-state reached (ephemeral credentials live). */
  turnEphemeral: boolean;
  now: number;
};

const DAY = 86_400_000;

export function daysUntil(isoDate: string, now: number): number {
  const t = Date.parse(`${isoDate}T00:00:00Z`);
  if (!Number.isFinite(t)) return Number.POSITIVE_INFINITY;
  return Math.ceil((t - now) / DAY);
}

export function launchChecklist(facts: LaunchFacts): ChecklistItem[] {
  const quotaDays = daysUntil(facts.quota.restrictionOn, facts.now);
  return [
    {
      id: "app-store",
      title: "App Store review",
      status: facts.appStore.state === "approved" ? "done" : "waiting",
      detail: `Nexus - Chat App 1.0 (build 17): ${facts.appStore.state} — last checked ${facts.appStore.checkedOn}. Automatic release is on, so an approval goes live by itself.`,
      nextStep: facts.appStore.state === "approved" ? null : "Nothing to send: the daily watch reports the moment Apple decides, with a reply drafted if they write back.",
    },
    {
      id: "testflight",
      title: "TestFlight bridge",
      status: facts.testflight.publicLinkLive ? "done" : "action",
      detail: facts.testflight.publicLinkLive
        ? `Public link is live for ${facts.testflight.buildLabel}; anyone with the link can install the beta (10,000 tester cap).`
        : "No public TestFlight link yet — testers need individual invites.",
      nextStep: facts.testflight.publicLinkLive ? null : "App Store Connect → TestFlight → external group → enable the public link.",
    },
    {
      id: "quota",
      title: "Supabase quota",
      status: quotaDays <= 7 ? "action" : "waiting",
      detail:
        quotaDays === Number.POSITIVE_INFINITY
          ? "The org is over its plan quota; no restriction date is recorded."
          : quotaDays < 0
            ? `The org is over its plan quota and the restriction date (${facts.quota.restrictionOn}) has passed — check project access today.`
            : `The org is over its plan quota; projects may be restricted from ${facts.quota.restrictionOn} (${quotaDays} day${quotaDays === 1 ? "" : "s"} left). Tonight's batch cut egress (image shrink, storage-image caching); the rest is plan headroom.`,
      nextStep: "Supabase → org billing/usage: raise the plan or cut usage before the date. Admin → Storage shows the biggest files.",
    },
    {
      id: "anthropic-key",
      title: "AI key (translate + Write)",
      status: facts.upstreams.anthropic ? "done" : "action",
      detail: facts.upstreams.anthropic
        ? "ANTHROPIC_API_KEY is set: translate, speech-translate and Write's AI modes can run."
        : "ANTHROPIC_API_KEY is not set in Vercel: translation is down (503s) and Write's AI tones answer “not set up”. The app now degrades quietly instead of hammering the route.",
      nextStep: facts.upstreams.anthropic ? null : "Vercel → nexus-chato → Settings → Environment Variables → ANTHROPIC_API_KEY (Production) → redeploy.",
    },
    {
      id: "cobalt",
      title: "YouTube extraction (cobalt)",
      status: facts.upstreams.cobalt ? "done" : "action",
      detail: facts.upstreams.cobalt
        ? "COBALT_API_URL is set: the Music Bot and MP3 downloader can take YouTube links."
        : "COBALT_API_URL is not set: YouTube links fail honestly in the Music Bot and MP3 downloader; SoundCloud works.",
      nextStep: facts.upstreams.cobalt ? null : "Start cobalt on your Mac (docker compose in the cobalt-mac folder), copy its tunnel URL, set COBALT_API_URL in Vercel.",
    },
    {
      id: "turn",
      title: "TURN credential rotation",
      status: facts.turnEphemeral ? "done" : "waiting",
      detail: facts.turnEphemeral
        ? "Calls mint short-lived TURN credentials from the server; no long-lived credential ships to clients."
        : "Calls still use the long-lived client credential. The app is ready for ephemeral credentials — the remaining steps are server-side (coturn secret + TURN_SECRET).",
      nextStep: facts.turnEphemeral ? null : "See Admin → Health → TURN card for the four exact steps.",
    },
  ];
}

/** Compact "n of m clear" line for the card header. */
export function checklistScore(items: ChecklistItem[]): { done: number; total: number; actions: number } {
  return {
    done: items.filter((i) => i.status === "done").length,
    total: items.length,
    actions: items.filter((i) => i.status === "action").length,
  };
}
