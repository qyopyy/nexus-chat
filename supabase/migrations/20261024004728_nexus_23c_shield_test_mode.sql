create or replace function public.shield_check(p_hashes int[], p_times int[], p_context text, p_as uuid default null, p_sha256 text default null)
returns table (work_id uuid, title text, artist text, owner_id uuid, score int)
language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
begin
  if who is null then raise exception 'Sign in first'; end if;
  if p_as is not null and public.my_rank() >= 3 then who := p_as; end if;
  if cardinality(p_hashes) <> cardinality(p_times) or cardinality(p_hashes) > 12000 then raise exception 'Bad fingerprint'; end if;
  return query
  with q as (select x.h, x.t from unnest(p_hashes, p_times) as x(h, t)),
  live as (
    select w.id, w.title, w.artist, w.owner_id, w.sha256 from public.shield_works w
    where w.status = 'locked' and (w.unlock_at is null or w.unlock_at > now())
      -- the test tool also shows your own songs; real uploads skip the owner and allowed people
      and (p_context = 'tool' or (w.owner_id <> who and not (who = any (w.allow_users))))
  ),
  m as (select s.work_id as wid, (s.t - q.t) / 2 as b, q.h from q join public.shield_hashes s on s.hash = q.h where s.work_id in (select id from live)),
  bins as (select m.wid, m.b, count(distinct m.h)::int as c from m group by 1, 2),
  best as (select bins.wid, max(bins.c)::int as c from bins group by 1),
  sc as (
    select l.id, l.title, l.artist, l.owner_id,
           greatest(coalesce(be.c, 0), case when p_sha256 is not null and l.sha256 = p_sha256 then 1000 else 0 end)::int as s
    from live l left join best be on be.wid = l.id
  )
  select sc.id, sc.title, sc.artist, sc.owner_id, sc.s from sc where sc.s >= 60 order by sc.s desc limit 3;
end;
$$;
revoke execute on function public.shield_check(int[], int[], text, uuid, text) from public, anon;
grant execute on function public.shield_check(int[], int[], text, uuid, text) to authenticated;
