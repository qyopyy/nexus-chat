-- Low Season (story game): let 'lowseason' post online leaderboard scores.
-- Replaces the game_scores check constraint with the full current game id
-- list from src/lib/games.ts (the 20261222140000 list + 'lowseason').
-- Idempotent: safe to run more than once. NOT VALID so existing rows can
-- never block it; new inserts are checked.
--
-- WRITTEN BUT NOT APPLIED — applying needs Martin's separate approval.
-- Until applied, Low Season keeps its local best on device and its online
-- score inserts fail silently, like earlier batches' new games.

alter table public.game_scores drop constraint if exists game_scores_game_check;
alter table public.game_scores add constraint game_scores_game_check
  check (game = any (array[
    'streets', 'blocks', 'snake', '2048', 'beatbird', 'geo', 'swing', 'four',
    'bay', 'flappy', 'pinball', 'bricks', 'pong', 'memory', 'tictactoe',
    'reaction', 'whack', 'runner', 'mines', 'orbit', 'drift', 'classicstrike',
    'globalstrike', 'beat', 'heroes', 'riftforge', 'harbor', 'yard', 'pier',
    'southpark', 'sudoku', 'wordforge', 'gems', 'echo', 'lander', 'defense',
    'bubbles', 'checkers', 'circuit', 'reversi', 'hangman', 'stacker', 'flowlink',
    'snowball', 'wordgrid', 'picross', 'flood', 'typerush', 'lowseason'
  ])) not valid;
