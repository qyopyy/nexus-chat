-- Nexus Shield 360: owners register songs (audio fingerprints + original in a private vault);
-- uploads anywhere in Nexus that match a locked song are blocked until it's unlocked.
create table if not exists public.shield_works (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references public.profiles (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 200),
  artist      text check (char_length(artist) <= 200),
  isrc        text check (isrc is null or isrc ~ '^[A-Z]{2}[A-Z0-9]{3}[0-9]{7}$'),
  status      text not null default 'locked' check (status in ('locked', 'unlocked')),
  unlock_at   timestamptz,
  allow_users uuid[] not null default '{}' check (cardinality(allow_users) <= 50),
  file_path   text check (char_length(file_path) <= 400),
  file_name   text check (char_length(file_name) <= 300),
  bytes       bigint,
  duration    real,
  sha256      text check (char_length(sha256) = 64),
  hash_count  int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists shield_works_owner_idx on public.shield_works (owner_id, created_at desc);
alter table public.shield_works enable row level security;
create policy "shield works read" on public.shield_works for select to authenticated using (owner_id = (select auth.uid()) or public.my_rank() >= 3);
create policy "shield works insert" on public.shield_works for insert to authenticated
  with check (owner_id = (select auth.uid()) and hash_count = 0 and not public.is_banned());
create policy "shield works update" on public.shield_works for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "shield works remove" on public.shield_works for delete to authenticated using (owner_id = (select auth.uid()) or public.my_rank() >= 3);

create or replace function public.protect_shield_columns()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('nexus.admin_write', true), '') = 'on' or auth.uid() is null then return new; end if;
  if new.hash_count is distinct from old.hash_count or new.owner_id is distinct from old.owner_id or new.sha256 is distinct from old.sha256 then
    raise exception 'Use Shield actions for that';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger protect_shield before update on public.shield_works for each row execute function public.protect_shield_columns();

-- fingerprint landmarks (24-bit hash + frame time), only reachable through the RPCs below
create table if not exists public.shield_hashes (
  hash    int not null,
  work_id uuid not null references public.shield_works (id) on delete cascade,
  t       int not null
);
create index if not exists shield_hashes_hash_idx on public.shield_hashes (hash);
create index if not exists shield_hashes_work_idx on public.shield_hashes (work_id);
alter table public.shield_hashes enable row level security;

-- blocked upload attempts (owners see who tried)
create table if not exists public.shield_events (
  id       bigint generated always as identity primary key,
  work_id  uuid not null references public.shield_works (id) on delete cascade,
  user_id  uuid references public.profiles (id) on delete set null,
  context  text not null check (context in ('chat', 'video', 'release', 'space', 'tool', 'send')),
  score    int not null,
  at       timestamptz not null default now()
);
create index if not exists shield_events_work_idx on public.shield_events (work_id, at desc);
create index if not exists shield_events_user_idx on public.shield_events (user_id);
alter table public.shield_events enable row level security;
create policy "shield events read" on public.shield_events for select to authenticated using (
  public.my_rank() >= 3 or exists (select 1 from public.shield_works w where w.id = work_id and w.owner_id = (select auth.uid()))
);

create or replace function public.shield_add_hashes(p_work uuid, p_hashes int[], p_times int[], p_sha256 text default null)
returns int language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  if not exists (select 1 from public.shield_works where id = p_work and owner_id = auth.uid()) then raise exception 'Not your song'; end if;
  if cardinality(p_hashes) <> cardinality(p_times) or cardinality(p_hashes) > 20000 then raise exception 'Bad fingerprint batch'; end if;
  if (select hash_count from public.shield_works where id = p_work) + cardinality(p_hashes) > 400000 then raise exception 'Fingerprint too large'; end if;
  insert into public.shield_hashes (hash, work_id, t) select h, p_work, t from unnest(p_hashes, p_times) as x(h, t);
  perform set_config('nexus.admin_write', 'on', true);
  update public.shield_works set hash_count = hash_count + cardinality(p_hashes), sha256 = coalesce(p_sha256, sha256) where id = p_work returning hash_count into n;
  perform set_config('nexus.admin_write', 'off', true);
  return n;
end;
$$;

-- does this audio match a locked song? (exempt: its owner, allowed users, unlocked / past unlock date)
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
  with q as (select h, t from unnest(p_hashes, p_times) as x(h, t)),
  live as (
    select w.* from public.shield_works w
    where w.status = 'locked' and (w.unlock_at is null or w.unlock_at > now())
      and w.owner_id <> who and not (who = any (w.allow_users))
  ),
  m as (select s.work_id, s.t - q.t as d from q join public.shield_hashes s on s.hash = q.h join live l on l.id = s.work_id),
  bins as (select m.work_id, m.d / 2 as b, count(*)::int as c from m group by 1, 2),
  best as (select b.work_id, max(b.c)::int as c from bins b group by 1),
  exact as (select l.id as work_id, 1000 as c from live l where p_sha256 is not null and l.sha256 = p_sha256)
  select l.id, l.title, l.artist, l.owner_id, greatest(coalesce(be.c, 0), coalesce(ex.c, 0))::int
  from live l
  left join best be on be.work_id = l.id
  left join exact ex on ex.work_id = l.id
  where greatest(coalesce(be.c, 0), coalesce(ex.c, 0)) >= 20
  order by 5 desc
  limit 3;
end;
$$;

create or replace function public.shield_log(p_work uuid, p_context text, p_score int)
returns void language sql security definer set search_path = '' as $$
  insert into public.shield_events (work_id, user_id, context, score)
  select p_work, auth.uid(), p_context, least(greatest(p_score, 0), 100000)
  where exists (select 1 from public.shield_works where id = p_work) and p_context <> 'tool';
$$;

-- private vault for the originals (owner only — not even admins can download)
insert into storage.buckets (id, name, public, file_size_limit)
values ('shield-vault', 'shield-vault', false, 1073741824)
on conflict (id) do nothing;
create policy "shield vault upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'shield-vault' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "shield vault read" on storage.objects for select to authenticated
  using (bucket_id = 'shield-vault' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "shield vault remove" on storage.objects for delete to authenticated
  using (bucket_id = 'shield-vault' and (storage.foldername(name))[1] = (select auth.uid())::text);

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.expired_messages(int) from authenticated;
