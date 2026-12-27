// 999 Studio (1.110.0) — people and what they publish: a name check before a
// preset goes public, reporting, and blocking. The same block list and the
// same report queue as Nexus Chat (block_user, file_report2), so blocking
// someone here blocks them there, and staff see studio reports with the rest.

import { findBlockedWord, loadBlockedWords } from "./contentFilter.ts";

// ---------------------------------------------------------------------------
// Names other people get to read

/** Never in a public name, on top of the list Nexus staff keep. */
const NEVER = ["porn", "porno", "pornhub", "xxx", "hentai", "nudes", "onlyfans", "rape", "rapist", "kys", "kill yourself", "child porn", "cp"];

/** The word in this name that other people should not be shown, or null. */
export function badName(name: string, staffWords: readonly string[], packs: readonly { words: readonly string[] }[] = []): string | null {
  return findBlockedWord(name, NEVER) ?? findBlockedWord(name, staffWords) ?? packs.reduce<string | null>((hit, p) => hit ?? findBlockedWord(name, p.words), null);
}

export const BAD_NAME = "Other people can see this name, and it has a word that isn’t allowed on Nexus. Change the name and try again.";

/** Throws with something to tell the person when a name can't be shown to others. */
export async function checkPublicName(name: string): Promise<void> {
  const [staff, { AUTOMOD_PACKS }] = await Promise.all([loadBlockedWords(), import("./nightly198.ts")]);
  if (badName(name, staff, AUTOMOD_PACKS)) throw new Error(BAD_NAME);
}

// ---------------------------------------------------------------------------
// Reports

export const REASONS = [
  { id: "harassment", label: "Harassment or bullying" },
  { id: "hate", label: "Hate speech" },
  { id: "nsfw", label: "Sexual content" },
  { id: "violence", label: "Violence or threats" },
  { id: "self_harm", label: "Self-harm or suicide" },
  { id: "spam", label: "Spam or ads" },
  { id: "impersonation", label: "Pretending to be someone" },
  { id: "other", label: "Something else, such as stolen work" },
] as const;
export type Reason = (typeof REASONS)[number]["id"];

/** What a report is about. */
export interface ReportTarget {
  kind: "preset" | "song" | "person";
  /** the preset's or song's id; the person's own for a person */
  ref: string;
  /** what it is called, for whoever reads the report */
  name: string;
  ownerId: string;
  ownerName: string;
}

/** How a report reads to Nexus staff. */
export function reportFields(t: ReportTarget, details: string): { kind: string; ref: string; details: string } {
  const what = t.kind === "person" ? `${t.ownerName} in 999 Studio` : `999 Studio ${t.kind} “${t.name}” by ${t.ownerName}`;
  const said = details.trim();
  return { kind: `daw_${t.kind}`, ref: `${t.kind}:${t.ref}`.slice(0, 500), details: (said ? `${what}. ${said}` : what).slice(0, 1000) };
}

const say = (error: unknown, fallback: string): Error => {
  const e = error as { code?: string; message?: string } | null;
  if (/failed to fetch|load failed|networkerror|fetch failed/i.test(e?.message ?? "")) return new Error("No answer from Nexus. Check your connection and try again.");
  // raised on purpose by the database: written for people
  return new Error(e?.code === "P0001" && e.message ? e.message : fallback);
};

export async function sendReport(t: ReportTarget, reason: Reason, details: string): Promise<void> {
  const { supabase } = await import("./supabase");
  const f = reportFields(t, details);
  const { error } = await supabase.rpc("file_report2", { p_reason: reason, p_details: f.details, p_message: null, p_user: t.ownerId, p_content_kind: f.kind, p_content_ref: f.ref });
  if (error) throw say(error, "The report couldn’t be sent. Try again.");
}

// ---------------------------------------------------------------------------
// Blocking

export interface Blocked {
  id: string;
  name: string;
}

let cache: { userId: string; ids: Set<string> } | null = null;

/** Ids of everyone this account has blocked. Asked once, then kept. When nobody answers, nobody is hidden this time. */
export async function blockedIds(userId: string, force = false): Promise<ReadonlySet<string>> {
  if (!force && cache?.userId === userId) return cache.ids;
  const { supabase } = await import("./supabase");
  const { data, error } = await supabase.from("user_blocks").select("blocked_id").eq("blocker_id", userId).limit(1000);
  if (error) return cache?.userId === userId ? cache.ids : new Set();
  cache = { userId, ids: new Set(((data ?? []) as { blocked_id: string }[]).map((r) => r.blocked_id)) };
  return cache.ids;
}

/** Leave out what blocked people made. */
export const withoutBlocked = <T extends { ownerId: string }>(list: readonly T[], blocked: ReadonlySet<string>): T[] => list.filter((x) => !blocked.has(x.ownerId));

export async function listBlocked(userId: string): Promise<Blocked[]> {
  const { supabase } = await import("./supabase");
  const ids = [...(await blockedIds(userId, true))];
  if (!ids.length) return [];
  const { data, error } = await supabase.from("profiles").select("id,username,display_name").in("id", ids);
  if (error) throw say(error, "Your block list couldn’t be loaded.");
  const names = new Map(((data ?? []) as { id: string; username: string | null; display_name: string | null }[]).map((r) => [r.id, (r.display_name ?? "").trim() || r.username || "Someone"]));
  return ids.map((id) => ({ id, name: names.get(id) ?? "Someone" })).sort((a, b) => a.name.localeCompare(b.name));
}

export async function blockPerson(userId: string, id: string): Promise<void> {
  const { supabase } = await import("./supabase");
  const { error } = await supabase.rpc("block_user", { p_user: id });
  if (error) throw say(error, "That person couldn’t be blocked. Try again.");
  if (cache?.userId === userId) cache.ids.add(id);
  // Neither stays on the other's songs. Best effort: the block itself stands either way, and hides them here.
  const members = () => supabase.from("daw_project_members").delete();
  await Promise.allSettled([members().eq("owner_id", userId).eq("user_id", id), members().eq("owner_id", id).eq("user_id", userId)]);
}

export async function unblockPerson(userId: string, id: string): Promise<void> {
  const { supabase } = await import("./supabase");
  const { error } = await supabase.from("user_blocks").delete().eq("blocker_id", userId).eq("blocked_id", id);
  if (error) throw say(error, "That person couldn’t be unblocked. Try again.");
  if (cache?.userId === userId) cache.ids.delete(id);
}
