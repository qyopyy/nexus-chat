"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ExternalLink, Gamepad2, Maximize, Minimize, Play, Search, Star, Swords, Trophy } from "lucide-react";
import { useApp } from "@/store/app";
import { friendsWeeklyLeaderboard, isSoloScoreGame, leaderboard, localBest, saveLocalBest, submitScore, type GameId, type Row, type SoloScoreGame } from "@/lib/games";
import { resolveScoreChallenge } from "@/lib/scoreChallenges";
import { cn } from "@/lib/utils";
import LanguagePicker from "@/components/LanguagePicker";
import Avatar from "@/components/ui/Avatar";
import EmptyState from "@/components/ui/EmptyState";
import NameTag from "@/components/ui/NameTag";
import StreetsLauncher from "./streets/StreetsLauncher";
import SouthParkNexus from "./southpark/SouthParkNexus";
import { useGames } from "@/store/games";
import { dayKeyOf, loadPlayStreaks, playStreakNow, recordGamePlay, type PlayStreakMap } from "@/lib/megaTools";
import { ScoreChallengeSheet } from "./ScoreChallenge";
import Blocks from "./Blocks";
import Snake from "./Snake";
import G2048 from "./G2048";
import BeatBird from "./BeatBird";
import WebSwing from "./WebSwing";
import GeoGuess from "./GeoGuess";
import FourInRow from "./FourInRow";
import LowSeason from "./lowseason/LowSeason";
import SunsetBay from "./bay/SunsetBay";
import BeatBattle from "./beat/BeatBattle";
import Heroes from "./heroes/Heroes";
import Riftforge from "./riftforge/Riftforge";
import PalmHarbor from "./harbor/PalmHarbor";
import { PierWatch, Yardline } from "./fps/LaneFps";
import FlappyHappy from "./flappy/FlappyHappy";
import Pinball from "./Pinball";
import BrickBash from "./BrickBash";
import PongDuel from "./PongDuel";
import MemoryFlip from "./MemoryFlip";
import TicTacToe from "./TicTacToe";
import Reaction from "./Reaction";
import Whack from "./Whack";
import Runner from "./Runner";
import Mines from "./Mines";
import OrbitStrike from "./OrbitStrike";
import DriftRush from "./DriftRush";
import ClassicStrikeLauncher from "./classicstrike/ClassicStrikeLauncher";
import IdleGameView from "./idle/IdleGameView";
import { EchoPadsGame, GemCascadeGame, LunarLanderGame, SudokuGame, WordForgeGame } from "./power/PowerGames";
import { BubblePopGame, TowerDefenseGame } from "./power/PowerGames2";
import { CheckersGame, CircuitGame } from "./power/PowerGames3";
import { FlowLinkGame, HangmanGame, ReversiGame, StackerGame } from "./power/PowerGames4";
import { ColorFloodGame, PicrossGame, TypeRushGame, WordGridGame } from "./power/PowerGames5";
import { CodeBreakerGame, HanoiGame, SlidePuzzleGame, SokobanGame } from "./power/PowerGames6";
import { ColorLinesGame, DicePokerGame, LightsOutGame, PegSolitaireGame } from "./power/PowerGames7";
import { ArcheryGame, BattleshipGame, DominoesGame, KakuroGame } from "./power/PowerGames8";
import { BlackjackGame, MiniCrosswordGame, WordLadderGame, WordSearchGame } from "./power/PowerGames9";
import { challengeFor, challengeStreak, markPlayed, playedToday } from "@/lib/dailyChallenge";
import SnowballFight from "./SnowballFight";
import { filterGames, pushRecent, sortGames, toggleFavorite, type GameSortMode } from "@/lib/gamesHub";
import { SIM_GAMES } from "./idle/registry";

const GAMES: { id: GameId; name: string; tag: string; desc: string; bg: string; emoji: string; C: typeof Blocks | null; isNew?: boolean }[] = [
  {
    id: "riftforge",
    name: "Riftforge",
    tag: "Lane battle · forge world · phone and PC",
    desc: "Hold a lane with four powers, then mine and build. Skins, and an admin panel for Nexus staff. Original game.",
    bg: "linear-gradient(135deg,#5eead4,#4c1d95 55%,#070b14)",
    emoji: "⚔️",
    C: null,
    isNew: true,
  },
  {
    id: "harbor",
    name: "Palm Harbor",
    tag: "Open city · cars · party",
    desc: "Walk and drive an original coastal city. House, garage, a full map, and friends from a Nexus Party.",
    bg: "linear-gradient(135deg,#0e7490,#14532d 50%,#9a3412)",
    emoji: "🌴",
    C: null,
    isNew: true,
  },
  {
    id: "yard",
    name: "Yardline",
    tag: "First person",
    desc: "A short original first-person lane. Turn, move, and clear the markers.",
    bg: "linear-gradient(135deg,#334155,#0f172a)",
    emoji: "🎯",
    C: null,
    isNew: true,
  },
  {
    id: "pier",
    name: "Pier Watch",
    tag: "First person",
    desc: "Another original first-person lane, set on a pier.",
    bg: "linear-gradient(135deg,#0369a1,#0f172a)",
    emoji: "🌊",
    C: null,
    isNew: true,
  },
  {
    id: "globalstrike",
    name: "Global Strike",
    tag: "CS:GO-style · HQ 3D engine · mobile",
    desc: "CS:GO-flavored bomb defuse with a new high-quality Three.js arena — SMGs, Galil/FAMAS, AUG, SSG, Zeus, phone stick + FIRE pads.",
    bg: "linear-gradient(135deg,#0ea5e9,#0f172a 50%,#ea580c)",
    emoji: "🌐",
    C: null,
    isNew: true,
  },
  {
    id: "classicstrike",
    name: "Classic Strike",
    tag: "CS 1.6-style · multiplayer",
    desc: "Browser FPS homage — buy menu, economy, bombsites, bots or live peers, AWP & AK. Dust-style map. Fan recreation (not Valve).",
    bg: "linear-gradient(135deg,#4d7c0f,#1c1917 55%,#b45309)",
    emoji: "🔫",
    C: null,
    isNew: true,
  },
  { id: "beat", name: "Beat Battle", tag: "Rhythm battle · your mod", desc: "Hit the arrows on the beat in a sing-off — your mod's song “Sippin” with its original chart. Downscroll, botplay, import your own Psych charts.", bg: "radial-gradient(ellipse at 80% 20%,#aa00ff,#2a0b4a 55%,#0b0618)", emoji: "🎤", C: null, isNew: true },
  { id: "heroes", name: "Cul-de-Sac Heroes", tag: "Co-op tactics · 1–4 players", desc: "Turn-based neighborhood defense — pick a kid hero, move, strike, heal and unleash ultimates against 5 waves and a Mega Mower boss. Solo squad or live co-op with friends.", bg: "linear-gradient(135deg,#7c5cff,#0d1424 60%,#ff8a3d)", emoji: "🦸", C: null, isNew: true },
  { id: "streets", name: "Neon Streets", tag: "Open-city driving", desc: "Open-world island city. Jobs, cash, cops — and play live with friends using an invite code.", bg: "linear-gradient(135deg,#ff2bd6,#2b0b5c)", emoji: "🚗", C: null },
  { id: "southpark", name: "Fractured Stick", tag: "Open world · Nexus room", desc: "South Park fan RPG. Make your New Kid, share an invite code, send a friend request, and use the room chat and microphone.", bg: "linear-gradient(135deg,#7e22ce,#0b1220)", emoji: "👑", C: null },
  { id: "bay", name: "Sunset Bay", tag: "3D open world · 80s neon", desc: "Drive a neon coastal city in 3D — drifts, stunt jumps, hidden tapes and a ranked checkpoint rush.", bg: "linear-gradient(180deg,#2b1055,#ff4f9a 70%,#ffb347)", emoji: "🌴", C: null },
  { id: "geo", name: "GeoGuess", tag: "Real places · multiplayer", desc: "Real photos from around the world — pin where you think you are.", bg: "linear-gradient(135deg,#00c96b,#0b2a5c)", emoji: "🌍", C: null },
  { id: "flappy", name: "Flappy Happy", tag: "Arcade · room code", desc: "Tap to fly through pipes. Race friends in a room: night sky, wide gaps, float, gusts, swaying pipes, and a score to reach.", bg: "linear-gradient(135deg,#0ea5e9,#1e293b)", emoji: "🐤", C: null },
  { id: "sudoku", name: "Sudoku", tag: "Puzzle · unique solutions", desc: "Fresh generated Sudoku with a unique solution. Easy, medium and hard — three mistakes ends the run, faster solves score more.", bg: "linear-gradient(135deg,#0ea5e9,#172554)", emoji: "🧩", C: SudokuGame, isNew: true },
  { id: "wordforge", name: "Word Forge", tag: "Word game · 90 seconds", desc: "Forge as many words as you can from a 10-letter rack. Longer words and rare letters score big.", bg: "linear-gradient(135deg,#f59e0b,#451a03)", emoji: "🔨", C: WordForgeGame, isNew: true },
  { id: "gems", name: "Gem Cascade", tag: "Match-3 · 25 moves", desc: "Swap gems, chain cascades and smash the 2,500 target before your moves run out.", bg: "linear-gradient(135deg,#db2777,#2e1065)", emoji: "💎", C: GemCascadeGame, isNew: true },
  { id: "echo", name: "Echo Pads", tag: "Memory · sequence", desc: "Watch the pads light up and repeat the growing sequence. One wrong pad ends the run. Sound optional.", bg: "linear-gradient(135deg,#22c55e,#111827)", emoji: "🎛️", C: EchoPadsGame, isNew: true },
  { id: "lander", name: "Lunar Lander", tag: "Physics · land the pad", desc: "Real thrust, tilt and fuel. Touch down gently on the green pad — soft landings with fuel to spare score most.", bg: "linear-gradient(135deg,#334155,#020617)", emoji: "🚀", C: LunarLanderGame, isNew: true },
  { id: "defense", name: "Nexus Defense", tag: "Tower defense · waves", desc: "Build Blaster, Frost and Cannon towers beside the path and hold the base through scaling waves. Earn gold, protect 10 lives.", bg: "linear-gradient(135deg,#14532d,#0b1220)", emoji: "🏰", C: TowerDefenseGame, isNew: true },
  { id: "bubbles", name: "Bubble Pop", tag: "Aim & pop · clusters", desc: "Aim, bounce off walls and pop clusters of 3+. Dropped floaters score double — but a new row pushes down every 6 shots.", bg: "linear-gradient(135deg,#0369a1,#1e1b4b)", emoji: "🫧", C: BubblePopGame, isNew: true },
  { id: "checkers", name: "Checkers", tag: "Board game · vs bot", desc: "Classic checkers against a 2-ply bot. Captures are forced, kings rule the board — win with pieces to spare for a bigger score.", bg: "linear-gradient(135deg,#881337,#1c1917)", emoji: "🔴", C: CheckersGame, isNew: true },
  { id: "circuit", name: "Nexus Circuit", tag: "Puzzle · 5 levels", desc: "Flip nodes and their neighbours to kill every light. Five levels from warm-up to mainframe, par scoring on every board.", bg: "linear-gradient(135deg,#b45309,#111827)", emoji: "⚡", C: CircuitGame, isNew: true },
  { id: "reversi", name: "Reversi", tag: "Board game · vs bot", desc: "Flip the board your colour against a positional bot. Corners are king — legal moves are highlighted, passes handled for you.", bg: "linear-gradient(135deg,#166534,#052e16)", emoji: "⚫", C: ReversiGame, isNew: true },
  { id: "hangman", name: "Word Vault", tag: "Word game · hangman", desc: "Crack the hidden word letter by letter before the vault seals. Category hints, streaks and a hint button that costs points.", bg: "linear-gradient(135deg,#7c2d12,#1c1917)", emoji: "🔤", C: HangmanGame, isNew: true },
  { id: "stacker", name: "Stack Tower", tag: "Arcade · timing", desc: "Drop the sliding block dead-on to keep your tower wide. Overhang is trimmed, perfect drops pay bonus, speed keeps rising.", bg: "linear-gradient(135deg,#0e7490,#164e63)", emoji: "🏗️", C: StackerGame, isNew: true },
  { id: "flowlink", name: "Flow Connect", tag: "Puzzle · connect pairs", desc: "Draw paths between matching colours and fill the whole board. Six levels from 5×5 warm-up to 7×7 brain-bender.", bg: "linear-gradient(135deg,#be185d,#312e81)", emoji: "🌈", C: FlowLinkGame, isNew: true },
  { id: "snowball", name: "Snowball Fight", tag: "Arcade · 45 seconds", desc: "Tap snowmen to pelt them before they melt away — chain hits for combo multipliers, but tapping empty snow breaks the streak.", bg: "linear-gradient(135deg,#38bdf8,#172554)", emoji: "⛄", C: SnowballFight, isNew: true },
  { id: "wordgrid", name: "Word Grid", tag: "Word game · daily", desc: "One 5-letter word a day, the same for everyone. Six guesses, green/yellow marks — how fast can you crack today's?", bg: "linear-gradient(135deg,#23a55a,#052e16)", emoji: "🟩", C: WordGridGame, isNew: true },
  { id: "picross", name: "Pixel Logic", tag: "Puzzle · nonogram", desc: "Follow the number clues to reveal the hidden picture. Five pictures, three mistakes allowed — logic only, no guessing needed.", bg: "linear-gradient(135deg,#6366f1,#1e1b4b)", emoji: "🖼️", C: PicrossGame, isNew: true },
  { id: "flood", name: "Color Flood", tag: "Puzzle · 22 moves", desc: "Flood the board from the corner — every tap spreads your colour through connected cells. One colour in 22 moves or fewer.", bg: "linear-gradient(135deg,#06b6d4,#3b0764)", emoji: "🌊", C: ColorFloodGame, isNew: true },
  { id: "typerush", name: "Type Rush", tag: "Typing · WPM test", desc: "Type the passage as fast and clean as you can. Live WPM and accuracy while you type — finish to post your score.", bg: "linear-gradient(135deg,#f97316,#431407)", emoji: "⌨️", C: TypeRushGame, isNew: true },
  { id: "sokoban", name: "Nexus Sokoban", tag: "Puzzle · push crates", desc: "Push every crate onto a target in three warehouses. Undo is free, cornered crates are not — plan the push before you make it.", bg: "linear-gradient(135deg,#b45309,#451a03)", emoji: "📦", C: SokobanGame, isNew: true },
  { id: "slidepuzzle", name: "Slide Puzzle", tag: "Puzzle · fifteen", desc: "The classic fifteen puzzle: slide the tiles back into order 1–15. Every shuffle is guaranteed solvable — the clock and your move count set the score.", bg: "linear-gradient(135deg,#0369a1,#1e1b4b)", emoji: "🔢", C: SlidePuzzleGame, isNew: true },
  { id: "codebreaker", name: "Code Breaker", tag: "Logic · crack the code", desc: "Mastermind rules: guess the secret colour code, read the exact/partial pegs, and crack it before your tries run out. Three difficulties up to 6 pegs.", bg: "linear-gradient(135deg,#7c3aed,#111827)", emoji: "🔐", C: CodeBreakerGame, isNew: true },
  { id: "hanoi", name: "Tower of Hanoi", tag: "Puzzle · classic", desc: "Move the whole tower to the third peg, one disk at a time, never stacking big on small. Par is 2ⁿ−1 moves — hit it for a perfect run.", bg: "linear-gradient(135deg,#0f766e,#134e4a)", emoji: "🗼", C: HanoiGame, isNew: true },
  { id: "lightsout", name: "Lights Out", tag: "Puzzle · toggle grid", desc: "Every tap flips a light and its neighbours. Work the grid until it's all dark — every board is generated solvable, fewer moves score more.", bg: "linear-gradient(135deg,#facc15,#3b0764)", emoji: "💡", C: LightsOutGame, isNew: true },
  { id: "pegsolo", name: "Peg Solitaire", tag: "Puzzle · classic board", desc: "Jump pegs over pegs to clear the English board. One peg left — ideally in the centre — is the perfect finish.", bg: "linear-gradient(135deg,#92400e,#1c1917)", emoji: "🪵", C: PegSolitaireGame, isNew: true },
  { id: "colorlines", name: "Color Lines", tag: "Puzzle · line of five", desc: "Slide balls along open paths and line up five of a colour to clear them. Three new balls land after every non-clearing move — don't let the board fill.", bg: "linear-gradient(135deg,#0ea5e9,#831843)", emoji: "🔴", C: ColorLinesGame, isNew: true },
  { id: "dicey", name: "Dice Poker", tag: "Dice · 13 rounds", desc: "Yahtzee-style scorecard: roll five dice, hold, re-roll twice, then commit to a category. Chase the 63-point upper bonus and the 50-point Nexus roll.", bg: "linear-gradient(135deg,#16a34a,#052e16)", emoji: "🎲", C: DicePokerGame, isNew: true },
  { id: "battleship", name: "Battleship", tag: "Strategy · vs AI", desc: "Hide your fleet and hunt the AI's. It hunts back with a parity search and targets your wounded ships — sink its fleet first.", bg: "linear-gradient(135deg,#0ea5e9,#172554)", emoji: "🚢", C: BattleshipGame, isNew: true },
  { id: "kakuro", name: "Kakuro", tag: "Puzzle · number sums", desc: "Crossword arithmetic: fill 1–9 so each run hits its clue sum with no repeats inside a run. Every puzzle is generated with a guaranteed solution.", bg: "linear-gradient(135deg,#f59e0b,#451a03)", emoji: "➕", C: KakuroGame, isNew: true },
  { id: "archery", name: "Archery", tag: "Timing · 10 arrows", desc: "The aim needle sweeps — release at the perfect moment and mind the wind. Ten arrows, rings score up to a bullseye 10.", bg: "linear-gradient(135deg,#dc2626,#7f1d1d)", emoji: "🏹", C: ArcheryGame, isNew: true },
  { id: "dominoes", name: "Dominoes", tag: "Tiles · vs AI", desc: "Draw dominoes against the AI: match either open end, draw when you're stuck, and empty your hand to bank the pips left in theirs.", bg: "linear-gradient(135deg,#e7e5e4,#44403c)", emoji: "🁢", C: DominoesGame, isNew: true },
  { id: "blackjack", name: "Blackjack", tag: "Cards · vs the house", desc: "Beat the dealer to 21. Blackjack pays 3:2, the dealer stands on all 17s — grow your bankroll and cash out at its peak.", bg: "linear-gradient(135deg,#166534,#052e16)", emoji: "🃏", C: BlackjackGame, isNew: true },
  { id: "wordladder", name: "Word Ladder", tag: "Words · puzzle", desc: "Turn one word into another a letter at a time — COLD to WARM in four. Every ladder is graph-checked, so a solution always exists; beat par for bonus points.", bg: "linear-gradient(135deg,#0ea5e9,#1e3a5f)", emoji: "🪜", C: WordLadderGame, isNew: true },
  { id: "wordsearch", name: "Word Search", tag: "Words · hunt", desc: "Eight music words hide in the letter grid — right, down and diagonally. Tap the first and last letters to catch them all against the clock.", bg: "linear-gradient(135deg,#7c3aed,#1e1b4b)", emoji: "🔍", C: WordSearchGame, isNew: true },
  { id: "crossword", name: "Mini Crossword", tag: "Words · clues", desc: "Three hand-built mini crosswords — studio squares and a Nexus quickie. Fill the grid from the clues; checking your answers costs points.", bg: "linear-gradient(135deg,#f59e0b,#451a03)", emoji: "✏️", C: MiniCrosswordGame, isNew: true },
  { id: "orbit", name: "Orbit Strike", tag: "AAA arcade · space", desc: "Pilot a neon interceptor — aim with your finger, hold to unleash a particle cannon across endless waves.", bg: "linear-gradient(135deg,#0ea5e9,#312e81 55%,#020617)", emoji: "🚀", C: OrbitStrike, isNew: true },
  { id: "drift", name: "Drift Rush", tag: "AAA arcade · racing", desc: "Three-lane night freeway. Tap left/right to weave traffic, bank near-misses, chase distance records.", bg: "linear-gradient(135deg,#22c55a,#0f172a)", emoji: "🏎️", C: DriftRush, isNew: true },
  { id: "runner", name: "Neon Runner", tag: "Endless · jump", desc: "Sprint the neon strip — tap to jump the blocks before they hit you.", bg: "linear-gradient(135deg,#ff2bd6,#0b0b2a)", emoji: "🏃", C: Runner, isNew: true },
  { id: "whack", name: "Whack Dash", tag: "Arcade · 30s", desc: "Tap the moles before the clock runs out.", bg: "linear-gradient(135deg,#facc15,#5c0b3a)", emoji: "🐹", C: Whack, isNew: true },
  { id: "reaction", name: "Reaction Rush", tag: "Reflex · 5 rounds", desc: "Wait for green, tap as fast as you can. Don't jump the gun.", bg: "linear-gradient(135deg,#22c55e,#0b2a1a)", emoji: "⚡", C: Reaction, isNew: true },
  { id: "tictactoe", name: "Tic Tac Toe", tag: "Vs bot", desc: "Classic Xs and Os against a blocking bot. Streak your wins.", bg: "linear-gradient(135deg,#60a5fa,#1e3a5f)", emoji: "⭕", C: TicTacToe, isNew: true },
  { id: "mines", name: "Mini Mines", tag: "Puzzle · 8×8", desc: "Clear the board without hitting a mine. Right-click to flag.", bg: "linear-gradient(135deg,#64748b,#0f172a)", emoji: "💣", C: Mines, isNew: true },
  { id: "pinball", name: "Sky Pinball", tag: "Arcade · flippers", desc: "Launch the ball, slap the bumpers, keep it alive with the flippers.", bg: "linear-gradient(135deg,#7c3aed,#0b1a5c)", emoji: "🌀", C: Pinball },
  { id: "bricks", name: "Brick Bash", tag: "Arcade · breakout", desc: "Bounce the ball, clear the rainbow wall, grow your paddle.", bg: "linear-gradient(135deg,#ef4444,#7c2d12)", emoji: "🧱", C: BrickBash },
  { id: "pong", name: "Pong Duel", tag: "Vs bot · first to 7", desc: "Classic paddle battle against a tracking bot.", bg: "linear-gradient(135deg,#38bdf8,#f472b6)", emoji: "🏓", C: PongDuel },
  { id: "memory", name: "Memory Flip", tag: "Puzzle · match pairs", desc: "Flip cards, find pairs, finish in fewer moves for a higher score.", bg: "linear-gradient(135deg,#a855f7,#1e293b)", emoji: "🃏", C: MemoryFlip },
  { id: "swing", name: "Web Swing", tag: "Action · swing the city", desc: "Hold to web the rooftops, release to fly. Flip for combos, dodge drones, never touch the street.", bg: "linear-gradient(135deg,#8b5cff,#ff2bd6)", emoji: "🕸️", C: WebSwing },
  { id: "four", name: "Four in a Row", tag: "Vs friends or bot", desc: "Connect four discs before your opponent does.", bg: "linear-gradient(135deg,#ff4d6d,#2b5cff)", emoji: "🔴", C: null },
  { id: "lowseason", name: "Low Season", tag: "Story · choices · Nexus Party co-play", desc: "An original episodic adventure: one last night in a condemned pavilion, a friendship to save or lose, a journal, snapshots — and one Second Thought per episode. Play solo, or let your Nexus Party vote on every choice.", bg: "linear-gradient(160deg,#141c3f,#43305e 55%,#c96f4a)", emoji: "🌙", C: null, isNew: true },
  { id: "blocks", name: "Neon Blocks", tag: "Puzzle", desc: "Stack falling blocks and clear lines. It speeds up every 10 lines.", bg: "linear-gradient(135deg,#00e5ff,#0b1a5c)", emoji: "🧱", C: Blocks },
  { id: "beatbird", name: "Beat Bird", tag: "Arcade · with sound", desc: "Flap through the speaker stacks — every gap plays a note.", bg: "linear-gradient(135deg,#ffd400,#5c0b3a)", emoji: "🐦", C: BeatBird },
  { id: "snake", name: "Snake", tag: "Classic", desc: "Eat the notes, grow longer, don't bite yourself.", bg: "linear-gradient(135deg,#00ff9c,#0b3a2a)", emoji: "🐍", C: Snake },
  { id: "2048", name: "2048", tag: "Puzzle", desc: "Slide tiles, merge equal numbers, reach 2048.", bg: "linear-gradient(135deg,#ff9f2b,#5c2b0b)", emoji: "🔢", C: G2048 },
];

/** official, free browser games — they open on their own sites */
const WEB_GAMES: { name: string; url: string; tag: string; color: string }[] = [
  { name: "Minecraft Classic", url: "https://classic.minecraft.net", tag: "Official free Minecraft in the browser", color: "#62b33a" },
  { name: "Krunker", url: "https://krunker.io", tag: "Fast multiplayer FPS", color: "#ffb02b" },
  { name: "Smash Karts", url: "https://smashkarts.io", tag: "Multiplayer kart battles", color: "#ff4d6d" },
  { name: "PolyTrack", url: "https://kodub.itch.io/polytrack", tag: "Low-poly racing with a track editor", color: "#2b7bff" },
  { name: "Shell Shockers", url: "https://shellshock.io", tag: "Egg shooter multiplayer", color: "#ffd400" },
  { name: "Bloxd.io", url: "https://bloxd.io", tag: "Voxel parkour, survival and more", color: "#7c4dff" },
  { name: "Slither.io", url: "https://slither.io", tag: "Multiplayer snake", color: "#00ff9c" },
  { name: "GeoFS", url: "https://www.geo-fs.com", tag: "Free flight simulator on real maps", color: "#00b0ff" },
  { name: "Lichess", url: "https://lichess.org", tag: "Free open-source chess", color: "#b5bac1" },
  { name: "Wordle", url: "https://www.nytimes.com/games/wordle", tag: "Daily five-letter word puzzle", color: "#6aaa64" },
  { name: "2048 Official", url: "https://play2048.co", tag: "The classic 2048 in the browser", color: "#edc22e" },
  { name: "Cookie Clicker", url: "https://orteil.dashnet.org/cookieclicker/", tag: "Bake cookies forever", color: "#c4a484" },
];

export default function GamesHub({ mobile }: { mobile?: boolean }) {
  const [open, setOpen] = useState<GameId | null>(null);
  const [simOpen, setSimOpen] = useState<string | null>(null);
  const [frame, setFrame] = useState<(typeof WEB_GAMES)[number] | null>(null);
  const [hubChallenge, setHubChallenge] = useState<SoloScoreGame | null>(null);
  const [gameQuery, setGameQuery] = useState("");
  const [gameSort, setGameSort] = useState<GameSortMode>("featured");
  const [favorites, setFavorites] = useState<string[]>([]);
  const [recents, setRecents] = useState<string[]>([]);
  const [challengeDays, setChallengeDays] = useState<string[]>([]);
  const [playStreaks, setPlayStreaks] = useState<PlayStreakMap>(() => loadPlayStreaks());
  useEffect(() => {
    try {
      setFavorites(JSON.parse(localStorage.getItem("nexus:games:favorites") ?? "[]") as string[]);
      setRecents(JSON.parse(localStorage.getItem("nexus:games:recents") ?? "[]") as string[]);
      setChallengeDays(JSON.parse(localStorage.getItem("nexus:games:challenge-days") ?? "[]") as string[]);
    } catch { /* private mode */ }
  }, []);
  const todaysChallenge = challengeFor();
  const challengeGame = GAMES.find((g) => g.id === todaysChallenge.gameId);
  const playChallenge = () => {
    if (!challengeGame) return;
    setChallengeDays((prev) => {
      const next = markPlayed(prev);
      try { localStorage.setItem("nexus:games:challenge-days", JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
    openGame(challengeGame.id);
  };
  const openGame = (id: GameId) => {
    setOpen(id);
    setPlayStreaks(recordGamePlay(id));
    setRecents((prev) => {
      const next = pushRecent(prev, id);
      try { localStorage.setItem("nexus:games:recents", JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };
  const starGame = (id: GameId) => {
    setFavorites((prev) => {
      const next = toggleFavorite(prev, id);
      try { localStorage.setItem("nexus:games:favorites", JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };
  const visibleGames = sortGames(filterGames(GAMES, gameQuery), favorites, recents, gameSort);
  const joinCode = useGames((s) => s.joinCode);
  const joinFor = useGames((s) => s.joinGame);
  const soloFocus = useGames((s) => s.soloFocus);
  const focusGame = useGames((s) => s.focusGame);
  useEffect(() => {
    if (joinCode) setOpen(joinFor === "flappy" ? "flappy" : joinFor);
  }, [joinCode, joinFor]);
  const beatSong = useGames((s) => s.beatSong);
  useEffect(() => {
    if (beatSong) setOpen("beat");
  }, [beatSong]);
  useEffect(() => {
    if (!soloFocus) return;
    setOpen(soloFocus);
    useGames.setState({ soloFocus: null });
  }, [soloFocus]);
  useEffect(() => {
    if (focusGame !== "riftforge") return;
    setOpen("riftforge");
    useGames.setState({ focusGame: null });
  }, [focusGame]);
  const sim = simOpen ? SIM_GAMES.find((g) => g.id === simOpen) : undefined;
  if (sim) {
    const back = () => setSimOpen(null);
    if (sim.cfg) return <IdleGameView key={sim.id} cfg={sim.cfg} onBack={back} mobile={mobile} />;
    if (sim.Component) return <sim.Component key={sim.id} onBack={back} mobile={mobile} />;
  }
  if (frame) return <WebFrame game={frame} onBack={() => setFrame(null)} mobile={mobile} />;
  if (open === "streets") return <StreetsLauncher onBack={() => setOpen(null)} mobile={mobile} />;
  if (open === "southpark") return <SouthParkNexus onBack={() => setOpen(null)} />;
  if (open === "classicstrike") return <ClassicStrikeLauncher onBack={() => setOpen(null)} mobile={mobile} edition="classic" />;
  if (open === "globalstrike") return <ClassicStrikeLauncher onBack={() => setOpen(null)} mobile={mobile} edition="global" />;
  if (open === "beat") return <BeatBattle onBack={() => setOpen(null)} mobile={mobile} />;
  if (open === "bay") return <SunsetBay onBack={() => setOpen(null)} mobile={mobile} />;
  if (open === "geo") return <GeoGuess onBack={() => setOpen(null)} mobile={mobile} />;
  if (open === "heroes") return <Heroes onBack={() => setOpen(null)} mobile={mobile} />;
  if (open === "riftforge") return <Riftforge onBack={() => setOpen(null)} mobile={mobile} />;
  if (open === "harbor") return <PalmHarbor onBack={() => setOpen(null)} mobile={mobile} />;
  if (open === "yard") return <Yardline onBack={() => setOpen(null)} />;
  if (open === "pier") return <PierWatch onBack={() => setOpen(null)} />;
  if (open === "four") return <FourInRow onBack={() => setOpen(null)} mobile={mobile} />;
  if (open === "lowseason") return <LowSeason onBack={() => setOpen(null)} mobile={mobile} />;
  if (open === "flappy") return <FlappyHappy onBack={() => setOpen(null)} mobile={mobile} />;
  if (open) return <GameScreen id={open} onBack={() => setOpen(null)} mobile={mobile} />;
  return (
    <div className="flex h-full min-h-0 flex-col bg-chat">
      <header className={cn("flex shrink-0 items-center gap-2 border-b border-black/20 px-3", mobile ? "pt-safe-3 pb-2" : "h-12")}>
        {mobile && (
          <button onClick={() => useApp.setState({ mobileTab: "music" })} className="grid size-9 place-items-center rounded-full hover:bg-hover" aria-label="Back to Music">
            <ArrowLeft className="size-5" />
          </button>
        )}
        <Gamepad2 className="size-5 text-[#ff2bd6]" />
        <span className={cn("font-bold", mobile ? "text-2xl tracking-tight" : "text-base")}>Games</span>
        <div className="ml-auto w-40"><LanguagePicker compact /></div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto max-w-5xl space-y-6 p-3 sm:p-5">
          {/* Global Strike — CS:GO style on same engine */}
          <button onClick={() => setOpen("globalstrike")} className="group relative block w-full overflow-hidden rounded-3xl text-left" style={{ background: "linear-gradient(135deg,#0c4a6e 0%,#0f172a 42%,#c2410c 100%)" }}>
            <div className="pointer-events-none absolute inset-0 opacity-35" style={{ background: "radial-gradient(ellipse at 80% 20%,rgba(14,165,233,.35),transparent 55%)" }} />
            <div className="relative z-10 p-5 sm:p-8">
              <div className="text-xs font-bold tracking-widest text-sky-300/90 uppercase">New · CS:GO-style · HQ 3D engine · mobile ready</div>
              <div className="mt-1 font-mono text-3xl font-black tracking-tight text-white sm:text-5xl">GLOBAL STRIKE</div>
              <p className="mt-2 max-w-lg text-sm text-white/85">
                Bomb defuse in a lit Three.js arena (mobile-tuned) — SMGs, Galil / FAMAS, AUG, SSG, Zeus. Virtual stick + FIRE pads sized for every phone.
              </p>
              <span className="mt-4 inline-flex items-center gap-2 rounded-full bg-orange-400 px-5 py-2.5 font-bold text-black transition group-hover:scale-105">
                <Play className="size-4 fill-current" /> Play Global · multiplayer
              </span>
              <p className="mt-3 text-[10px] text-white/50">Original homage — not affiliated with Valve or Counter-Strike: Global Offensive.</p>
            </div>
            <div className="absolute -right-4 -bottom-6 text-[120px] sm:text-[160px]">🌐</div>
          </button>

          {/* Classic Strike — CS 1.6 style */}
          <button onClick={() => setOpen("classicstrike")} className="group relative block w-full overflow-hidden rounded-3xl text-left" style={{ background: "linear-gradient(135deg,#365314 0%,#1c1917 45%,#7c2d12 100%)" }}>
            <div className="pointer-events-none absolute inset-0 opacity-40" style={{ background: "repeating-linear-gradient(0deg,transparent,transparent 3px,rgba(0,0,0,.15) 3px,rgba(0,0,0,.15) 4px)" }} />
            <div className="relative z-10 p-5 sm:p-8">
              <div className="text-xs font-bold tracking-widest text-lime-300/90 uppercase">CS 1.6-style browser FPS</div>
              <div className="mt-1 font-mono text-3xl font-black tracking-tight text-white sm:text-5xl">CLASSIC STRIKE</div>
              <p className="mt-2 max-w-lg text-sm text-white/85">
                Bomb defuse rounds, buy menu, AK / M4 / AWP — solo vs bots or online with friends. Phone pads + desktop mouse lock.
              </p>
              <span className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#fbbf24] px-5 py-2.5 font-bold text-black transition group-hover:scale-105">
                <Play className="size-4 fill-current" /> Play · multiplayer
              </span>
              <p className="mt-3 text-[10px] text-white/50">Fan homage — not affiliated with Valve or Counter-Strike.</p>
            </div>
            <div className="absolute -right-4 -bottom-6 text-[120px] sm:text-[160px]">🔫</div>
          </button>

          {/* new: Sunset Bay */}
          <button onClick={() => setOpen("bay")} className="group relative block w-full overflow-hidden rounded-3xl text-left" style={{ background: "linear-gradient(180deg,#2b1055 0%,#ff4f9a 55%,#ffb347 72%,#1a0b2e 73%)" }}>
            <div className="pointer-events-none absolute right-[8%] bottom-[27%] size-40 rounded-full sm:size-56" style={{ background: "linear-gradient(#ffe45e,#ff2bd6)", maskImage: "repeating-linear-gradient(180deg,#000 0 12px,transparent 12px 17px)" }} />
            <div className="relative z-10 p-5 sm:p-8">
              <div className="text-xs font-bold tracking-widest text-white/85 uppercase">New · 3D open world · synthwave radio</div>
              <div className="mt-1 text-3xl font-black text-white italic sm:text-5xl">SUNSET BAY</div>
              <p className="mt-2 max-w-md text-sm text-white/90">An 80s neon coastal city: downtown towers, Ocean Drive, causeways and a lighthouse isle. Drift, jump, hunt tapes, race the clock.</p>
              <span className="mt-4 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 font-bold text-black transition group-hover:scale-105">
                <Play className="size-4 fill-current" /> Drive now
              </span>
            </div>
            <div className="absolute -right-4 -bottom-6 text-[120px] sm:text-[170px]">🌴</div>
          </button>

          {/* new: GeoGuess */}
          <button onClick={() => setOpen("geo")} className="group relative block w-full overflow-hidden rounded-3xl text-left" style={{ background: "radial-gradient(120% 140% at 0% 0%, #00c96b 0%, #0b2a5c 65%, #06140e 100%)" }}>
            <div className="relative z-10 p-5 sm:p-8">
              <div className="text-xs font-bold tracking-widest text-white/80 uppercase">New · real photos · play with friends</div>
              <div className="mt-1 text-3xl font-black text-white sm:text-5xl">GeoGuess</div>
              <p className="mt-2 max-w-md text-sm text-white/85">Dropped somewhere on Earth — read the clues, pin the map. Daily challenge, solo, or live rooms with your friends.</p>
              <span className="mt-4 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 font-bold text-black transition group-hover:scale-105">
                <Play className="size-4 fill-current" /> Play now
              </span>
            </div>
            <div className="absolute -right-6 -bottom-10 text-[140px] opacity-90 sm:text-[200px]">🌍</div>
          </button>

          {/* featured */}
          <button onClick={() => setOpen("streets")} className="group relative block w-full overflow-hidden rounded-3xl text-left" style={{ background: GAMES[0].bg }}>
            <div className="relative z-10 p-5 sm:p-8">
              <div className="text-xs font-bold tracking-widest text-white/80 uppercase">Open world · Multiplayer</div>
              <div className="mt-1 text-3xl font-black text-white sm:text-5xl">Neon Streets</div>
              <p className="mt-2 max-w-md text-sm text-white/85">{GAMES[0].desc}</p>
              <span className="mt-4 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 font-bold text-black transition group-hover:scale-105">
                <Play className="size-4 fill-current" /> Play now
              </span>
            </div>
            <div className="absolute -right-6 -bottom-8 text-[140px] opacity-90 sm:text-[200px]">🚓</div>
          </button>

          {/* featured Flappy Happy */}
          <button onClick={() => setOpen("flappy")} className="group relative block w-full overflow-hidden rounded-3xl text-left" style={{ background: "linear-gradient(160deg,#0b1220 0%,#0f172a 45%,#164e63 100%)" }}>
            <div className="pointer-events-none absolute inset-0 opacity-50" style={{ background: "radial-gradient(ellipse at 70% 20%,rgba(56,189,248,0.25),transparent 50%)" }} />
            <div className="relative z-10 p-5 sm:p-8">
              <div className="text-[10px] font-semibold tracking-[0.2em] text-cyan-300/80 uppercase">Classic arcade</div>
              <div className="mt-1 bg-gradient-to-r from-cyan-300 via-sky-200 to-indigo-300 bg-clip-text text-3xl font-black tracking-tight text-transparent sm:text-5xl">FLAPPY</div>
              <div className="bg-gradient-to-r from-amber-300 via-yellow-300 to-orange-400 bg-clip-text text-2xl font-black tracking-wider text-transparent sm:text-4xl">HAPPY</div>
              <p className="mt-2 max-w-md text-sm text-slate-300">Tap to fly. Avoid the pipes. Race friends when you&apos;re ready.</p>
              <span className="mt-4 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-emerald-500 to-cyan-500 px-5 py-2.5 font-bold text-white transition group-hover:scale-105">
                <Play className="size-4 fill-current" /> Start flying
              </span>
            </div>
          </button>

          <section>
            <h2 className="mb-1 text-lg font-bold">Simulators &amp; idle</h2>
            <p className="mb-3 text-sm text-sub">Bottle Run, crypto trading, PC mining rigs and tycoon games that keep earning while you&apos;re away. Progress saves on this device.</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {SIM_GAMES.map((g) => (
                <button key={g.id} onClick={() => setSimOpen(g.id)} className="group overflow-hidden rounded-2xl bg-side text-left transition hover:-translate-y-0.5">
                  <div className="relative grid aspect-[4/3] place-items-center text-5xl" style={{ background: g.bg }}>
                    <span className="transition group-hover:scale-110">{g.emoji}</span>
                    {g.isNew && <span className="absolute top-2 left-2 rounded-full bg-white px-2 py-0.5 text-[10px] font-black text-black">NEW</span>}
                  </div>
                  <div className="p-2.5">
                    <div className="truncate font-semibold">{g.name}</div>
                    <div className="truncate text-xs text-sub">{g.tag}</div>
                  </div>
                </button>
              ))}
            </div>
          </section>

          {(() => {
            const today = dayKeyOf(new Date());
            const active = GAMES.map((g) => ({ g, now: playStreakNow(playStreaks[g.id] ?? { lastDay: null, current: 0, longest: 0 }, today), best: playStreaks[g.id]?.longest ?? 0 }))
              .filter((x) => x.now > 0)
              .sort((a, b) => b.now - a.now)
              .slice(0, 6);
            if (!active.length) return null;
            return (
              <section>
                <h2 className="mb-3 text-lg font-bold">🔥 Your play streaks</h2>
                <div className="flex flex-wrap gap-2">
                  {active.map(({ g, now, best }) => (
                    <button key={g.id} onClick={() => openGame(g.id)} className="flex items-center gap-2 rounded-full bg-side py-1.5 pr-3 pl-2 text-sm font-semibold hover:bg-hover" title={`Best streak: ${best} days`}>
                      <span className="text-lg">{g.emoji}</span> {g.name} <span className="text-idle">🔥 {now}d</span>
                      {best > now && <span className="text-xs text-sub">best {best}d</span>}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-xs text-sub">Play a game on consecutive days to grow its streak — tracked on this device.</p>
              </section>
            );
          })()}

          {challengeGame && (
            <section>
              <button
                onClick={playChallenge}
                className="group relative w-full overflow-hidden rounded-3xl text-left ring-1 ring-[#ffd400]/40 transition hover:-translate-y-0.5"
                style={{ background: "linear-gradient(135deg,#7c2d12 0%,#451a03 45%,#1c0a00 100%)" }}
              >
                <div className="relative flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:p-6">
                  <span className="text-5xl">{challengeGame.emoji}</span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-black tracking-widest text-[#ffd400] uppercase">📅 Daily Challenge{playedToday(challengeDays) ? " · played today ✓" : ""}</div>
                    <div className="truncate text-xl font-black text-white">{challengeGame.name}</div>
                    <p className="text-sm text-white/70">A different featured game every day — same pick for everyone. {challengeStreak(challengeDays) > 0 ? `🔥 ${challengeStreak(challengeDays)}-day streak` : "Play today to start a streak."}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-[#ffd400] px-4 py-2 text-sm font-black text-black">Play today&apos;s →</span>
                </div>
              </button>
            </section>
          )}

          <section>
            <h2 className="mb-3 text-lg font-bold">Nexus games</h2>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <label className="flex min-w-52 flex-1 items-center gap-2 rounded-full bg-side px-3 py-2">
                <Search className="size-4 shrink-0 text-sub" />
                <input value={gameQuery} onChange={(e) => setGameQuery(e.target.value)} placeholder="Search games…" aria-label="Search games" className="w-full bg-transparent text-sm outline-none" />
              </label>
              {([["featured", "Featured"], ["favorites", "★ Favorites"], ["recent", "Recent"], ["az", "A–Z"]] as [GameSortMode, string][]).map(([mode, label]) => (
                <button key={mode} onClick={() => setGameSort(mode)} aria-pressed={gameSort === mode} className={cn("rounded-full px-3 py-2 text-sm font-semibold", gameSort === mode ? "bg-accent text-white" : "bg-side text-sub hover:text-txt")}>
                  {label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  // Surprise me (1.93.0): jump straight into a random game.
                  const pick = GAMES[Math.floor(Math.random() * GAMES.length)];
                  if (pick) openGame(pick.id);
                }}
                className="rounded-full bg-accent px-3 py-2 text-sm font-semibold text-white"
              >
                🎲 Surprise me
              </button>
            </div>
            {visibleGames.length === 0 && (
              <EmptyState
                icon="🎲"
                title={gameSort === "favorites" && !gameQuery ? "No favorites yet" : gameSort === "recent" && !gameQuery ? "Nothing played yet" : "No games found"}
                body={gameSort === "favorites" && !gameQuery ? "Tap the star on any game to pin it here." : gameSort === "recent" && !gameQuery ? "Games you play will land here." : `No games match “${gameQuery}”. Try a shorter search.`}
                action={
                  gameQuery ? (
                    <button type="button" onClick={() => setGameQuery("")} className="rounded-full bg-accent px-4 py-2 text-sm font-bold text-white transition hover:brightness-110">
                      Clear search
                    </button>
                  ) : undefined
                }
              />
            )}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {visibleGames.map((g) => (
                <div key={g.id} className="group relative overflow-hidden rounded-2xl bg-side text-left transition hover:-translate-y-0.5">
                  <button onClick={() => openGame(g.id)} className="block w-full text-left">
                    <div className="relative grid aspect-[4/3] place-items-center text-5xl" style={{ background: g.bg }}>
                      <span className="transition group-hover:scale-110">{g.emoji}</span>
                      {g.isNew && <span className="absolute top-2 left-2 rounded-full bg-white px-2 py-0.5 text-[10px] font-black text-black">NEW</span>}
                    </div>
                    <div className="p-2.5 pb-1">
                      <div className="truncate font-semibold">{g.name}</div>
                      <div className="truncate text-xs text-sub">{g.tag}</div>
                      <Best id={g.id} />
                    </div>
                  </button>
                  <button onClick={() => starGame(g.id)} aria-label={favorites.includes(g.id) ? `Remove ${g.name} from favorites` : `Add ${g.name} to favorites`} aria-pressed={favorites.includes(g.id)} className="absolute top-2 right-2 grid size-8 place-items-center rounded-full bg-black/40 backdrop-blur transition hover:bg-black/60">
                    <Star className={cn("size-4", favorites.includes(g.id) ? "fill-[#ffd400] text-[#ffd400]" : "text-white/80")} />
                  </button>
                  {isSoloScoreGame(g.id) && <HubChallengeBtn id={g.id} onChallenge={() => setHubChallenge(g.id as SoloScoreGame)} />}
                </div>
              ))}
            </div>
          </section>
          {hubChallenge && localBest(hubChallenge) > 0 && (
            <ScoreChallengeSheet game={hubChallenge} score={localBest(hubChallenge)} onClose={() => setHubChallenge(null)} />
          )}

          <section>
            <h2 className="mb-1 text-lg font-bold">Play on the web</h2>
            <p className="mb-3 text-sm text-sub">Free browser games from their official sites — play them right here in Nexus, or open them in a new tab.</p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {WEB_GAMES.map((g) => (
                <div key={g.url} className="flex items-center gap-3 rounded-2xl bg-side p-3">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl text-lg font-black text-black" style={{ background: g.color }}>
                    {g.name[0]}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{g.name}</span>
                    <span className="block truncate text-xs text-sub">{g.tag}</span>
                  </span>
                  <button onClick={() => setFrame(g)} className="flex items-center gap-1 rounded-full bg-accent px-3 py-1.5 text-xs font-bold text-white">
                    <Play className="size-3 fill-current" /> Play
                  </button>
                  <a href={g.url} target="_blank" rel="noreferrer" className="grid size-8 place-items-center rounded-full hover:bg-hover" aria-label={`Open ${g.name} in a new tab`}>
                    <ExternalLink className="size-4 text-sub" />
                  </a>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-faint">
              Browser ports of paid games like GTA V aren&apos;t included — they&apos;re unofficial copies and get taken down by the publishers. Neon Streets is our own take on the classic top-down city
              game.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}

function Best({ id }: { id: GameId }) {
  const [b, setB] = useState(0);
  useEffect(() => setB(localBest(id)), [id]);
  return b ? (
    <div className="mt-1 flex items-center gap-1 text-[11px] text-[#ffd400]">
      <Trophy className="size-3" /> {b.toLocaleString()}
    </div>
  ) : null;
}

function HubChallengeBtn({ id, onChallenge }: { id: SoloScoreGame; onChallenge: () => void }) {
  const [b, setB] = useState(0);
  useEffect(() => setB(localBest(id)), [id]);
  if (!b) return null;
  return (
    <div className="px-2.5 pb-2.5">
      <button
        onClick={onChallenge}
        className="flex w-full items-center justify-center gap-1 rounded-full bg-black/40 px-2 py-1 text-[11px] font-bold text-[#ffd400] hover:bg-black/55"
      >
        <Swords className="size-3" /> Challenge a friend
      </button>
    </div>
  );
}

function GameScreen({ id, onBack, mobile }: { id: GameId; onBack: () => void; mobile?: boolean }) {
  const g = GAMES.find((x) => x.id === id)!;
  const [session, setSession] = useState(0);
  const [result, setResult] = useState<number | null>(null);
  const [prevBest, setPrevBest] = useState(0);
  const [rows, setRows] = useState<Row[]>([]);
  const [full, setFull] = useState(false);
  const [challengeOpen, setChallengeOpen] = useState(false);
  const live = useRef(0);
  const me = useApp((s) => s.userId);
  const wrap = useRef<HTMLDivElement>(null);
  const activeChallenge = useGames((s) => s.activeScoreChallenge);
  const duel = activeChallenge?.game === id ? activeChallenge : null;
  const duelWho = useApp((s) => (duel ? s.profiles[duel.from_id]?.display_name : null));
  const canChallenge = isSoloScoreGame(id);

  const loadBoard = useCallback(() => void leaderboard(id).then(setRows), [id]);
  useEffect(loadBoard, [loadBoard]);

  // Friends · this week board (v1.66.0)
  const [boardScope, setBoardScope] = useState<"global" | "friends">("global");
  const [friendRows, setFriendRows] = useState<Row[]>([]);
  useEffect(() => {
    if (boardScope !== "friends") return;
    void friendsWeeklyLeaderboard(id).then(setFriendRows);
  }, [boardScope, id, rows]);
  const shownRows = boardScope === "friends" ? friendRows : rows;

  const onScore = useCallback((s: number) => {
    live.current = s;
  }, []);
  const onOver = useCallback(
    (s: number) => {
      const prev = localBest(id);
      setPrevBest(prev);
      setResult(s);
      void import("@/lib/sounds").then(({ sfx }) => (s > 0 && s >= prev ? sfx.win() : sfx.lose())).catch(() => {});
      saveLocalBest(id, s);
      void submitScore(id, s).then(loadBoard);
      if (isSoloScoreGame(id)) resolveScoreChallenge(id, s);
    },
    [id, loadBoard],
  );

  const toggleFull = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await wrap.current?.requestFullscreen();
    } catch {
      /* not allowed */
    }
  };
  useEffect(() => {
    const f = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", f);
    return () => document.removeEventListener("fullscreenchange", f);
  }, []);

  const myRank = rows.findIndex((r) => r.user_id === me);
  const C = g.C!;

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#07070d] text-white">
      <header className={cn("flex shrink-0 items-center gap-2 border-b border-white/10 px-3", mobile ? "pt-safe-3 pb-2" : "h-12")}>
        <button onClick={onBack} className="grid size-9 place-items-center rounded-full hover:bg-white/10" aria-label="Back to games">
          <ArrowLeft className="size-5" />
        </button>
        <span className="text-lg">{g.emoji}</span>
        <span className="min-w-0 flex-1 truncate font-bold">{g.name}</span>
        <button onClick={() => void toggleFull()} className="grid size-9 place-items-center rounded-full hover:bg-white/10" aria-label="Full screen">
          {full ? <Minimize className="size-4" /> : <Maximize className="size-4" />}
        </button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div ref={wrap} className="relative min-h-0 flex-1 bg-[#07070d]">
          {session === 0 ? (
            <div className="grid size-full place-items-center p-6 text-center" style={{ background: g.bg }}>
              <div>
                <div className="text-7xl">{g.emoji}</div>
                <div className="mt-2 text-3xl font-black">{g.name}</div>
                <p className="mx-auto mt-2 max-w-sm text-sm text-white/85">{g.desc}</p>
                {duel && (
                  <p className="mx-auto mt-3 max-w-sm rounded-full bg-black/35 px-4 py-2 text-sm font-semibold text-[#ffd400]">
                    Beat {duelWho ?? "a friend"}&apos;s {duel.target.toLocaleString()}
                  </p>
                )}
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                  <button onClick={() => setSession(1)} className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 font-bold text-black">
                    <Play className="size-4 fill-current" /> {duel ? "Accept & play" : "Play"}
                  </button>
                  {canChallenge && localBest(id) > 0 && !duel && (
                    <button onClick={() => setChallengeOpen(true)} className="inline-flex items-center gap-2 rounded-full bg-white/15 px-5 py-3 font-semibold">
                      <Swords className="size-4" /> Challenge a friend
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <>
              {duel && session > 0 && result === null && (
                <div className="pointer-events-none absolute inset-x-0 top-2 z-10 flex justify-center">
                  <span className="rounded-full bg-black/70 px-3 py-1 text-xs font-bold text-[#ffd400] backdrop-blur">
                    Target: {duel.target.toLocaleString()}
                  </span>
                </div>
              )}
              <C key={session} onOver={onOver} onScore={onScore} />
            </>
          )}
          {result !== null && (
            <div className="absolute inset-0 z-20 grid place-items-center bg-black/70 p-6 text-center">
              <div>
                <div className="text-sm font-bold tracking-widest text-white/60 uppercase">Score</div>
                <div className="text-6xl font-black tabular-nums">{result.toLocaleString()}</div>
                {result > prevBest && result > 0 && <div className="mt-1 font-bold text-[#ffd400]">New personal best!</div>}
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <button
                    onClick={() => {
                      setResult(null);
                      setSession((s) => s + 1);
                    }}
                    className="rounded-full bg-white px-6 py-2.5 font-bold text-black"
                  >
                    Play again
                  </button>
                  {canChallenge && result > 0 && (
                    <button onClick={() => setChallengeOpen(true)} className="inline-flex items-center gap-1.5 rounded-full bg-[#ffd400] px-5 py-2.5 font-bold text-black">
                      <Swords className="size-4" /> Challenge a friend
                    </button>
                  )}
                  <button onClick={onBack} className="rounded-full bg-white/15 px-5 py-2.5 font-semibold">
                    Games
                  </button>
                </div>
              </div>
            </div>
          )}
          {challengeOpen && canChallenge && (result ?? localBest(id)) > 0 && (
            <ScoreChallengeSheet game={id as SoloScoreGame} score={result ?? localBest(id)} onClose={() => setChallengeOpen(false)} />
          )}
        </div>
        <aside className={cn("shrink-0 border-white/10 bg-[#0d0d16] lg:w-72 lg:border-l", session > 0 && result === null ? "hidden lg:block" : "block")}>
          <div className="flex items-center gap-2 p-3 font-bold">
            <Trophy className="size-4 text-[#ffd400]" /> Leaderboard
            {myRank >= 0 && boardScope === "global" && <span className="ml-auto text-xs font-normal text-white/60">you're #{myRank + 1}</span>}
          </div>
          <div className="flex gap-1 px-3 pb-2">
            {(
              [
                ["global", "Global · all time"],
                ["friends", "Friends · this week"],
              ] as const
            ).map(([scope, label]) => (
              <button
                key={scope}
                type="button"
                onClick={() => setBoardScope(scope)}
                className={cn("rounded-full px-2.5 py-1 text-[11px] font-bold", boardScope === scope ? "bg-white text-black" : "bg-white/10 text-white/70")}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="max-h-64 overflow-y-auto px-2 pb-3 lg:max-h-none">
            {shownRows.length === 0 && <p className="px-2 text-sm text-white/50">{boardScope === "friends" ? "No scores from you or your friends yet this week — set one!" : "No scores yet — be the first."}</p>}
            {shownRows.map((r, i) => (
              <div key={r.user_id} className={cn("flex items-center gap-2 rounded-lg px-2 py-1.5", r.user_id === me && "bg-white/10")}>
                <span className={cn("w-6 text-center text-sm font-bold", i === 0 ? "text-[#ffd400]" : i === 1 ? "text-[#c0c0c0]" : i === 2 ? "text-[#cd7f32]" : "text-white/50")}>{i + 1}</span>
                <Avatar userId={r.user_id} size={24} plain />
                <span className="min-w-0 flex-1 truncate text-sm">
                  <NameTag userId={r.user_id} badges={false} />
                </span>
                <span className="text-sm font-semibold tabular-nums">{r.best.toLocaleString()}</span>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}

/** The original Flappy Happy page, unchanged, inside the games pane. */
function LocalFrame({ title, src, onBack, mobile }: { title: string; src: string; onBack: () => void; mobile?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  return (
    <div className="flex h-full min-h-0 flex-col bg-black text-white">
      <header className={cn("flex shrink-0 items-center gap-2 border-b border-white/10 px-3", mobile ? "pt-safe-3 pb-2" : "h-12")}>
        <button onClick={onBack} className="grid size-9 place-items-center rounded-full hover:bg-white/10" aria-label="Back to games">
          <ArrowLeft className="size-5" />
        </button>
        <span className="min-w-0 flex-1 truncate font-bold">{title}</span>
        <button onClick={() => void box.current?.requestFullscreen?.().catch(() => {})} className="grid size-9 place-items-center rounded-full hover:bg-white/10" aria-label="Full screen">
          <Maximize className="size-4" />
        </button>
      </header>
      <div ref={box} className="relative min-h-0 flex-1 bg-[#090d16]">
        <iframe src={src} title={title} allow="fullscreen; autoplay" allowFullScreen className="absolute inset-0 size-full border-0" />
      </div>
    </div>
  );
}

/** plays an official web game inside Nexus (sites that refuse embedding get the new-tab button) */
function WebFrame({ game, onBack, mobile }: { game: (typeof WEB_GAMES)[number]; onBack: () => void; mobile?: boolean }) {
  const [loaded, setLoaded] = useState(false);
  const [slow, setSlow] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 6000);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="flex h-full min-h-0 flex-col bg-black text-white">
      <header className={cn("flex shrink-0 items-center gap-2 border-b border-white/10 px-3", mobile ? "pt-safe-3 pb-2" : "h-12")}>
        <button onClick={onBack} className="grid size-9 place-items-center rounded-full hover:bg-white/10" aria-label="Back to games">
          <ArrowLeft className="size-5" />
        </button>
        <span className="min-w-0 flex-1 truncate font-bold">{game.name}</span>
        <button onClick={() => void box.current?.requestFullscreen?.().catch(() => {})} className="grid size-9 place-items-center rounded-full hover:bg-white/10" aria-label="Full screen">
          <Maximize className="size-4" />
        </button>
        <a href={game.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold">
          <ExternalLink className="size-3.5" /> New tab
        </a>
      </header>
      <div ref={box} className="relative min-h-0 flex-1 bg-black">
        <iframe
          src={game.url}
          title={game.name}
          onLoad={() => setLoaded(true)}
          allow="fullscreen; autoplay; gamepad; pointer-lock; clipboard-write"
          allowFullScreen
          className="absolute inset-0 size-full border-0"
        />
        {!loaded && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center">
            <div>
              <div className="mx-auto size-10 animate-spin rounded-full border-4 border-white/20 border-t-white" />
              <p className="mt-3 text-sm text-white/70">Loading {game.name}…</p>
            </div>
          </div>
        )}
        {slow && (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
            <a href={game.url} target="_blank" rel="noreferrer" className="pointer-events-auto rounded-full bg-black/80 px-4 py-2 text-xs backdrop-blur">
              Blank screen? {game.name} doesn&apos;t allow playing inside other sites — <b className="underline">open it in a new tab</b>
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
