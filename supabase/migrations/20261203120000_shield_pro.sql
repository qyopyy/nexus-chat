-- Shield 360 Pro: one enrollment turns on ACRCloud, Audible Magic, Instagram video,
-- a global ISRC block, and Spotify (the ISRC stores use).

alter table public.shield_works
  add column if not exists pro boolean not null default false,
  add column if not exists pro_layers text[] not null default '{}'::text[];

alter table public.shield_works drop constraint if exists shield_works_pro_layers_check;
alter table public.shield_works add constraint shield_works_pro_layers_check
  check (pro_layers <@ array['acr','audible','instagram','isrc','spotify']::text[]);

create or replace function public.shield_pro_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.my_rank() >= 3
    or exists (select 1 from public.profiles where id = (select auth.uid()) and site_role = 'vip')
    or public.my_tier() >= 2;
$$;

create or replace function public.shield_add_pro(p_work uuid)
returns public.shield_works
language plpgsql
security definer
set search_path = ''
as $$
declare
  row public.shield_works;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if not public.shield_pro_member() then raise exception 'Shield 360 Pro is for Premium, VIP, and admins'; end if;
  update public.shield_works as w set
    pro = true,
    pro_layers = array['acr','audible','instagram','isrc','spotify']::text[],
    block_where = (
      select coalesce(array_agg(distinct item), array['video','short','sound','release','send']::text[])
      from unnest(w.block_where || array['video','short','sound','release','send']::text[]) as item
    )
  where w.id = p_work and w.owner_id = (select auth.uid())
  returning * into row;
  if row.id is null then raise exception 'Not your song'; end if;
  return row;
end;
$$;

create or replace function public.shield_pro_block(p_isrc text, p_layers text[], p_context text)
returns table(work_id uuid, title text, artist text, owner_id uuid, score integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  who uuid := (select auth.uid());
  code text := upper(regexp_replace(coalesce(p_isrc, ''), '[^A-Z0-9]', '', 'g'));
begin
  if who is null or code !~ '^[A-Z]{2}[A-Z0-9]{3}[0-9]{7}$' then return; end if;
  return query
  select w.id, w.title, w.artist, w.owner_id, 1000
  from public.shield_works w
  where w.isrc = code
    and w.pro
    and w.pro_layers && coalesce(p_layers, '{}'::text[])
    and w.status = 'locked'
    and (w.unlock_at is null or w.unlock_at > now())
    and w.owner_id <> who
    and not (who = any (w.allow_users))
  limit 1;
end;
$$;

revoke all on function public.shield_pro_member() from public, anon;
revoke all on function public.shield_add_pro(uuid) from public, anon;
revoke all on function public.shield_pro_block(text, text[], text) from public, anon;
grant execute on function public.shield_pro_member() to authenticated;
grant execute on function public.shield_add_pro(uuid) to authenticated;
grant execute on function public.shield_pro_block(text, text[], text) to authenticated;
