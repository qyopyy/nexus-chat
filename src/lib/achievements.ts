/**
 * App-wide achievements (v1.70.0) — milestone badges on your profile.
 * Signals are a mix of server counts (messages, game scores, uploads —
 * exact head counts) and device-local facts (first finished call, streak
 * days from activityStreak). The profile section labels which is which;
 * nothing is estimated or invented.
 */

import { supabase } from "./supabase.ts";
import { readActivityStreak, streakNow, dayKey } from "./activityStreak.ts";

export { ACHIEVEMENTS, earnedAchievements, type Achievement, type AchievementSignals } from "./achievementsCore.ts";
import type { AchievementSignals } from "./achievementsCore.ts";

const CALL_KEY = "nexus.achievements.firstCall";

export function markFirstCallDone() {
  try {
    localStorage.setItem(CALL_KEY, "1");
  } catch {
    /* private mode */
  }
}

export function firstCallDone(): boolean {
  try {
    return localStorage.getItem(CALL_KEY) === "1";
  } catch {
    return false;
  }
}

/** Gather signals: exact server head counts + device-local facts. */
export async function gatherSignals(userId: string, opts: { serversJoined: number; friends: number }): Promise<AchievementSignals> {
  const base: AchievementSignals = {
    messages: 0,
    gameScores: 0,
    uploads: 0,
    streakDays: 0,
    firstCall: firstCallDone(),
    serversJoined: opts.serversJoined,
    friends: opts.friends,
  };
  try {
    base.streakDays = streakNow(readActivityStreak(), dayKey(new Date()));
  } catch {
    /* no streak store yet */
  }
  try {
    const [msg, score, files] = await Promise.all([
      supabase.from("messages").select("id", { count: "exact", head: true }).eq("author_id", userId),
      supabase.from("game_scores").select("id", { count: "exact", head: true }).eq("user_id", userId),
      supabase.from("vault_files").select("id", { count: "exact", head: true }).eq("owner_id", userId),
    ]);
    base.messages = msg.count ?? 0;
    base.gameScores = score.count ?? 0;
    base.uploads = files.count ?? 0;
  } catch {
    /* offline — device signals still show */
  }
  return base;
}
