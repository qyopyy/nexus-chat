-- Let Nexus game invites name Fractured Stick.

alter table public.game_invites drop constraint if exists game_invites_game_check;
alter table public.game_invites add constraint game_invites_game_check
  check (game in ('streets', 'geo', 'four', 'flappy', 'classicstrike', 'globalstrike', 'beat', 'heroes', 'riftforge', 'southpark'));
