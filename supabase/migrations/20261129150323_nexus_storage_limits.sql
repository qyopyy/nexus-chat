create table if not exists public.nexus_storage_policy (
  id int primary key default 1 check (id = 1),
  default_bytes bigint check (default_bytes is null or default_bytes > 0),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into public.nexus_storage_policy (id, default_bytes) values (1, 5368709120) on conflict (id) do nothing;

create table if not exists public.nexus_storage_limits (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  unlimited boolean not null default false,
  limit_bytes bigint check (limit_bytes is null or limit_bytes > 0),
  note text check (note is null or char_length(note) <= 200),
  set_by uuid,
  updated_at timestamptz not null default now(),
  check (not (unlimited and limit_bytes is not null))
);

alter table public.nexus_storage_policy enable row level security;
alter table public.nexus_storage_limits enable row level security;
drop policy if exists nexus_storage_limits_own on public.nexus_storage_limits;
create policy nexus_storage_limits_own on public.nexus_storage_limits for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.nexus_storage_policy from anon, authenticated;
revoke all on public.nexus_storage_limits from anon;
revoke insert, update, delete on public.nexus_storage_limits from authenticated;

create or replace function public.storage_limit_info(p_user uuid)
returns table (limit_bytes bigint, source text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  o public.nexus_storage_limits;
  role_name text;
  prem boolean;
  fnd boolean;
  def bigint;
begin
  select * into o from public.nexus_storage_limits where user_id = p_user;
  if found then
    if o.unlimited then return query select null::bigint, 'custom-unlimited'::text; return; end if;
    if o.limit_bytes is not null then return query select o.limit_bytes, 'custom'::text; return; end if;
  end if;

  select site_role, (premium_until is not null and premium_until > now() and premium_tier is not null)
    into role_name, prem from public.profiles where id = p_user;
  if role_name in ('owner', 'admin', 'moderator', 'vip') then return query select null::bigint, 'role'::text; return; end if;
  if prem then return query select null::bigint, 'premium'::text; return; end if;

  select exists (
    select 1 from public.user_badges ub join public.badges b on b.id = ub.badge_id
    where ub.user_id = p_user and ub.revoked_at is null and b.key = 'founder'
  ) into fnd;
  if fnd then return query select null::bigint, 'founder'::text; return; end if;

  select default_bytes into def from public.nexus_storage_policy where id = 1;
  return query select def, 'default'::text;
end;
$$;
revoke all on function public.storage_limit_info(uuid) from public, anon, authenticated;

create or replace function public.vault_quota()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare used bigint; lim bigint;
begin
  if new.path not like new.owner_id::text || '/%' then raise exception 'Bad vault path'; end if;
  select i.limit_bytes into lim from public.storage_limit_info(new.owner_id) i;
  if lim is null then return new; end if;
  select coalesce(sum(bytes), 0) into used from public.vault_files where owner_id = new.owner_id;
  if used + new.bytes > lim then
    raise exception 'Your storage is full (% of % used). Ask an admin for more space or free some up.',
      pg_size_pretty(used), pg_size_pretty(lim);
  end if;
  return new;
end;
$$;

create or replace function public.vault_usage()
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'used', coalesce((select sum(bytes) from public.vault_files where owner_id = auth.uid()), 0),
    'limit', coalesce((select i.limit_bytes from public.storage_limit_info(auth.uid()) i), 109951162777600::bigint),
    'unlimited', (select i.limit_bytes is null from public.storage_limit_info(auth.uid()) i),
    'source', (select i.source from public.storage_limit_info(auth.uid()) i),
    'files', (select count(*) from public.vault_files where owner_id = auth.uid())
  );
$$;
revoke all on function public.vault_usage() from public, anon;
grant execute on function public.vault_usage() to authenticated;

create or replace function public.admin_storage_users(p_search text default '', p_limit int default 100)
returns table (
  id uuid, username text, display_name text, avatar_color text, avatar_url text, site_role text,
  used_bytes bigint, files bigint, limit_bytes bigint, source text,
  custom_bytes bigint, custom_unlimited boolean, note text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  return query
  select p.id, p.username, p.display_name, p.avatar_color, p.avatar_url, p.site_role,
         coalesce(v.used, 0)::bigint, coalesce(v.n, 0)::bigint,
         i.limit_bytes, i.source,
         l.limit_bytes, coalesce(l.unlimited, false), l.note
  from public.profiles p
  left join (select owner_id, sum(bytes) used, count(*) n from public.vault_files group by owner_id) v on v.owner_id = p.id
  left join public.nexus_storage_limits l on l.user_id = p.id
  cross join lateral public.storage_limit_info(p.id) i
  where coalesce(p_search, '') = ''
     or p.username ilike '%' || p_search || '%'
     or p.display_name ilike '%' || p_search || '%'
  order by coalesce(v.used, 0) desc, p.created_at
  limit least(greatest(p_limit, 1), 500);
end;
$$;

create or replace function public.admin_set_user_storage(p_user uuid, p_mode text, p_bytes bigint default null, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'User not found'; end if;
  if p_mode = 'default' then
    delete from public.nexus_storage_limits where user_id = p_user;
  elsif p_mode = 'unlimited' then
    insert into public.nexus_storage_limits (user_id, unlimited, limit_bytes, note, set_by, updated_at)
    values (p_user, true, null, left(p_note, 200), auth.uid(), now())
    on conflict (user_id) do update set unlimited = true, limit_bytes = null, note = excluded.note, set_by = excluded.set_by, updated_at = now();
  elsif p_mode = 'custom' then
    if p_bytes is null or p_bytes < 1048576 or p_bytes > 109951162777600 then raise exception 'Pick a size between 1 MB and 100 TB'; end if;
    insert into public.nexus_storage_limits (user_id, unlimited, limit_bytes, note, set_by, updated_at)
    values (p_user, false, p_bytes, left(p_note, 200), auth.uid(), now())
    on conflict (user_id) do update set unlimited = false, limit_bytes = excluded.limit_bytes, note = excluded.note, set_by = excluded.set_by, updated_at = now();
  else
    raise exception 'Unknown mode';
  end if;
  perform public.log_admin(p_user, 'set_storage', jsonb_build_object('mode', p_mode, 'bytes', p_bytes));
end;
$$;

create or replace function public.admin_storage_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare r jsonb;
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  select jsonb_build_object(
    'default_bytes', (select default_bytes from public.nexus_storage_policy where id = 1),
    'total_bytes', coalesce((select sum(bytes) from public.vault_files), 0),
    'files', (select count(*) from public.vault_files),
    'over_limit', (
      select count(*) from public.profiles p
      cross join lateral public.storage_limit_info(p.id) i
      where i.limit_bytes is not null
        and coalesce((select sum(bytes) from public.vault_files f where f.owner_id = p.id), 0) > i.limit_bytes
    )
  ) into r;
  return r;
end;
$$;

create or replace function public.admin_set_default_storage(p_bytes bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  if p_bytes is not null and (p_bytes < 1048576 or p_bytes > 109951162777600) then raise exception 'Pick a size between 1 MB and 100 TB'; end if;
  update public.nexus_storage_policy set default_bytes = p_bytes, updated_at = now(), updated_by = auth.uid() where id = 1;
  perform public.log_admin(null, 'set_default_storage', jsonb_build_object('bytes', p_bytes));
end;
$$;

revoke all on function public.admin_storage_users(text, int), public.admin_set_user_storage(uuid, text, bigint, text),
  public.admin_storage_overview(), public.admin_set_default_storage(bigint) from public, anon;
grant execute on function public.admin_storage_users(text, int), public.admin_set_user_storage(uuid, text, bigint, text),
  public.admin_storage_overview(), public.admin_set_default_storage(bigint) to authenticated;
