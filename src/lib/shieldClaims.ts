// Shield 360 — Claim defense (1.74.0): log claims made AGAINST your own songs,
// track their deadlines, and generate DMCA counter-notices you send yourself.
//
// Pure helpers + the shield_claims row mapping. Nexus does not file
// counter-notices for you and does not talk to the platforms — it prepares
// the document from the evidence Shield already holds (fingerprint record,
// metadata seal, ISRC/UPC, credits) and keeps the deadline in front of you.
// Since 1.74.1 claims persist in the server table public.shield_claims
// (owner-scoped, like takedown_notices) via shieldClaimsServer.ts; the
// device-local copy below is only the pre-switch import source and the
// honest offline fallback — it is never the primary store any more.

export type ClaimStatus = "new" | "counter_sent" | "restored" | "upheld" | "closed";

export type ShieldClaim = {
  id: string;
  /** Shield work id, when the claim is about a protected song */
  workId: string | null;
  workTitle: string;
  workArtist: string;
  isrc: string | null;
  /** platform id — a SHIELD_PLATFORMS id, or "other" */
  platform: string;
  platformLabel: string;
  /** who filed the claim (label, distributor, person, "unknown") */
  claimant: string;
  /** link to your content that was claimed / removed */
  url: string;
  /** ISO date the claim notice arrived */
  receivedAt: string;
  /** what the claim says, in the user's words */
  reason: string;
  status: ClaimStatus;
  /** user-set response deadline (ISO date) — wins over the platform default */
  deadline: string | null;
  note: string;
  createdAt: string;
  updatedAt: string;
};

export const CLAIM_STATUSES: { id: ClaimStatus; label: string }[] = [
  { id: "new", label: "New — needs a response" },
  { id: "counter_sent", label: "Counter-notice sent" },
  { id: "restored", label: "Content restored" },
  { id: "upheld", label: "Claim upheld (against me)" },
  { id: "closed", label: "Closed" },
];

/**
 * Typical response windows, in days from the day the notice arrived. These
 * are orientation only — platforms differ and change their rules; the
 * deadline printed in the notice you received always wins, and a claim lets
 * the user store that exact date instead.
 */
export const RESPONSE_WINDOW_DAYS: Record<string, number> = {
  youtube: 30,
  youtube_music: 30,
  tiktok: 30,
  instagram: 30,
  spotify: 14,
  apple: 14,
  soundcloud: 14,
  deezer: 14,
  tidal: 14,
  amazon: 14,
  snapchat: 14,
};
export const DEFAULT_WINDOW_DAYS = 14;

const dayMs = 86_400_000;
const toDay = (iso: string) => {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
};

/** the date a response should be in by: the user's own deadline if set, else received + platform window */
export function claimDeadline(c: Pick<ShieldClaim, "receivedAt" | "platform" | "deadline">): string | null {
  if (c.deadline) return c.deadline.slice(0, 10);
  const start = toDay(c.receivedAt);
  if (start === null) return null;
  const days = RESPONSE_WINDOW_DAYS[c.platform] ?? DEFAULT_WINDOW_DAYS;
  return new Date(start + days * dayMs).toISOString().slice(0, 10);
}

export type ClaimState = {
  daysLeft: number | null;
  urgency: "done" | "overdue" | "soon" | "ok" | "unknown";
  label: string;
};

export function claimState(c: Pick<ShieldClaim, "receivedAt" | "platform" | "deadline" | "status">, now = Date.now()): ClaimState {
  if (c.status === "restored" || c.status === "upheld" || c.status === "closed") return { daysLeft: null, urgency: "done", label: "Done" };
  const dl = claimDeadline(c);
  const end = dl ? toDay(dl) : null;
  if (end === null) return { daysLeft: null, urgency: "unknown", label: "No date set" };
  const daysLeft = Math.round((end - Math.floor(now / dayMs) * dayMs) / dayMs);
  if (daysLeft < 0) return { daysLeft, urgency: "overdue", label: `Overdue by ${-daysLeft} day${daysLeft === -1 ? "" : "s"}` };
  if (daysLeft === 0) return { daysLeft, urgency: "soon", label: "Respond today" };
  if (daysLeft <= 3) return { daysLeft, urgency: "soon", label: `${daysLeft} day${daysLeft === 1 ? "" : "s"} left` };
  return { daysLeft, urgency: "ok", label: `${daysLeft} days left` };
}

export function summarizeClaims(claims: ShieldClaim[], now = Date.now()) {
  const open = claims.filter((c) => c.status === "new" || c.status === "counter_sent");
  const urgent = open.filter((c) => {
    const s = claimState(c, now);
    return s.urgency === "overdue" || s.urgency === "soon";
  }).length;
  return { total: claims.length, open: open.length, urgent, restored: claims.filter((c) => c.status === "restored").length };
}

// ------------------------------------------------------------------ counter-notice
export type CounterContact = { name: string; email: string; phone: string; address: string; country: string };
export type CounterWork = {
  title: string;
  artist?: string | null;
  isrc?: string | null;
  upc?: string | null;
  /** Shield registration time (ISO) — proof the work was registered before the claim */
  registeredAt?: string | null;
  /** metadata seal, when sealed */
  seal?: string | null;
  sealedAt?: string | null;
};

/**
 * A DMCA §512(g) counter-notification, pre-filled from the claim, the song's
 * Shield record and the user's contact details. The user reviews and sends
 * it to the platform themselves — Nexus never submits it.
 */
export function counterNoticeText(claim: Pick<ShieldClaim, "platformLabel" | "url" | "claimant" | "receivedAt">, work: CounterWork, contact: CounterContact, signature: string, date = new Date()): string {
  const lines: (string | null)[] = [
    `To: ${claim.platformLabel} — Copyright Agent`,
    `Date: ${date.toISOString().slice(0, 10)}`,
    "",
    "COUNTER-NOTIFICATION",
    "(Digital Millennium Copyright Act, 17 U.S.C. § 512(g)(3))",
    "",
    "1. MATERIAL THAT WAS REMOVED OR DISABLED",
    claim.url ? `   Location: ${claim.url}` : "   Location: (see the claim notice)",
    `   Claim reported by: ${claim.claimant || "—"}`,
    `   Claim received: ${claim.receivedAt.slice(0, 10)}`,
    "",
    "2. THE WORK IS MINE",
    `   Title: ${work.title}`,
    work.artist ? `   Artist: ${work.artist}` : null,
    work.isrc ? `   ISRC: ${work.isrc}` : null,
    work.upc ? `   UPC: ${work.upc}` : null,
    work.registeredAt ? `   Registered in Nexus Shield 360 on ${work.registeredAt.slice(0, 10)} — before this claim — with an audio fingerprint and a SHA-256 hash of the original file on record.` : null,
    work.seal ? `   Metadata seal: ${work.seal}${work.sealedAt ? ` (sealed ${work.sealedAt.slice(0, 10)})` : ""}` : null,
    "",
    "3. STATEMENTS",
    "   I swear, under penalty of perjury, that I have a good faith belief that the material was removed or disabled as a result of a mistake or misidentification of the material to be removed or disabled. I am the rights holder of the recording identified above (or authorised to act for them), and the material is my own work / used with my authorisation.",
    "   I consent to the jurisdiction of the Federal District Court for the judicial district in which my address is located (or, if my address is outside the United States, for any judicial district in which the service provider may be found), and I will accept service of process from the person who provided the original notification or an agent of that person.",
    "",
    "4. CONTACT INFORMATION",
    `   Name: ${contact.name}`,
    `   Address: ${contact.address}, ${contact.country}`,
    `   Phone: ${contact.phone}`,
    `   Email: ${contact.email}`,
    "",
    `Signature: /${signature}/`,
    contact.name,
  ];
  return lines.filter((l): l is string => l !== null).join("\n");
}

export function counterProblems(claim: Pick<ShieldClaim, "url">, contact: CounterContact, signature: string): string[] {
  const p: string[] = [];
  if (!claim.url.trim()) p.push("Link to your removed / claimed content");
  if (!contact.name.trim()) p.push("Your full name");
  if (!/^\S+@\S+\.\S+$/.test(contact.email.trim())) p.push("Your email");
  if (!contact.phone.trim()) p.push("Phone number");
  if (!contact.address.trim()) p.push("Postal address");
  if (!contact.country.trim()) p.push("Country");
  if (!signature.trim() || signature.trim().toLowerCase() !== contact.name.trim().toLowerCase()) p.push("Signature (type your full name exactly)");
  return p;
}

// ------------------------------------------------------------------ server rows (public.shield_claims)
/** A row of public.shield_claims, as PostgREST returns / accepts it. */
export type ShieldClaimRow = {
  id: string;
  owner_id: string;
  shield_work: string | null;
  work_title: string;
  work_artist: string | null;
  isrc: string | null;
  platform: string;
  platform_label: string;
  claimant: string;
  url: string;
  received_at: string;
  reason: string;
  status: ClaimStatus;
  deadline: string | null;
  note: string;
  created_at: string;
  updated_at: string;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: string | null | undefined): s is string => typeof s === "string" && UUID_RE.test(s);

const clamp = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s);
const ISRC_RE = /^[A-Z]{2}[A-Z0-9]{3}[0-9]{7}$/;

/**
 * Normalise an ISRC to the shape the table's check constraint accepts
 * (uppercase, separators stripped). Returns null when the value cannot be a
 * valid ISRC at all — the claim itself is still stored, just without it.
 */
export function normalizeIsrc(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const v = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return ISRC_RE.test(v) ? v : null;
}

/**
 * Client claim → shield_claims row (insert shape). Field lengths are clamped
 * to the table's check constraints so a long paste can never fail the write;
 * a non-uuid id is left out so the database generates one.
 */
export function claimToRow(c: ShieldClaim, ownerId: string): Partial<ShieldClaimRow> & { owner_id: string } {
  return {
    ...(isUuid(c.id) ? { id: c.id } : {}),
    owner_id: ownerId,
    shield_work: isUuid(c.workId) ? c.workId : null,
    work_title: clamp(c.workTitle.trim() || "Untitled claim", 300),
    work_artist: c.workArtist?.trim() ? clamp(c.workArtist.trim(), 300) : null,
    isrc: normalizeIsrc(c.isrc),
    platform: clamp(c.platform || "other", 40),
    platform_label: clamp(c.platformLabel || c.platform || "Other platform", 80),
    claimant: clamp(c.claimant ?? "", 300),
    url: clamp(c.url ?? "", 1000),
    received_at: (c.receivedAt || new Date().toISOString().slice(0, 10)).slice(0, 10),
    reason: clamp(c.reason ?? "", 2000),
    status: c.status,
    deadline: c.deadline ? c.deadline.slice(0, 10) : null,
    note: clamp(c.note ?? "", 2000),
    created_at: c.createdAt,
    updated_at: c.updatedAt,
  };
}

/** The mutable columns of a claim, for UPDATE — never id / owner / created_at. */
export function claimPatch(c: ShieldClaim): Partial<ShieldClaimRow> {
  const { id: _id, owner_id: _ownerId, created_at: _createdAt, ...rest } = claimToRow(c, "");
  return rest;
}

/** shield_claims row → client claim. */
export function rowToClaim(r: ShieldClaimRow): ShieldClaim {
  return {
    id: r.id,
    workId: r.shield_work ?? null,
    workTitle: r.work_title,
    workArtist: r.work_artist ?? "",
    isrc: r.isrc ?? null,
    platform: r.platform,
    platformLabel: r.platform_label,
    claimant: r.claimant ?? "",
    url: r.url ?? "",
    receivedAt: (r.received_at ?? "").slice(0, 10),
    reason: r.reason ?? "",
    status: r.status,
    deadline: r.deadline ? r.deadline.slice(0, 10) : null,
    note: r.note ?? "",
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

/**
 * Which device-local claims still need uploading: any whose id is not already
 * on the server. Ids are preserved on insert, so a claim uploaded by an
 * earlier (possibly interrupted) import is recognised and never duplicated.
 */
export function planClaimImport(local: ShieldClaim[], serverIds: ReadonlySet<string>): { toUpload: ShieldClaim[]; alreadyThere: number } {
  const toUpload = local.filter((c) => !serverIds.has(c.id));
  return { toUpload, alreadyThere: local.length - toUpload.length };
}

// ------------------------------------------------------------------ storage (device-local: import source + offline fallback)
const KEY = "nexus:shield-claims:v1";
const IMPORTED_KEY = "nexus:shield-claims:imported:v1";

/** True once the one-time device-local → server import has completed. */
export function claimsImported(): boolean {
  try {
    return localStorage.getItem(IMPORTED_KEY) === "1";
  } catch {
    return false;
  }
}

/** Mark the import done and drop the local copy so it can never re-import. */
export function markClaimsImported() {
  try {
    localStorage.setItem(IMPORTED_KEY, "1");
    localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable */
  }
}

export function loadClaims(): ShieldClaim[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as ShieldClaim[];
    return Array.isArray(list) ? list.filter((c) => c && typeof c.id === "string") : [];
  } catch {
    return [];
  }
}

export function saveClaims(list: ShieldClaim[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 200)));
  } catch {
    /* storage unavailable */
  }
}

export function newClaim(patch: Partial<ShieldClaim> = {}): ShieldClaim {
  const now = new Date().toISOString();
  return {
    id: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `c${Date.now().toString(36)}`,
    workId: null,
    workTitle: "",
    workArtist: "",
    isrc: null,
    platform: "youtube",
    platformLabel: "YouTube",
    claimant: "",
    url: "",
    receivedAt: now.slice(0, 10),
    reason: "",
    status: "new",
    deadline: null,
    note: "",
    createdAt: now,
    updatedAt: now,
    ...patch,
  };
}
