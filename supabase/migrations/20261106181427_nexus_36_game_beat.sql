alter table public.game_scores drop constraint game_scores_game_check;
alter table public.game_scores add constraint game_scores_game_check check (game = any (array['streets','blocks','snake','2048','beatbird','geo','swing','four','bay','beat']));
