/**
 * Nightly batch 1.98.0 — pure logic + device-local stores for the
 * non-game features: Paycheck Lab, Energy Cost Lab, AutoMod preset
 * packs, mod note templates, shift handover notes, starred messages,
 * mark-as-unread marks and the profile completion meter. Components
 * own rendering; these own rules and persistence, like earlier
 * nightly batches.
 */

/* ── Paycheck Lab ─────────────────────────────────────────────────────
 * Hourly ↔ salary maths with overtime and pay-period breakdowns.
 * Currency-agnostic: callers format with the user's locale. */

export type PaycheckInput = {
  hourly: number;
  hoursPerWeek: number;
  overtimeHoursPerWeek: number;
  overtimeMultiplier: number; // 1.5 = time-and-a-half
  weeksPerYear: number; // 52 full year, fewer for unpaid leave
  taxPct: number; // flat effective rate estimate, 0..60
};

export type PaycheckResult = {
  weeklyGross: number;
  monthlyGross: number;
  annualGross: number;
  annualNet: number;
  monthlyNet: number;
  effectiveHourly: number; // annual gross / total hours actually worked
  hourlyForAnnual: (annual: number) => number;
};

const clampNum = (v: number, lo: number, hi: number): number => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);

export function paycheckCalc(input: PaycheckInput): PaycheckResult {
  const hourly = clampNum(input.hourly, 0, 100000);
  const base = clampNum(input.hoursPerWeek, 0, 112);
  const ot = clampNum(input.overtimeHoursPerWeek, 0, 112);
  const mult = clampNum(input.overtimeMultiplier, 1, 4);
  const weeks = clampNum(input.weeksPerYear, 1, 52);
  const tax = clampNum(input.taxPct, 0, 60) / 100;
  const weeklyGross = hourly * base + hourly * mult * ot;
  const annualGross = weeklyGross * weeks;
  const annualNet = annualGross * (1 - tax);
  const hoursYear = (base + ot) * weeks;
  return {
    weeklyGross,
    monthlyGross: annualGross / 12,
    annualGross,
    annualNet,
    monthlyNet: annualNet / 12,
    effectiveHourly: hoursYear > 0 ? annualGross / hoursYear : hourly,
    hourlyForAnnual: (annual: number) => (base + ot * mult) * weeks > 0 ? annual / ((base + ot * mult) * weeks) : 0,
  };
}

/* ── Energy Cost Lab ──────────────────────────────────────────────────
 * What an appliance really costs: watts × hours × tariff. */

export type EnergyInput = { watts: number; hoursPerDay: number; daysPerMonth: number; pricePerKwh: number };

export type EnergyResult = { kwhPerDay: number; kwhPerMonth: number; costPerDay: number; costPerMonth: number; costPerYear: number };

export function energyCost(input: EnergyInput): EnergyResult {
  const watts = clampNum(input.watts, 0, 100000);
  const hours = clampNum(input.hoursPerDay, 0, 24);
  const days = clampNum(input.daysPerMonth, 0, 31);
  const price = clampNum(input.pricePerKwh, 0, 100);
  const kwhPerDay = (watts / 1000) * hours;
  const kwhPerMonth = kwhPerDay * days;
  return {
    kwhPerDay,
    kwhPerMonth,
    costPerDay: kwhPerDay * price,
    costPerMonth: kwhPerMonth * price,
    costPerYear: kwhPerMonth * price * 12,
  };
}

export const ENERGY_PRESETS: { name: string; watts: number }[] = [
  { name: "LED bulb", watts: 9 },
  { name: "Phone charger", watts: 15 },
  { name: "Laptop", watts: 65 },
  { name: "Gaming PC", watts: 450 },
  { name: "Fridge", watts: 150 },
  { name: "Washing machine", watts: 500 },
  { name: "Electric oven", watts: 2400 },
  { name: "Space heater", watts: 2000 },
  { name: "Air conditioner", watts: 1200 },
  { name: "Studio monitors (pair)", watts: 80 },
];

/* ── AutoMod preset packs ─────────────────────────────────────────────
 * One-tap starter packs for a server's AutoMod: blocked words and
 * blocked link domains, merged into the existing config (never
 * replacing what the mod already added). */

export type AutomodPack = { id: string; name: string; blurb: string; words: string[]; domains: string[] };

export const AUTOMOD_PACKS: AutomodPack[] = [
  {
    id: "scam",
    name: "Scam & phishing",
    blurb: "Fake giveaways, nitro scams and lookalike login domains.",
    words: ["free nitro", "steam gift", "crypto giveaway", "double your", "claim your prize", "airdrop claim", "wallet connect", "seed phrase"],
    domains: ["dlscord.com", "discord-nitro.ru", "steamcommunilty.com", "nitro-airdrop.com", "free-nitro.com", "discrod.com"],
  },
  {
    id: "spam",
    name: "Spam classics",
    blurb: "The greatest hits of drive-by spam.",
    words: ["buy followers", "cheap followers", "make money fast", "work from home $$$", "hot singles", "crypto signals", "forex signals", "sub4sub"],
    domains: ["bit.ly", "tinyurl.com", "t.co"],
  },
  {
    id: "slurs",
    name: "Slurs & harassment",
    blurb: "A starter blocklist of common slurs and targeted insults.",
    words: ["kys", "kill yourself", "self harm", "doxx", "doxing", "swat", "swatting"],
    domains: [],
  },
];

/** Merge a pack into the current config values; returns new arrays (inputs untouched, caps respected). */
export function mergeAutomodPack(
  cfg: { words: string[]; blockDomains?: string[]; allowDomains?: string[] },
  pack: AutomodPack,
  caps = { words: 200, domains: 200 },
): { words: string[]; domains: string[]; addedWords: number; addedDomains: number } {
  const words = [...cfg.words];
  let addedWords = 0;
  for (const w of pack.words) {
    if (!words.includes(w) && words.length < caps.words) {
      words.push(w);
      addedWords++;
    }
  }
  const domains = [...(cfg.blockDomains ?? [])];
  let addedDomains = 0;
  for (const d of pack.domains) {
    if (!domains.includes(d) && domains.length < caps.domains) {
      domains.push(d);
      addedDomains++;
    }
  }
  return { words, domains, addedWords, addedDomains };
}

/* ── Mod note templates ───────────────────────────────────────────────
 * One-tap starting points for staff notes on a member (Admin → Manage).
 * The note is still written by a human; templates just save typing. */

export const MOD_NOTE_TEMPLATES: { id: string; label: string; text: string }[] = [
  { id: "first-warning", label: "First warning", text: "First warning issued for: . Explained the rule and linked the guidelines." },
  { id: "spam-watch", label: "Spam watch", text: "Flagged for repeated link spam. Watching the account; escalate if it continues." },
  { id: "alt-suspected", label: "Alt suspected", text: "Suspected alt of a banned account. Evidence: . Holding action pending review." },
  { id: "cleared", label: "Checked — cleared", text: "Reports reviewed; content was within the rules. No action taken." },
  { id: "timeout-given", label: "Timeout given", text: "Timed out for: . Duration: . Warned that a repeat may lead to a ban." },
  { id: "good-egg", label: "Positive note", text: "Positive note: helpful member, defused a heated thread on . Keep in mind for community roles." },
];

/* ── Shift handover notes ─────────────────────────────────────────────
 * Free-text notes staff leave for the next shift, shown with the
 * auto-generated shift brief. Device-local like the rest of the staff
 * notes (there is no staff_notes table) and labelled as such in the
 * UI; the Copy handover button includes them in the handover text. */

export type HandoverNote = { id: string; author: string; text: string; at: number };

const HANDOVER_KEY = "nexus:admin:handover-notes";
export const HANDOVER_CAP = 100;

export function parseHandoverNotes(raw: string | null): HandoverNote[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    return v
      .filter((n): n is HandoverNote => !!n && typeof n === "object" && typeof (n as HandoverNote).text === "string" && typeof (n as HandoverNote).at === "number")
      .map((n) => ({ id: String(n.id ?? `${n.at}`), author: String(n.author ?? "Staff"), text: n.text.slice(0, 500), at: n.at }))
      .slice(0, HANDOVER_CAP);
  } catch {
    return [];
  }
}

export function loadHandoverNotes(): HandoverNote[] {
  try {
    return parseHandoverNotes(localStorage.getItem(HANDOVER_KEY));
  } catch {
    return [];
  }
}

export function saveHandoverNotes(notes: readonly HandoverNote[]): void {
  try {
    localStorage.setItem(HANDOVER_KEY, JSON.stringify(notes.slice(0, HANDOVER_CAP)));
  } catch {
    /* private mode — notes just won't persist */
  }
}

export function addHandoverNote(notes: readonly HandoverNote[], note: HandoverNote): HandoverNote[] {
  return [note, ...notes].slice(0, HANDOVER_CAP);
}

export function removeHandoverNote(notes: readonly HandoverNote[], id: string): HandoverNote[] {
  return notes.filter((n) => n.id !== id);
}

/** The notes block appended to the copied shift brief. */
export function handoverNotesText(notes: readonly HandoverNote[]): string {
  if (!notes.length) return "";
  const lines = notes.map((n) => `• ${n.author} (${new Date(n.at).toLocaleString()}): ${n.text}`);
  return `\n\nHandover notes (this device):\n${lines.join("\n")}`;
}

/* ── Starred messages ─────────────────────────────────────────────────
 * A quick favourite star on any message, kept on this device (like
 * pin history). The starred view lives in the chat header; jumping
 * uses the same message-link navigation as Copy link. */

export type StarredMsg = { messageId: string; conversationId: string; author: string; preview: string; at: number };

const STAR_KEY = "nexus:chat:starred";
export const STAR_CAP = 300;

export function parseStarred(raw: string | null): StarredMsg[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    return v
      .filter((s): s is StarredMsg => !!s && typeof s === "object" && typeof (s as StarredMsg).messageId === "string" && typeof (s as StarredMsg).conversationId === "string")
      .slice(0, STAR_CAP);
  } catch {
    return [];
  }
}

export function loadStarred(): StarredMsg[] {
  try {
    return parseStarred(localStorage.getItem(STAR_KEY));
  } catch {
    return [];
  }
}

export function saveStarred(list: readonly StarredMsg[]): void {
  try {
    localStorage.setItem(STAR_KEY, JSON.stringify(list.slice(0, STAR_CAP)));
  } catch {
    /* private mode */
  }
}

export const isStarred = (list: readonly StarredMsg[], messageId: string): boolean => list.some((s) => s.messageId === messageId);

export function toggleStar(list: readonly StarredMsg[], entry: StarredMsg): StarredMsg[] {
  if (isStarred(list, entry.messageId)) return list.filter((s) => s.messageId !== entry.messageId);
  return [entry, ...list].slice(0, STAR_CAP);
}

export const starredInChat = (list: readonly StarredMsg[], conversationId: string): StarredMsg[] => list.filter((s) => s.conversationId === conversationId);

/* ── Mark as unread ───────────────────────────────────────────────────
 * Device-local unread marks: the server read state is untouched (your
 * Seen ticks don't move); the chat list just shows the conversation as
 * unread again on this device until you next open it. */

const UNREAD_KEY = "nexus:chat:unread-marks";

export function loadUnreadMarks(): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(UNREAD_KEY) ?? "[]") as unknown;
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

export function saveUnreadMarks(marks: ReadonlySet<string>): void {
  try {
    localStorage.setItem(UNREAD_KEY, JSON.stringify([...marks].slice(0, 500)));
  } catch {
    /* private mode */
  }
}

/** Apply device marks over the server unread map: a marked chat with no server unread shows 1. */
/** Mark one conversation as unread on this device (persisted). */
export function markUnread(convId: string): void {
  const marks = loadUnreadMarks();
  marks.add(convId);
  saveUnreadMarks(marks);
}

/** Clear one conversation's mark-as-unread mark (persisted). */
export function clearUnreadMark(convId: string): void {
  const marks = loadUnreadMarks();
  if (!marks.delete(convId)) return;
  saveUnreadMarks(marks);
}

export function applyUnreadMarks(server: Record<string, number>, marks: ReadonlySet<string>): Record<string, number> {
  if (!marks.size) return server;
  const out = { ...server };
  for (const id of marks) if (!out[id]) out[id] = 1;
  return out;
}

/* ── Profile completion ───────────────────────────────────────────────
 * A checklist meter for your own profile: what's set, what's missing,
 * and how full the bar is. Pure — the component feeds it profile +
 * appearance facts. */

export type CompletionItem = { id: string; label: string; done: boolean; hint: string };

export type ProfileFacts = {
  displayName: string;
  username: string;
  avatarUrl: string | null;
  bannerSet: boolean;
  bio: string;
  nameStyled: boolean;
  frameSet: boolean;
  geniusSet: boolean;
  showcaseSet: boolean;
  linkSet: boolean;
};

export function profileCompletion(f: ProfileFacts): { pct: number; items: CompletionItem[] } {
  const items: CompletionItem[] = [
    { id: "name", label: "Display name", done: f.displayName.trim().length > 0 && f.displayName !== f.username, hint: "Set a display name that's different from your @username." },
    { id: "avatar", label: "Profile picture", done: !!f.avatarUrl, hint: "Upload a profile picture so people recognise you." },
    { id: "banner", label: "Banner", done: f.bannerSet, hint: "Add a banner picture or a gradient from the banner editor." },
    { id: "bio", label: "Bio", done: f.bio.trim().length >= 10, hint: "Write a bio of at least a sentence." },
    { id: "style", label: "Name style", done: f.nameStyled, hint: "Give your name a colour, gradient or effect." },
    { id: "frame", label: "Avatar frame", done: f.frameSet, hint: "Pick an avatar frame or shape." },
    { id: "genius", label: "Genius page", done: f.geniusSet, hint: "Put a song on your Genius page with synced lyrics." },
    { id: "showcase", label: "Showcase", done: f.showcaseSet, hint: "Add tracks to your profile showcase." },
    { id: "link", label: "Link in bio", done: f.linkSet, hint: "Publish a LinkBio page so fans can find everything in one place." },
  ];
  const done = items.filter((i) => i.done).length;
  return { pct: Math.round((done / items.length) * 100), items };
}
