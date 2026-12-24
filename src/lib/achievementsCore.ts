/** Pure achievement defs (v1.70.0) — no imports, unit-testable. */

export type AchievementSignals = {
  messages: number;
  gameScores: number;
  uploads: number;
  streakDays: number;
  firstCall: boolean;
  serversJoined: number;
  friends: number;
};

export type Achievement = {
  id: string;
  icon: string;
  label: string;
  hint: string;
  source: "server" | "device";
  earned: (s: AchievementSignals) => boolean;
  progress: (s: AchievementSignals) => { now: number; goal: number };
};

const count =
  (pick: (s: AchievementSignals) => number, goal: number) =>
  (s: AchievementSignals) => ({ now: Math.min(pick(s), goal), goal });

export const ACHIEVEMENTS: Achievement[] = [
  { id: "first-steps", icon: "👋", label: "First steps", hint: "Send your first message", source: "server", earned: (s) => s.messages >= 1, progress: count((s) => s.messages, 1) },
  { id: "chatterbox", icon: "💬", label: "Chatterbox", hint: "Send 100 messages", source: "server", earned: (s) => s.messages >= 100, progress: count((s) => s.messages, 100) },
  { id: "voice-on", icon: "🎙️", label: "Voice on", hint: "Finish your first call (this device)", source: "device", earned: (s) => s.firstCall, progress: count((s) => (s.firstCall ? 1 : 0), 1) },
  { id: "week-streak", icon: "🔥", label: "7-day streak", hint: "Open Nexus 7 days in a row (this device)", source: "device", earned: (s) => s.streakDays >= 7, progress: count((s) => s.streakDays, 7) },
  { id: "gamer", icon: "🎮", label: "Player one", hint: "Score in any game", source: "server", earned: (s) => s.gameScores >= 1, progress: count((s) => s.gameScores, 1) },
  { id: "archivist", icon: "🗄️", label: "Archivist", hint: "Upload 10 files to Drive", source: "server", earned: (s) => s.uploads >= 10, progress: count((s) => s.uploads, 10) },
  { id: "social", icon: "🤝", label: "Connector", hint: "Have 5 friends", source: "server", earned: (s) => s.friends >= 5, progress: count((s) => s.friends, 5) },
  { id: "explorer", icon: "🧭", label: "Server explorer", hint: "Join 3 servers", source: "server", earned: (s) => s.serversJoined >= 3, progress: count((s) => s.serversJoined, 3) },
];

export function earnedAchievements(s: AchievementSignals): Achievement[] {
  return ACHIEVEMENTS.filter((a) => a.earned(s));
}
