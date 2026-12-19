-- Shield can turn itself off. Admins pick 1 hour, 6 hours, 24 hours, or leave it on until they stop it.

alter table public.site_notices
  add column if not exists expires_at timestamptz;

create or replace function public.shield_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select n.active and (n.expires_at is null or n.expires_at > now())
    from public.site_notices n
    where n.id = 'shield'
  ), false);
$$;

revoke all on function public.shield_active() from public;
grant execute on function public.shield_active() to anon, authenticated;

create or replace function public.set_traffic_shield(p_on boolean, p_hours int default 1)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  until_at timestamptz;
begin
  if public.my_rank() < 3 then
    raise exception 'Admins only';
  end if;
  if p_on and p_hours is not null and p_hours not in (0, 1, 6, 24) then
    raise exception 'Choose 1 hour, 6 hours, 24 hours, or until you turn it off';
  end if;
  until_at := case
    when p_on and coalesce(p_hours, 1) > 0 then now() + make_interval(hours => p_hours)
    else null
  end;
  insert into public.site_notices (id, body, active, author_id, updated_at, expires_at)
  values (
    'shield',
    'Nexus is in protection mode. Heavy traffic is paused so the site can stay up. Try again shortly.',
    p_on,
    auth.uid(),
    now(),
    until_at
  )
  on conflict (id) do update
    set active = excluded.active,
        author_id = excluded.author_id,
        updated_at = now(),
        expires_at = excluded.expires_at;
  insert into public.admin_actions (actor_id, action, detail)
  values (
    auth.uid(),
    case when p_on then 'shield_on' else 'shield_off' end,
    jsonb_build_object('hours', p_hours, 'until', until_at)
  );
  return until_at;
end;
$$;

revoke all on function public.set_traffic_shield(boolean, int) from public, anon;
grant execute on function public.set_traffic_shield(boolean, int) to authenticated;

create or replace function public.rotate_community_bot_token(p_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  token text;
begin
  if me is null then raise exception 'Sign in first'; end if;
  if not exists (
    select 1 from public.community_bots b
    where b.id = p_id and (b.owner_id = me or public.my_rank() >= 3)
  ) then
    raise exception 'Not your bot';
  end if;
  token := encode(extensions.gen_random_bytes(24), 'hex');
  update public.community_bots set webhook_token = token, updated_at = now() where id = p_id;
  return token;
end;
$$;

revoke all on function public.rotate_community_bot_token(uuid) from public, anon;
grant execute on function public.rotate_community_bot_token(uuid) to authenticated;
