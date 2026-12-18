-- Developer applications. Members apply; admins accept them before they can create bots.
-- Staff (rank 2 and up) can create bots without an application.

create table if not exists public.developer_applications (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  note text not null check (char_length(note) between 8 and 400),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'denied')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewer_id uuid references public.profiles (id)
);

alter table public.developer_applications enable row level security;
revoke all on public.developer_applications from public, anon, authenticated;
grant select on public.developer_applications to authenticated;

drop policy if exists developer_applications_read on public.developer_applications;
create policy developer_applications_read on public.developer_applications
  for select to authenticated
  using (user_id = (select auth.uid()) or public.my_rank() >= 3);

create or replace function public.developer_status()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when auth.uid() is null then 'none'
    when public.my_rank() >= 2 then 'accepted'
    else coalesce((select status from public.developer_applications where user_id = auth.uid()), 'none')
  end;
$$;
revoke all on function public.developer_status() from public, anon;
grant execute on function public.developer_status() to authenticated;

create or replace function public.apply_developer(p_note text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  clean text := left(btrim(coalesce(p_note, '')), 400);
  row public.developer_applications;
begin
  if me is null then raise exception 'Sign in first'; end if;
  if public.is_banned() then raise exception 'You are banned'; end if;
  if public.my_rank() >= 2 then return 'accepted'; end if;
  if char_length(clean) < 8 then raise exception 'Tell us a little more (at least 8 characters)'; end if;
  select * into row from public.developer_applications where user_id = me;
  if row.status = 'accepted' then return 'accepted'; end if;
  if row.status = 'pending' then return 'pending'; end if;
  if row.status = 'denied' and row.reviewed_at > now() - interval '1 day' then
    raise exception 'You can apply again tomorrow';
  end if;
  insert into public.developer_applications (user_id, note, status, created_at, reviewed_at, reviewer_id)
  values (me, clean, 'pending', now(), null, null)
  on conflict (user_id) do update
    set note = excluded.note, status = 'pending', created_at = now(), reviewed_at = null, reviewer_id = null;
  return 'pending';
end;
$$;
revoke all on function public.apply_developer(text) from public, anon;
grant execute on function public.apply_developer(text) to authenticated;

create or replace function public.review_developer(p_user uuid, p_accept boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  next_status text := case when p_accept then 'accepted' else 'denied' end;
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  if p_user is null or not exists (select 1 from public.developer_applications where user_id = p_user) then
    raise exception 'No application';
  end if;
  update public.developer_applications
    set status = next_status, reviewed_at = now(), reviewer_id = auth.uid()
    where user_id = p_user;
  return next_status;
end;
$$;
revoke all on function public.review_developer(uuid, boolean) from public, anon;
grant execute on function public.review_developer(uuid, boolean) to authenticated;

create or replace function public.create_community_bot(
  p_slug text, p_name text, p_description text default '', p_color text default '#5865F2', p_commands jsonb default '[]'::jsonb
)
returns public.community_bots
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  row public.community_bots;
  slug text := lower(trim(p_slug));
begin
  if me is null then raise exception 'Sign in first'; end if;
  if public.is_banned() then raise exception 'You are banned'; end if;
  if public.my_rank() < 2 and coalesce((select status from public.developer_applications where user_id = me), '') <> 'accepted' then
    raise exception 'Apply for developer mode and wait for an admin to accept you';
  end if;
  if (select count(*) from public.community_bots where owner_id = me) >= 10 then
    raise exception 'You can have up to 10 bots';
  end if;
  if slug !~ '^[a-z0-9][a-z0-9_-]{1,30}$' then raise exception 'Slug: 2–31 chars, letters/numbers/_/-'; end if;
  if exists (select 1 from public.community_bots where community_bots.slug = slug) then
    raise exception 'That bot link is taken';
  end if;
  if exists (select 1 from public.profiles where username = slug) then
    raise exception 'That name is already a username';
  end if;
  if jsonb_typeof(coalesce(p_commands, '[]'::jsonb)) <> 'array' then raise exception 'Commands must be a list'; end if;
  if jsonb_array_length(coalesce(p_commands, '[]'::jsonb)) > 25 then raise exception 'Max 25 commands'; end if;
  insert into public.community_bots (owner_id, slug, name, description, color, commands, webhook_token)
  values (
    me, slug, left(trim(p_name), 64), left(coalesce(p_description, ''), 280),
    coalesce(nullif(trim(p_color), ''), '#5865F2'), coalesce(p_commands, '[]'::jsonb),
    encode(extensions.gen_random_bytes(24), 'hex')
  )
  returning * into row;
  return row;
end;
$$;
revoke all on function public.create_community_bot(text, text, text, text, jsonb) from public, anon;
grant execute on function public.create_community_bot(text, text, text, text, jsonb) to authenticated;
