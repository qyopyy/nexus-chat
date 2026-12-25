-- 1.42.0 batch: let the 4 newest games post online leaderboard scores
-- (Word Grid 'wordgrid', Pixel Logic 'picross', Color Flood 'flood',
-- Type Rush 'typerush'). 1.87.0: the list below also covers the four
-- nightly-25 games ('sokoban', 'slidepuzzle', 'codebreaker', 'hanoi'),
-- added in place per the established pattern for this file. 1.93.0:
-- the four deep-pass games ('lightsout', 'pegsolo', 'colorlines',
-- 'dicey') join the list the same way — restated in place; re-running
-- this file is what extends the live constraint (idempotent). 1.95.0:
-- the four new games ('battleship', 'kakuro', 'archery', 'dominoes')
-- join the same way (60 ids total). 1.98.0: the four new games
-- ('blackjack', 'wordladder', 'wordsearch', 'crossword') join the same
-- way (64 ids total).
-- Replaces the game_scores check constraint with the
-- full current game id list from src/lib/games.ts. Idempotent: safe to run
-- more than once. NOT VALID so existing rows can never block it; new
-- inserts are checked. Apply in the Supabase SQL editor (or supabase db
-- push) — not auto-applied. Until applied, these games keep local bests
-- and their online score inserts fail silently, like earlier batches.

alter table public.game_scores drop constraint if exists game_scores_game_check;
alter table public.game_scores add constraint game_scores_game_check
  check (game = any (array[
    'streets', 'blocks', 'snake', '2048', 'beatbird', 'geo', 'swing', 'four',
    'bay', 'flappy', 'pinball', 'bricks', 'pong', 'memory', 'tictactoe',
    'reaction', 'whack', 'runner', 'mines', 'orbit', 'drift', 'classicstrike',
    'globalstrike', 'beat', 'heroes', 'riftforge', 'harbor', 'yard', 'pier',
    'southpark', 'sudoku', 'wordforge', 'gems', 'echo', 'lander', 'defense',
    'bubbles', 'checkers', 'circuit', 'reversi', 'hangman', 'stacker', 'flowlink',
    'snowball', 'wordgrid', 'picross', 'flood', 'typerush', 'lowseason',
    'sokoban', 'slidepuzzle', 'codebreaker', 'hanoi',
    'lightsout', 'pegsolo', 'colorlines', 'dicey',
    'battleship', 'kakuro', 'archery', 'dominoes',
    'blackjack', 'wordladder', 'wordsearch', 'crossword'
  ])) not valid;
