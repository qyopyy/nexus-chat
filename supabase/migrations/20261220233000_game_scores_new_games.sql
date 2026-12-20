-- Winter Christmas update: let the 9 newest games post online leaderboard scores.
-- Sudoku, Word Forge, Gem Cascade, Echo Pads, Lunar Lander, Nexus Defense,
-- Bubble Pop, Checkers and Nexus Circuit were added in Dec 2026; if the live
-- game_scores check constraint predates them, their score inserts fail silently
-- (local bests still work). This replaces the constraint with the full current
-- game id list from src/lib/games.ts. Idempotent: safe to run more than once.
-- NOT VALID so existing rows can never block it; new inserts are checked.
-- Apply in the Supabase SQL editor (or supabase db push) — not auto-applied.

alter table public.game_scores drop constraint if exists game_scores_game_check;

alter table public.game_scores add constraint game_scores_game_check
  check (game = any (array[
    'streets',
    'blocks',
    'snake',
    '2048',
    'beatbird',
    'geo',
    'swing',
    'four',
    'bay',
    'flappy',
    'pinball',
    'bricks',
    'pong',
    'memory',
    'tictactoe',
    'reaction',
    'whack',
    'runner',
    'mines',
    'orbit',
    'drift',
    'classicstrike',
    'globalstrike',
    'beat',
    'heroes',
    'riftforge',
    'harbor',
    'yard',
    'pier',
    'southpark',
    'sudoku',
    'wordforge',
    'gems',
    'echo',
    'lander',
    'defense',
    'bubbles',
    'checkers',
    'circuit'
  ])) not valid;
