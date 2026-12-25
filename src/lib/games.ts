"use client";

import { supabase } from "./supabase";
import { useApp } from "@/store/app";
import { loadProfiles } from "./data";

export type GameId =
  | "streets"
  | "blocks"
  | "snake"
  | "2048"
  | "beatbird"
  | "geo"
  | "swing"
  | "four"
  | "bay"
  | "flappy"
  | "pinball"
  | "bricks"
  | "pong"
  | "memory"
  | "tictactoe"
  | "reaction"
  | "whack"
  | "runner"
  | "mines"
  | "orbit"
  | "drift"
  | "classicstrike"
  | "globalstrike"
  | "beat"
  | "heroes"
  | "riftforge"
  | "harbor"
  | "yard"
  | "pier"
  | "southpark"
  | "sudoku"
  | "wordforge"
  | "gems"
  | "echo"
  | "lander"
  | "defense"
  | "bubbles"
  | "checkers"
  | "circuit"
  | "reversi"
  | "hangman"
  | "stacker"
  | "flowlink"
  | "snowball"
  | "wordgrid"
  | "picross"
  | "flood"
  | "typerush"
  | "sokoban"
  | "slidepuzzle"
  | "codebreaker"
  | "hanoi"
  | "lightsout"
  | "pegsolo"
  | "colorlines"
  | "dicey"
  | "battleship"
  | "kakuro"
  | "archery"
  | "dominoes"
  | "blackjack"
  | "wordladder"
  | "wordsearch"
  | "crossword"
  | "lowseason";
export type Row = { user_id: string; best: number; at: string };

/** Solo arcade titles that track scores via submitScore / GameScreen (not room multiplayer). */
export const SOLO_SCORE_GAMES = [
  "orbit",
  "drift",
  "runner",
  "whack",
  "reaction",
  "tictactoe",
  "mines",
  "pinball",
  "bricks",
  "pong",
  "memory",
  "swing",
  "blocks",
  "beatbird",
  "snake",
  "2048",
  "sudoku",
  "wordforge",
  "gems",
  "echo",
  "lander",
  "defense",
  "bubbles",
  "checkers",
  "circuit",
  "reversi",
  "hangman",
  "stacker",
  "flowlink",
  "snowball",
  "wordgrid",
  "picross",
  "flood",
  "typerush",
  "sokoban",
  "slidepuzzle",
  "codebreaker",
  "hanoi",
  "lightsout",
  "pegsolo",
  "colorlines",
  "dicey",
  "battleship",
  "kakuro",
  "archery",
  "dominoes",
  "blackjack",
  "wordladder",
  "wordsearch",
  "crossword",
] as const satisfies readonly GameId[];

export type SoloScoreGame = (typeof SOLO_SCORE_GAMES)[number];

export function isSoloScoreGame(g: string): g is SoloScoreGame {
  return (SOLO_SCORE_GAMES as readonly string[]).includes(g);
}

export const SOLO_GAME_META: Record<SoloScoreGame, { name: string; emoji: string; bg: string }> = {
  orbit: { name: "Orbit Strike", emoji: "🚀", bg: "linear-gradient(135deg,#0ea5e9,#312e81 55%,#020617)" },
  drift: { name: "Drift Rush", emoji: "🏎️", bg: "linear-gradient(135deg,#22c55a,#0f172a)" },
  runner: { name: "Neon Runner", emoji: "🏃", bg: "linear-gradient(135deg,#ff2bd6,#0b0b2a)" },
  whack: { name: "Whack Dash", emoji: "🐹", bg: "linear-gradient(135deg,#facc15,#5c0b3a)" },
  reaction: { name: "Reaction Rush", emoji: "⚡", bg: "linear-gradient(135deg,#22c55e,#0b2a1a)" },
  tictactoe: { name: "Tic Tac Toe", emoji: "⭕", bg: "linear-gradient(135deg,#60a5fa,#1e3a5f)" },
  mines: { name: "Mini Mines", emoji: "💣", bg: "linear-gradient(135deg,#64748b,#0f172a)" },
  pinball: { name: "Sky Pinball", emoji: "🌀", bg: "linear-gradient(135deg,#7c3aed,#0b1a5c)" },
  bricks: { name: "Brick Bash", emoji: "🧱", bg: "linear-gradient(135deg,#ef4444,#7c2d12)" },
  pong: { name: "Pong Duel", emoji: "🏓", bg: "linear-gradient(135deg,#38bdf8,#f472b6)" },
  memory: { name: "Memory Flip", emoji: "🃏", bg: "linear-gradient(135deg,#a855f7,#1e293b)" },
  swing: { name: "Web Swing", emoji: "🕸️", bg: "linear-gradient(135deg,#8b5cff,#ff2bd6)" },
  blocks: { name: "Neon Blocks", emoji: "🧱", bg: "linear-gradient(135deg,#00e5ff,#0b1a5c)" },
  beatbird: { name: "Beat Bird", emoji: "🐦", bg: "linear-gradient(135deg,#ffd400,#5c0b3a)" },
  snake: { name: "Snake", emoji: "🐍", bg: "linear-gradient(135deg,#00ff9c,#0b3a2a)" },
  "2048": { name: "2048", emoji: "🔢", bg: "linear-gradient(135deg,#ff9f2b,#5c2b0b)" },
  sudoku: { name: "Sudoku", emoji: "🧩", bg: "linear-gradient(135deg,#0ea5e9,#172554)" },
  wordforge: { name: "Word Forge", emoji: "🔨", bg: "linear-gradient(135deg,#f59e0b,#451a03)" },
  gems: { name: "Gem Cascade", emoji: "💎", bg: "linear-gradient(135deg,#db2777,#2e1065)" },
  echo: { name: "Echo Pads", emoji: "🎛️", bg: "linear-gradient(135deg,#22c55e,#111827)" },
  lander: { name: "Lunar Lander", emoji: "🚀", bg: "linear-gradient(135deg,#334155,#020617)" },
  defense: { name: "Nexus Defense", emoji: "🏰", bg: "linear-gradient(135deg,#14532d,#0b1220)" },
  bubbles: { name: "Bubble Pop", emoji: "🫧", bg: "linear-gradient(135deg,#0369a1,#1e1b4b)" },
  checkers: { name: "Checkers", emoji: "🔴", bg: "linear-gradient(135deg,#881337,#1c1917)" },
  circuit: { name: "Nexus Circuit", emoji: "⚡", bg: "linear-gradient(135deg,#b45309,#111827)" },
  sokoban: { name: "Nexus Sokoban", emoji: "📦", bg: "linear-gradient(135deg,#b45309,#451a03)" },
  slidepuzzle: { name: "Slide Puzzle", emoji: "🔢", bg: "linear-gradient(135deg,#0369a1,#1e1b4b)" },
  codebreaker: { name: "Code Breaker", emoji: "🔐", bg: "linear-gradient(135deg,#7c3aed,#111827)" },
  hanoi: { name: "Tower of Hanoi", emoji: "🗼", bg: "linear-gradient(135deg,#0f766e,#134e4a)" },
  lightsout: { name: "Lights Out", emoji: "💡", bg: "linear-gradient(135deg,#facc15,#3b0764)" },
  pegsolo: { name: "Peg Solitaire", emoji: "🪵", bg: "linear-gradient(135deg,#92400e,#1c1917)" },
  colorlines: { name: "Color Lines", emoji: "🔴", bg: "linear-gradient(135deg,#0ea5e9,#831843)" },
  dicey: { name: "Dice Poker", emoji: "🎲", bg: "linear-gradient(135deg,#16a34a,#052e16)" },
  battleship: { name: "Battleship", emoji: "🚢", bg: "linear-gradient(135deg,#0ea5e9,#172554)" },
  kakuro: { name: "Kakuro", emoji: "➕", bg: "linear-gradient(135deg,#f59e0b,#451a03)" },
  archery: { name: "Archery", emoji: "🏹", bg: "linear-gradient(135deg,#dc2626,#7f1d1d)" },
  dominoes: { name: "Dominoes", emoji: "🁢", bg: "linear-gradient(135deg,#e7e5e4,#44403c)" },
  blackjack: { name: "Blackjack", emoji: "🃏", bg: "linear-gradient(135deg,#166534,#052e16)" },
  wordladder: { name: "Word Ladder", emoji: "🪜", bg: "linear-gradient(135deg,#0ea5e9,#1e3a5f)" },
  wordsearch: { name: "Word Search", emoji: "🔍", bg: "linear-gradient(135deg,#7c3aed,#1e1b4b)" },
  crossword: { name: "Mini Crossword", emoji: "✏️", bg: "linear-gradient(135deg,#f59e0b,#451a03)" },
  reversi: { name: "Reversi", emoji: "⚫", bg: "linear-gradient(135deg,#166534,#052e16)" },
  hangman: { name: "Word Vault", emoji: "🔤", bg: "linear-gradient(135deg,#7c2d12,#1c1917)" },
  stacker: { name: "Stack Tower", emoji: "🏗️", bg: "linear-gradient(135deg,#0e7490,#164e63)" },
  flowlink: { name: "Flow Connect", emoji: "🌈", bg: "linear-gradient(135deg,#be185d,#312e81)" },
  snowball: { name: "Snowball Fight", emoji: "⛄", bg: "linear-gradient(135deg,#38bdf8,#172554)" },
  wordgrid: { name: "Word Grid", emoji: "🟩", bg: "linear-gradient(135deg,#23a55a,#052e16)" },
  picross: { name: "Pixel Logic", emoji: "🖼️", bg: "linear-gradient(135deg,#6366f1,#1e1b4b)" },
  flood: { name: "Color Flood", emoji: "🌊", bg: "linear-gradient(135deg,#06b6d4,#3b0764)" },
  typerush: { name: "Type Rush", emoji: "⌨️", bg: "linear-gradient(135deg,#f97316,#431407)" },
};

export async function submitScore(game: GameId, score: number) {
  const me = useApp.getState().userId;
  if (!me || score <= 0) return;
  // newer game ids may not be in the live check constraint yet — local best still works
  await supabase.from("game_scores").insert({ user_id: me, game, score: Math.floor(score) });
}

export async function leaderboard(game: GameId): Promise<Row[]> {
  const { data } = await supabase.rpc("game_leaderboard", { p_game: game, p_limit: 20 });
  const rows = (data ?? []) as Row[];
  void loadProfiles(rows.map((r) => r.user_id));
  return rows;
}

/** Monday 00:00 local of the current week, as epoch ms. */
export function startOfWeekMs(now = Date.now()): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  const dow = (d.getDay() + 6) % 7; // Monday = 0
  return d.getTime() - dow * 86_400_000;
}

/**
 * Friends weekly leaderboard (v1.66.0): best score per person THIS week,
 * for me + my accepted friends only, read straight from game_scores (the
 * global board stays the all-time RPC above). Fails soft to an empty list.
 */
export async function friendsWeeklyLeaderboard(game: GameId): Promise<Row[]> {
  const { friendIds } = await import("./data");
  const meId = useApp.getState().userId;
  const ids = [...new Set([meId, ...friendIds()].filter((x): x is string => !!x))];
  if (!ids.length) return [];
  const since = new Date(startOfWeekMs()).toISOString();
  const { data, error } = await supabase
    .from("game_scores")
    .select("user_id, score, created_at")
    .eq("game", game)
    .in("user_id", ids)
    .gte("created_at", since)
    .order("score", { ascending: false })
    .limit(200);
  if (error || !data) return [];
  const best = new Map<string, Row>();
  for (const r of data as { user_id: string; score: number; created_at: string }[]) {
    if (!best.has(r.user_id)) best.set(r.user_id, { user_id: r.user_id, best: r.score, at: r.created_at });
  }
  const rows = [...best.values()].sort((a, b) => b.best - a.best).slice(0, 20);
  void loadProfiles(rows.map((r) => r.user_id));
  return rows;
}

const KEY = (g: GameId) => `nexus:best:${g}`;
export function localBest(g: GameId) {
  try {
    return Number(localStorage.getItem(KEY(g)) ?? 0) || 0;
  } catch {
    return 0;
  }
}
export function saveLocalBest(g: GameId, s: number) {
  try {
    if (s > localBest(g)) localStorage.setItem(KEY(g), String(Math.floor(s)));
  } catch {
    /* private mode */
  }
}
