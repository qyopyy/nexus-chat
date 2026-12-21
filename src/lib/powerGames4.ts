/** Nightly 2026-12-21 games — pure logic for Reversi, Word Vault (hangman),
 *  Stack Tower and Flow Connect. No React, no app imports, no audio. */

// ── Reversi (player = black, moves first; bot = white) ─────────────────────
export type Disc = "black" | "white" | null;
export type ReversiBoard = Disc[];
export type ReversiMove = { at: number; flips: number[] };

const REV_DIRS = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1], [0, 1],
  [1, -1], [1, 0], [1, 1],
] as const;

export function reversiStart(): ReversiBoard {
  const b: ReversiBoard = Array(64).fill(null);
  b[27] = "white"; b[28] = "black"; // d4, e4
  b[35] = "black"; b[36] = "white"; // d5, e5
  return b;
}
const opponent = (c: "black" | "white") => (c === "black" ? "white" : "black");

/** Discs that would flip if `color` plays at `at`; empty array = illegal. */
export function reversiFlips(board: ReversiBoard, at: number, color: "black" | "white"): number[] {
  if (at < 0 || at > 63 || board[at]) return [];
  const foe = opponent(color);
  const r0 = Math.floor(at / 8), c0 = at % 8;
  const flips: number[] = [];
  for (const [dr, dc] of REV_DIRS) {
    const line: number[] = [];
    let r = r0 + dr, c = c0 + dc;
    while (r >= 0 && r < 8 && c >= 0 && c < 8 && board[r * 8 + c] === foe) {
      line.push(r * 8 + c);
      r += dr; c += dc;
    }
    if (line.length && r >= 0 && r < 8 && c >= 0 && c < 8 && board[r * 8 + c] === color)
      flips.push(...line);
  }
  return flips;
}
export function reversiMoves(board: ReversiBoard, color: "black" | "white"): ReversiMove[] {
  const moves: ReversiMove[] = [];
  for (let i = 0; i < 64; i++) {
    const flips = reversiFlips(board, i, color);
    if (flips.length) moves.push({ at: i, flips });
  }
  return moves;
}
/** New board after the move, or null when the move is illegal. */
export function reversiApply(board: ReversiBoard, at: number, color: "black" | "white"): ReversiBoard | null {
  const flips = reversiFlips(board, at, color);
  if (!flips.length) return null;
  const next = [...board];
  next[at] = color;
  for (const f of flips) next[f] = color;
  return next;
}
export function reversiCounts(board: ReversiBoard): { black: number; white: number; empty: number } {
  let black = 0, white = 0, empty = 0;
  for (const d of board) (d === "black" ? black++ : d === "white" ? white++ : empty++);
  return { black, white, empty };
}
/** Game ends when neither side can move (board need not be full). */
export function reversiOver(board: ReversiBoard): boolean {
  return reversiMoves(board, "black").length === 0 && reversiMoves(board, "white").length === 0;
}
/** Classic positional weights: corners are gold, squares next to an empty
 *  corner are poison, edges are solid. */
// prettier-ignore
export const REVERSI_WEIGHTS = [
  120, -20,  20,   5,   5,  20, -20, 120,
  -20, -40,  -5,  -5,  -5,  -5, -40, -20,
   20,  -5,  15,   3,   3,  15,  -5,  20,
    5,  -5,   3,   3,   3,   3,  -5,   5,
    5,  -5,   3,   3,   3,   3,  -5,   5,
   20,  -5,  15,   3,   3,  15,  -5,  20,
  -20, -40,  -5,  -5,  -5,  -5, -40, -20,
  120, -20,  20,   5,   5,  20, -20, 120,
];
/** Bot (white): greedy 1-ply — positional weight of the square plus a
 *  per-flip bonus, so it grabs corners and avoids handing them over. */
export function reversiBotMove(board: ReversiBoard, rand: () => number = Math.random): number | null {
  const moves = reversiMoves(board, "white");
  if (!moves.length) return null;
  let best = -Infinity;
  let pool: number[] = [];
  for (const m of moves) {
    const value = REVERSI_WEIGHTS[m.at] + m.flips.length * 4;
    if (value > best + 0.001) { best = value; pool = [m.at]; }
    else if (Math.abs(value - best) <= 0.001) pool.push(m.at);
  }
  return pool[Math.floor(rand() * pool.length) % pool.length];
}
/** Player (black) score: disc difference scaled, plus a win/draw bonus. */
export function reversiScore(board: ReversiBoard): number {
  const { black, white } = reversiCounts(board);
  const diff = black - white;
  if (diff > 0) return 500 + diff * 15;
  if (diff === 0) return 200;
  return Math.max(10, black * 2);
}

// ── Word Vault (hangman) ────────────────────────────────────────────────────
export type HangmanWord = { word: string; category: string; hint: string };
export const HANGMAN_MAX_WRONG = 6;
export const HANGMAN_HINT_COST = 30;

export const HANGMAN_WORDS: HangmanWord[] = [
  { word: "MELODY", category: "Music", hint: "The tune you hum" },
  { word: "RHYTHM", category: "Music", hint: "The pattern of the beat" },
  { word: "CHORUS", category: "Music", hint: "The part everyone sings" },
  { word: "TEMPO", category: "Music", hint: "How fast the song goes" },
  { word: "BEATBOX", category: "Music", hint: "Drums made with your mouth" },
  { word: "HEADPHONES", category: "Gear", hint: "Private listening, over the ears" },
  { word: "PLAYLIST", category: "Music", hint: "A queue of favourite tracks" },
  { word: "ENCORE", category: "Stage", hint: "One more song, demanded loudly" },
  { word: "GUITAR", category: "Instrument", hint: "Six strings, endless solos" },
  { word: "PIANO", category: "Instrument", hint: "Eighty-eight keys" },
  { word: "BASSLINE", category: "Music", hint: "The low end that drives it" },
  { word: "SYNTH", category: "Studio", hint: "Electronic sound machine" },
  { word: "VOCALS", category: "Music", hint: "The singing part" },
  { word: "HARMONY", category: "Music", hint: "Notes that agree with each other" },
  { word: "OCTAVE", category: "Music", hint: "Same note, higher up" },
  { word: "REMIX", category: "Studio", hint: "A track, rebuilt" },
  { word: "SAMPLE", category: "Studio", hint: "A borrowed snippet of sound" },
  { word: "VINYL", category: "Music", hint: "Records that spin" },
  { word: "SPEAKER", category: "Gear", hint: "Where the sound comes out" },
  { word: "CONCERT", category: "Stage", hint: "Live music, big crowd" },
  { word: "FESTIVAL", category: "Stage", hint: "Many stages, one weekend" },
  { word: "BACKSTAGE", category: "Stage", hint: "Behind the curtain" },
  { word: "SOUNDCHECK", category: "Stage", hint: "Testing before the show" },
  { word: "MICROPHONE", category: "Gear", hint: "Sing into it" },
  { word: "AMPLIFIER", category: "Gear", hint: "Makes the guitar loud" },
  { word: "KEYBOARD", category: "Instrument", hint: "Keys you play, not type" },
  { word: "TRUMPET", category: "Instrument", hint: "Brass with three valves" },
  { word: "VIOLIN", category: "Instrument", hint: "Four strings and a bow" },
  { word: "SAXOPHONE", category: "Instrument", hint: "Jazz's golden voice" },
  { word: "TURNTABLE", category: "Gear", hint: "Where records spin" },
  { word: "MIXTAPE", category: "Music", hint: "A hand-picked collection" },
  { word: "ALBUM", category: "Music", hint: "A full-length release" },
  { word: "SETLIST", category: "Stage", hint: "Tonight's song order" },
  { word: "BRIDGE", category: "Music", hint: "The detour before the final chorus" },
  { word: "BUILDUP", category: "Music", hint: "Tension before the drop" },
  { word: "ANTHEM", category: "Music", hint: "A song a whole crowd owns" },
  { word: "BALLAD", category: "Music", hint: "Slow and heartfelt" },
  { word: "FREESTYLE", category: "Music", hint: "Rapping off the top" },
  { word: "LYRICS", category: "Music", hint: "The words of the song" },
  { word: "PRODUCER", category: "Studio", hint: "Shapes the final sound" },
  { word: "STUDIO", category: "Studio", hint: "Where tracks are born" },
  { word: "MASTERING", category: "Studio", hint: "The final polish" },
  { word: "REVERB", category: "Studio", hint: "The sound of a big room" },
  { word: "METRONOME", category: "Studio", hint: "Clicks to keep you in time" },
  { word: "CHORD", category: "Music", hint: "Notes played together" },
  { word: "ARPEGGIO", category: "Music", hint: "A chord, one note at a time" },
  { word: "CRESCENDO", category: "Music", hint: "Gradually getting louder" },
  { word: "FALSETTO", category: "Music", hint: "Singing above your range" },
  { word: "VIBRATO", category: "Music", hint: "A wavering held note" },
  { word: "ORCHESTRA", category: "Stage", hint: "Dozens of players, one conductor" },
  { word: "HEADLINER", category: "Stage", hint: "Top of the bill" },
  { word: "STREAMING", category: "Music", hint: "Music without downloads" },
  { word: "MESSAGE", category: "Chat", hint: "What you just sent" },
  { word: "EMOJI", category: "Chat", hint: "A tiny face that says it all" },
  { word: "STICKER", category: "Chat", hint: "A picture worth a reply" },
  { word: "THREAD", category: "Chat", hint: "Replies hanging off one post" },
  { word: "CHANNEL", category: "Chat", hint: "A room for one topic" },
  { word: "SERVER", category: "Chat", hint: "Home of many channels" },
  { word: "MODERATOR", category: "Chat", hint: "Keeps the chat in line" },
  { word: "USERNAME", category: "Chat", hint: "Your name on the platform" },
  { word: "AVATAR", category: "Chat", hint: "Your profile picture's alter ego" },
  { word: "NOTIFICATION", category: "Chat", hint: "The ping that pulls you back" },
  { word: "TYPING", category: "Chat", hint: "Three dots of suspense" },
  { word: "REACTION", category: "Chat", hint: "Tap to respond without words" },
  { word: "MENTION", category: "Chat", hint: "An @ with your name on it" },
  { word: "HASHTAG", category: "Chat", hint: "A label starting with #" },
  { word: "VOICENOTE", category: "Chat", hint: "Talking instead of typing" },
  { word: "GROUPCHAT", category: "Chat", hint: "Everyone in one conversation" },
  { word: "INBOX", category: "Chat", hint: "Where new messages land" },
  { word: "ARCHIVE", category: "Chat", hint: "Put away, not deleted" },
  { word: "REPLY", category: "Chat", hint: "Answering a message" },
  { word: "MUTED", category: "Chat", hint: "Silenced, for now" },
  { word: "OFFLINE", category: "Chat", hint: "Not connected right now" },
  { word: "STATUS", category: "Chat", hint: "A line about what you're up to" },
  { word: "FOLLOWER", category: "Chat", hint: "Someone watching your posts" },
  { word: "COMMUNITY", category: "Chat", hint: "People gathered around a topic" },
  { word: "NICKNAME", category: "Chat", hint: "What friends call you here" },
  { word: "SETTINGS", category: "Chat", hint: "Where you tweak everything" },
  { word: "DARKMODE", category: "Chat", hint: "Easy on the eyes at night" },
  { word: "WALLPAPER", category: "Chat", hint: "The backdrop behind your chats" },
  { word: "RINGTONE", category: "Chat", hint: "The sound of an incoming call" },
];

export function hangmanWordAt(n: number): HangmanWord {
  const len = HANGMAN_WORDS.length;
  return HANGMAN_WORDS[((Math.floor(n) % len) + len) % len];
}
export function hangmanPick(rand: () => number = Math.random): HangmanWord {
  return HANGMAN_WORDS[Math.floor(rand() * HANGMAN_WORDS.length) % HANGMAN_WORDS.length];
}

export type HangmanState = {
  word: string;
  category: string;
  hint: string;
  guessed: string[]; // uppercase letters, in guess order
  wrong: number;
  hintsUsed: number;
  status: "playing" | "won" | "lost";
};
export function hangmanStart(entry: HangmanWord): HangmanState {
  return { word: entry.word.toUpperCase(), category: entry.category, hint: entry.hint, guessed: [], wrong: 0, hintsUsed: 0, status: "playing" };
}
const hangmanSettle = (s: HangmanState): HangmanState => {
  if ([...s.word].every((ch) => s.guessed.includes(ch))) return { ...s, status: "won" };
  if (s.wrong >= HANGMAN_MAX_WRONG) return { ...s, status: "lost" };
  return s;
};
/** Guess a letter. Repeats, non-letters and finished rounds are no-ops. */
export function hangmanGuess(state: HangmanState, letter: string): HangmanState {
  const ch = letter.toUpperCase();
  if (state.status !== "playing" || !/^[A-Z]$/.test(ch) || state.guessed.includes(ch)) return state;
  const hit = state.word.includes(ch);
  return hangmanSettle({
    ...state,
    guessed: [...state.guessed, ch],
    wrong: state.wrong + (hit ? 0 : 1),
  });
}
/** Reveal one still-hidden letter of the word, at a points cost. No-op when
 *  nothing is left to reveal or the round is over. */
export function hangmanRevealHint(state: HangmanState, rand: () => number = Math.random): HangmanState {
  if (state.status !== "playing") return state;
  const hidden = [...new Set([...state.word].filter((ch) => !state.guessed.includes(ch)))];
  if (!hidden.length) return state;
  const ch = hidden[Math.floor(rand() * hidden.length) % hidden.length];
  return hangmanSettle({ ...state, guessed: [...state.guessed, ch], hintsUsed: state.hintsUsed + 1 });
}
/** Display mask, e.g. ["M","_","L","_","_","Y"]. */
export function hangmanMask(state: HangmanState): string[] {
  return [...state.word].map((ch) => (state.guessed.includes(ch) || state.status === "lost" ? ch : "_"));
}
/** Points for a finished round. Wins pay for length + spare lives + streak,
 *  minus hint costs; a loss still pays a little per revealed letter. */
export function hangmanRoundScore(state: HangmanState, streak: number): number {
  if (state.status === "lost") {
    const revealed = [...state.word].filter((ch) => state.guessed.includes(ch)).length;
    return Math.max(0, revealed * 5 - state.hintsUsed * HANGMAN_HINT_COST);
  }
  if (state.status !== "won") return 0;
  const base = 50 + state.word.length * 10;
  const lives = (HANGMAN_MAX_WRONG - state.wrong) * 15;
  const streakBonus = Math.max(0, streak) * 10;
  return Math.max(10, base + lives + streakBonus - state.hintsUsed * HANGMAN_HINT_COST);
}

// ── Stack Tower ─────────────────────────────────────────────────────────────
/** Field is 100 units wide; a block is {x: left edge, width} in units. */
export const STACKER_FIELD = 100;
export const STACKER_START_WIDTH = 46;
export const STACKER_PERFECT_TOLERANCE = 1.6;
export const STACKER_PERFECT_GROW = 2;
export type StackBlock = { x: number; width: number };

export type StackerDrop = {
  placed: StackBlock | null; // null = missed entirely, tower falls
  perfect: boolean;
  trimmed: number; // units of overhang cut off
};
/** Drop `moving` onto `prev`. Overhang is trimmed; landing within the
 *  tolerance snaps flush and counts as perfect. */
export function stackerDrop(prev: StackBlock, moving: StackBlock): StackerDrop {
  const dx = moving.x - prev.x;
  if (Math.abs(dx) <= STACKER_PERFECT_TOLERANCE + 1e-9)
    return { placed: { x: prev.x, width: moving.width }, perfect: true, trimmed: 0 };
  const left = Math.max(prev.x, moving.x);
  const right = Math.min(prev.x + prev.width, moving.x + moving.width);
  if (right - left <= 0) return { placed: null, perfect: false, trimmed: moving.width };
  return { placed: { x: left, width: right - left }, perfect: false, trimmed: moving.width - (right - left) };
}
/** A perfect drop regrows the block a little, up to the starting width. */
export function stackerGrow(width: number): number {
  return Math.min(STACKER_START_WIDTH, width + STACKER_PERFECT_GROW);
}
/** Slide speed in units/second at a given tower height (blocks placed). */
export function stackerSpeed(height: number): number {
  return Math.min(150, 34 + Math.max(0, height) * 4.5);
}
/** Score from tower height and perfect drops. */
export function stackerScore(height: number, perfects: number): number {
  return Math.max(0, height) * 10 + Math.max(0, perfects) * 25;
}

// ── Flow Connect ────────────────────────────────────────────────────────────
export type FlowLevel = { name: string; size: number; pairs: [number, number][] };
/** Hand-made levels; every one is solvable with the whole board filled
 *  (solution paths are verified in powerGames4.test.mts). */
export const FLOW_LEVELS: FlowLevel[] = [
  { name: "Warm-up", size: 5, pairs: [[0, 7], [3, 18], [10, 12], [14, 17]] },
  { name: "Crossing wires", size: 5, pairs: [[0, 12], [3, 19], [5, 21], [6, 22], [8, 24]] },
  { name: "Switchboard", size: 6, pairs: [[0, 6], [4, 22], [12, 25], [14, 20], [28, 32]] },
  { name: "Patch bay", size: 6, pairs: [[0, 6], [2, 15], [4, 22], [8, 24], [21, 30], [28, 32]] },
  { name: "Mainframe", size: 7, pairs: [[0, 7], [3, 14], [5, 20], [18, 43], [26, 37], [44, 46]] },
  { name: "Overload", size: 7, pairs: [[0, 2], [3, 11], [6, 24], [9, 21], [28, 30], [31, 47], [48, 34]] },
];

/** Paths indexed by colour; each path lists cells from one endpoint along the
 *  drawn route. Empty array = not started. */
export type FlowPaths = number[][];

export function flowStart(level: FlowLevel): FlowPaths {
  return level.pairs.map(() => []);
}
/** Colour whose endpoint sits on `cell`, or -1. */
export function flowEndpointColor(level: FlowLevel, cell: number): number {
  return level.pairs.findIndex(([a, b]) => a === cell || b === cell);
}
/** Colour whose drawn path covers `cell`, or -1. */
export function flowCellColor(paths: FlowPaths, cell: number): number {
  return paths.findIndex((p) => p.includes(cell));
}
const flowAdjacent = (size: number, a: number, b: number) =>
  Math.abs(Math.floor(a / size) - Math.floor(b / size)) + Math.abs((a % size) - (b % size)) === 1;

/** Begin (or resume) drawing colour `color` at `cell`: starting on an
 *  endpoint restarts that colour's path; starting mid-path truncates the
 *  path back to that cell. Returns null when `cell` can't start this colour. */
export function flowBegin(level: FlowLevel, paths: FlowPaths, color: number, cell: number): FlowPaths | null {
  const pair = level.pairs[color];
  if (!pair) return null;
  const next = paths.map((p) => [...p]);
  if (cell === pair[0] || cell === pair[1]) {
    next[color] = [cell];
    return next;
  }
  const at = next[color].indexOf(cell);
  if (at >= 0) {
    next[color] = next[color].slice(0, at + 1);
    return next;
  }
  return null;
}
/** Extend colour `color`'s path into `cell`. Legal when `cell` is next to the
 *  path head and free (or this colour's other endpoint). Stepping back onto
 *  the previous cell backtracks. Returns null when illegal. */
export function flowExtend(level: FlowLevel, paths: FlowPaths, color: number, cell: number): FlowPaths | null {
  const pair = level.pairs[color];
  const path = paths[color];
  if (!pair || !path || !path.length) return null;
  if (cell < 0 || cell >= level.size * level.size) return null;
  const head = path[path.length - 1];
  if (cell === head) return null;
  if (!flowAdjacent(level.size, head, cell)) return null;
  const next = paths.map((p) => [...p]);
  if (path.length >= 2 && cell === path[path.length - 2]) {
    next[color] = path.slice(0, -1); // backtrack
    return next;
  }
  if (path.includes(cell)) return null; // no loops over own path
  const owner = flowCellColor(paths, cell);
  if (owner !== -1 && owner !== color) return null; // another colour's route
  const endpoint = flowEndpointColor(level, cell);
  if (endpoint !== -1 && endpoint !== color) return null; // another colour's dot
  if (endpoint === color && cell === path[0]) return null; // own start dot
  next[color] = [...path, cell];
  return next;
}
export function flowClearColor(paths: FlowPaths, color: number): FlowPaths {
  return paths.map((p, i) => (i === color ? [] : [...p]));
}
/** True when the colour's path joins its two endpoints. */
export function flowConnected(level: FlowLevel, paths: FlowPaths, color: number): boolean {
  const pair = level.pairs[color];
  const path = paths[color];
  if (!pair || !path || path.length < 2) return false;
  const first = path[0], last = path[path.length - 1];
  return (first === pair[0] && last === pair[1]) || (first === pair[1] && last === pair[0]);
}
export function flowCovered(paths: FlowPaths): number {
  return paths.reduce((s, p) => s + p.length, 0);
}
/** Win = every pair connected AND every cell filled. */
export function flowIsWin(level: FlowLevel, paths: FlowPaths): boolean {
  return (
    flowCovered(paths) === level.size * level.size &&
    level.pairs.every((_, i) => flowConnected(level, paths, i))
  );
}
/** Points for clearing a level: bigger boards pay more, extra strokes
 *  (beyond one per colour) cost a little. */
export function flowScore(level: FlowLevel, moves: number): number {
  const base = level.size * level.size * 4 + level.pairs.length * 20;
  const extra = Math.max(0, moves - level.pairs.length);
  return Math.max(25, base - extra * 5);
}
