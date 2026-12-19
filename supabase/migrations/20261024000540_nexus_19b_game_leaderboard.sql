create or replace function public.game_leaderboard(p_game text, p_limit int default 20)
returns table (user_id uuid, best int, at timestamptz)
language sql stable security definer set search_path = '' as $$
  select b.user_id, b.score, b.created_at from (
    select distinct on (s.user_id) s.user_id, s.score, s.created_at
    from public.game_scores s
    where s.game = p_game
    order by s.user_id, s.score desc, s.created_at
  ) b
  order by b.score desc, b.created_at
  limit least(greatest(p_limit, 1), 100)
$$;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
