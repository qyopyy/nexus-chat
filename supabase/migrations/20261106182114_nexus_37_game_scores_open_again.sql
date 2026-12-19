-- restore the permissive game column (20261105220000_privacy_notify_games dropped this check on purpose;
-- nexus_36 re-added a fixed list by mistake, which blocked the newer arcade games)
alter table public.game_scores drop constraint if exists game_scores_game_check;
