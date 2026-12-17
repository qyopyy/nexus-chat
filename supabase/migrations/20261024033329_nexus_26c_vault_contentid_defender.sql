-- ================================================================ My Vault (everyone)
insert into storage.buckets (id, name, public, file_size_limit) values ('user-vault', 'user-vault', false, 2147483648)
on conflict (id) do nothing;

create policy "user vault own read" on storage.objects for select to authenticated
  using (bucket_id = 'user-vault' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "user vault own insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'user-vault' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "user vault own update" on storage.objects for update to authenticated
  using (bucket_id = 'user-vault' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "user vault own remove" on storage.objects for delete to authenticated
  using (bucket_id = 'user-vault' and (storage.foldername(name))[1] = (select auth.uid())::text);

create or replace function public.vault_limit(p_tier int)
returns bigint language sql immutable set search_path = '' as $$
  select case when p_tier >= 4 then 200::bigint when p_tier = 3 then 50 when p_tier = 2 then 20 when p_tier = 1 then 5 else 1 end * 1073741824;
$$;

create table if not exists public.vault_files (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  path       text not null unique,
  name       text not null check (char_length(name) between 1 and 300),
  mime       text,
  bytes      bigint not null default 0 check (bytes >= 0),
  folder     text not null default '' check (char_length(folder) <= 100),
  note       text check (char_length(note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists vault_files_owner_idx on public.vault_files (owner_id, created_at desc);
alter table public.vault_files enable row level security;
create policy "vault files own read" on public.vault_files for select to authenticated using (owner_id = (select auth.uid()));
create policy "vault files own insert" on public.vault_files for insert to authenticated with check (owner_id = (select auth.uid()) and not public.is_banned());
create policy "vault files own update" on public.vault_files for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "vault files own remove" on public.vault_files for delete to authenticated using (owner_id = (select auth.uid()));
grant select, insert, update, delete on public.vault_files to authenticated;

create or replace function public.vault_quota()
returns trigger language plpgsql security definer set search_path = '' as $$
declare used bigint; lim bigint := public.vault_limit(public.tier_of(new.owner_id));
begin
  if new.path not like new.owner_id::text || '/%' then raise exception 'Bad vault path'; end if;
  select coalesce(sum(bytes), 0) into used from public.vault_files where owner_id = new.owner_id;
  if used + new.bytes > lim then
    raise exception 'Your vault is full (% GB) — upgrade your plan for more space', lim / 1073741824;
  end if;
  return new;
end;
$$;
create trigger vault_files_quota before insert on public.vault_files for each row execute function public.vault_quota();

create or replace function public.vault_usage()
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object('used', coalesce((select sum(bytes) from public.vault_files where owner_id = auth.uid()), 0),
                           'limit', public.vault_limit(public.my_tier()),
                           'files', (select count(*) from public.vault_files where owner_id = auth.uid()));
$$;

create table if not exists public.vault_shares (
  id            uuid primary key default gen_random_uuid(),
  file_id       uuid not null references public.vault_files (id) on delete cascade,
  owner_id      uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  token         text not null unique default replace(replace(replace(encode(extensions.gen_random_bytes(15), 'base64'), '+', 'x'), '/', 'y'), '=', ''),
  expires_at    timestamptz,
  max_downloads int check (max_downloads is null or max_downloads between 1 and 100000),
  downloads     int not null default 0,
  views         int not null default 0,
  pass_hash     text,
  allow_download boolean not null default true,
  revoked       boolean not null default false,
  last_at       timestamptz,
  created_at    timestamptz not null default now()
);
create index if not exists vault_shares_file_idx on public.vault_shares (file_id);
create index if not exists vault_shares_owner_idx on public.vault_shares (owner_id);
alter table public.vault_shares enable row level security;
create policy "vault shares own read" on public.vault_shares for select to authenticated using (owner_id = (select auth.uid()));
create policy "vault shares own update" on public.vault_shares for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "vault shares own remove" on public.vault_shares for delete to authenticated using (owner_id = (select auth.uid()));
grant select, update, delete on public.vault_shares to authenticated;

create or replace function public.vault_share_create(p_file uuid, p_expires timestamptz default null, p_max int default null, p_password text default null, p_download boolean default true)
returns public.vault_shares language plpgsql security definer set search_path = '' as $$
declare s public.vault_shares;
begin
  if not exists (select 1 from public.vault_files where id = p_file and owner_id = auth.uid()) then raise exception 'File not found'; end if;
  if (select count(*) from public.vault_shares where owner_id = auth.uid() and not revoked) >= 500 then raise exception 'Too many share links — revoke some first'; end if;
  insert into public.vault_shares (file_id, owner_id, expires_at, max_downloads, pass_hash, allow_download)
  values (p_file, auth.uid(), p_expires, p_max,
          case when nullif(trim(coalesce(p_password, '')), '') is null then null else extensions.crypt(p_password, extensions.gen_salt('bf')) end,
          coalesce(p_download, true))
  returning * into s;
  return s;
end;
$$;

create or replace function public.vault_share_resolve(p_token text, p_password text default null, p_count text default null)
returns json language plpgsql security definer set search_path = '' as $$
declare s public.vault_shares; f public.vault_files; who text;
begin
  select * into s from public.vault_shares where token = p_token;
  if s.id is null or s.revoked then return json_build_object('ok', false, 'reason', 'missing'); end if;
  select * into f from public.vault_files where id = s.file_id;
  if f.id is null then return json_build_object('ok', false, 'reason', 'missing'); end if;
  select coalesce(display_name, username) into who from public.profiles where id = s.owner_id;
  if s.expires_at is not null and s.expires_at < now() then return json_build_object('ok', false, 'reason', 'expired', 'name', f.name); end if;
  if s.max_downloads is not null and s.downloads >= s.max_downloads then return json_build_object('ok', false, 'reason', 'used_up', 'name', f.name); end if;
  if p_count is null then
    update public.vault_shares set views = views + 1, last_at = now() where id = s.id;
    return json_build_object('ok', true, 'name', f.name, 'mime', f.mime, 'bytes', f.bytes, 'owner', who, 'password', s.pass_hash is not null,
                             'download', s.allow_download, 'expires_at', s.expires_at, 'left', case when s.max_downloads is null then null else s.max_downloads - s.downloads end);
  end if;
  if s.pass_hash is not null and (p_password is null or extensions.crypt(p_password, s.pass_hash) <> s.pass_hash) then
    return json_build_object('ok', false, 'reason', 'password', 'name', f.name);
  end if;
  if p_count = 'download' and not s.allow_download then return json_build_object('ok', false, 'reason', 'no_download', 'name', f.name); end if;
  update public.vault_shares set downloads = downloads + case when p_count = 'download' then 1 else 0 end, last_at = now() where id = s.id;
  return json_build_object('ok', true, 'path', f.path, 'name', f.name, 'mime', f.mime);
end;
$$;

-- ================================================================ /release/<code> + Shield 360 for releases
alter table public.dist_releases add column if not exists link_code text unique default lower(substr(replace(replace(replace(encode(extensions.gen_random_bytes(9), 'base64'), '+', ''), '/', ''), '=', ''), 1, 10));
alter table public.dist_releases add column if not exists shield_auto boolean not null default true;
alter table public.dist_tracks add column if not exists shield_work uuid references public.shield_works (id) on delete set null;
create index if not exists dist_tracks_shield_idx on public.dist_tracks (shield_work);

create or replace function public.release_by_code(p_code text)
returns uuid language sql stable security definer set search_path = '' as $$
  select r.id from public.dist_releases r
  where r.link_code = lower(trim(p_code)) and (r.owner_id = auth.uid() or public.can_review())
  limit 1;
$$;

-- ================================================================ Content ID
alter table public.shield_works add column if not exists policy text not null default 'block' check (policy in ('block', 'track'));
alter table public.shield_works add column if not exists content_id boolean not null default true;

create table if not exists public.content_claims (
  id           bigint generated always as identity primary key,
  work_id      uuid not null references public.shield_works (id) on delete cascade,
  owner_id     uuid not null references public.profiles (id) on delete cascade,
  uploader_id  uuid references public.profiles (id) on delete set null,
  context      text not null,
  score        int not null default 0,
  status       text not null default 'open' check (status in ('open', 'released', 'disputed', 'upheld')),
  dispute_note text check (char_length(dispute_note) <= 1000),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists content_claims_owner_idx on public.content_claims (owner_id, created_at desc);
create index if not exists content_claims_uploader_idx on public.content_claims (uploader_id, created_at desc);
create index if not exists content_claims_work_idx on public.content_claims (work_id, uploader_id, created_at desc);
alter table public.content_claims enable row level security;
create policy "claims read" on public.content_claims for select to authenticated
  using (owner_id = (select auth.uid()) or uploader_id = (select auth.uid()) or public.my_rank() >= 3);
grant select on public.content_claims to authenticated;

create or replace function public.claim_set(p_claim bigint, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.content_claims; conv uuid;
begin
  select * into c from public.content_claims where id = p_claim;
  if c.id is null or (c.owner_id <> auth.uid() and public.my_rank() < 3) then raise exception 'Claim not found'; end if;
  if p_status not in ('released', 'upheld', 'open') then raise exception 'Bad status'; end if;
  update public.content_claims set status = p_status, updated_at = now() where id = p_claim;
  if c.uploader_id is not null and p_status in ('released', 'upheld') then
    conv := public.dm_between('00000000-0000-4000-8000-00000000b001', c.uploader_id);
    perform public.bot_say('00000000-0000-4000-8000-00000000b001', conv,
      format('🎯 Content ID: the claim on your %s upload (“%s”) was %s by the rights owner.', c.context,
             (select title from public.shield_works where id = c.work_id), case when p_status = 'released' then 'released ✅' else 'upheld' end));
  end if;
end;
$$;

create or replace function public.claim_dispute(p_claim bigint, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.content_claims; conv uuid;
begin
  select * into c from public.content_claims where id = p_claim;
  if c.id is null or c.uploader_id <> auth.uid() then raise exception 'Claim not found'; end if;
  if c.status <> 'open' then raise exception 'This claim can''t be disputed now'; end if;
  update public.content_claims set status = 'disputed', dispute_note = left(trim(coalesce(p_note, '')), 1000), updated_at = now() where id = p_claim;
  conv := public.dm_between('00000000-0000-4000-8000-00000000b001', c.owner_id);
  perform public.bot_say('00000000-0000-4000-8000-00000000b001', conv,
    format('⚖️ Content ID dispute on “%s”: %s — review it in Studio → Content ID.', (select title from public.shield_works where id = c.work_id), left(coalesce(p_note, ''), 300)));
end;
$$;

create or replace function public.shield_check(p_hashes integer[], p_times integer[], p_context text, p_as uuid default null, p_sha256 text default null)
returns table(work_id uuid, title text, artist text, owner_id uuid, score integer)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  who uuid := auth.uid();
  r record;
  conv uuid;
  uname text;
begin
  if who is null then raise exception 'Sign in first'; end if;
  if p_as is not null and public.my_rank() >= 3 then who := p_as; end if;
  if cardinality(p_hashes) <> cardinality(p_times) or cardinality(p_hashes) > 12000 then raise exception 'Bad fingerprint'; end if;
  for r in
    with q as (select x.h, x.t from unnest(p_hashes, p_times) as x(h, t)),
    cand as (
      select w.id, w.title, w.artist, w.owner_id, w.sha256, w.content_id,
             (w.policy = 'block' and w.status = 'locked' and (w.unlock_at is null or w.unlock_at > now())) as blocks
      from public.shield_works w
      where p_context = 'tool' or (w.owner_id <> who and not (who = any (w.allow_users)))
    ),
    act as (select cand.* from cand where cand.blocks or cand.content_id or p_context = 'tool'),
    m as (select s.work_id as wid, (s.t - q.t) / 2 as b, q.h from q join public.shield_hashes s on s.hash = q.h where s.work_id in (select act.id from act)),
    bins as (select m.wid, m.b, count(distinct m.h)::int as c from m group by 1, 2),
    best as (select bins.wid, max(bins.c)::int as c from bins group by 1),
    sc as (
      select a.id, a.title, a.artist, a.owner_id, a.blocks, a.content_id,
             greatest(coalesce(be.c, 0), case when p_sha256 is not null and a.sha256 = p_sha256 then 1000 else 0 end)::int as s
      from act a left join best be on be.wid = a.id
    )
    select sc.* from sc where sc.s >= 60 order by sc.s desc limit 5
  loop
    if r.blocks or p_context = 'tool' then
      work_id := r.id; title := r.title; artist := r.artist; owner_id := r.owner_id; score := r.s;
      return next;
    elsif r.content_id then
      if not exists (select 1 from public.content_claims cc where cc.work_id = r.id and cc.uploader_id = who and cc.context = p_context and cc.created_at > now() - interval '1 day') then
        insert into public.content_claims (work_id, owner_id, uploader_id, context, score) values (r.id, r.owner_id, who, p_context, r.s);
        select coalesce(p.username, 'someone') into uname from public.profiles p where p.id = who;
        conv := public.dm_between('00000000-0000-4000-8000-00000000b001', r.owner_id);
        perform public.bot_say('00000000-0000-4000-8000-00000000b001', conv,
          format('🎯 Content ID match: “%s” was used in a %s upload by @%s (score %s). Review it in Studio → Content ID.', r.title, p_context, uname, r.s));
      end if;
    end if;
  end loop;
end;
$$;

-- ================================================================ Profile Defender
create table if not exists public.defender_watch (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  spotify_id text not null check (spotify_id ~ '^[A-Za-z0-9]{10,40}$'),
  name       text,
  image      text,
  snapshot   jsonb not null default '{}'::jsonb,
  known      text[] not null default '{}',
  alerts_on  boolean not null default true,
  last_scan  timestamptz,
  created_at timestamptz not null default now(),
  unique (owner_id, spotify_id)
);
alter table public.defender_watch enable row level security;
create policy "defender own read" on public.defender_watch for select to authenticated using (owner_id = (select auth.uid()));
create policy "defender own update" on public.defender_watch for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "defender own remove" on public.defender_watch for delete to authenticated using (owner_id = (select auth.uid()));
grant select, update, delete on public.defender_watch to authenticated;

create table if not exists public.defender_alerts (
  id         bigint generated always as identity primary key,
  watch_id   uuid not null references public.defender_watch (id) on delete cascade,
  owner_id   uuid not null references public.profiles (id) on delete cascade,
  kind       text not null check (kind in ('new_release', 'name', 'image', 'removed')),
  item       jsonb not null default '{}'::jsonb,
  status     text not null default 'new' check (status in ('new', 'mine', 'not_mine', 'reported')),
  created_at timestamptz not null default now()
);
create index if not exists defender_alerts_owner_idx on public.defender_alerts (owner_id, created_at desc);
create index if not exists defender_alerts_watch_idx on public.defender_alerts (watch_id);
alter table public.defender_alerts enable row level security;
create policy "defender alerts own read" on public.defender_alerts for select to authenticated using (owner_id = (select auth.uid()));
create policy "defender alerts own update" on public.defender_alerts for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
grant select, update on public.defender_alerts to authenticated;

create or replace function public.defender_limit(p_tier int)
returns int language sql immutable set search_path = '' as $$
  select case when p_tier >= 4 then 50 when p_tier = 3 then 10 when p_tier = 2 then 5 when p_tier = 1 then 2 else 1 end;
$$;

revoke execute on function public.vault_share_resolve(text, text, text) from public, anon, authenticated;
grant execute on function public.vault_share_resolve(text, text, text) to service_role;
revoke execute on function public.vault_quota() from public, anon;
grant execute on function public.vault_usage(), public.vault_share_create(uuid, timestamptz, int, text, boolean), public.release_by_code(text),
  public.claim_set(bigint, text), public.claim_dispute(bigint, text), public.vault_limit(int), public.defender_limit(int) to authenticated;
revoke execute on function public.vault_usage(), public.vault_share_create(uuid, timestamptz, int, text, boolean), public.release_by_code(text),
  public.claim_set(bigint, text), public.claim_dispute(bigint, text) from anon;

select cron.schedule('nexus-profile-defender', '17 */3 * * *', $c$
  select net.http_post(
    url := 'https://fcnabeudhdlugruqzezn.supabase.co/functions/v1/defender',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', (select secret from public.push_config where id = 1)),
    body := '{"action":"scan_all"}'::jsonb,
    timeout_milliseconds := 120000);
$c$);
