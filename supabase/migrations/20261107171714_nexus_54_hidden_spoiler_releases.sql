alter table public.messages add column if not exists hidden boolean not null default false;
alter table public.messages add column if not exists spoiler boolean not null default false;

alter table public.profiles drop constraint if exists profiles_links_check;
alter table public.profiles add constraint profiles_links_check check (jsonb_typeof(links) = 'array' and jsonb_array_length(links) <= 30) not valid;
alter table public.profiles validate constraint profiles_links_check;

create table if not exists public.app_releases (
  build text primary key check (char_length(build) between 3 and 64 and build ~ '^[A-Za-z0-9._-]+$'),
  source text not null default 'client' check (source in ('client', 'vercel')),
  created_at timestamptz not null default now()
);
alter table public.app_releases enable row level security;
revoke all on public.app_releases from anon, authenticated;
grant select on public.app_releases to anon, authenticated;
drop policy if exists "releases are public" on public.app_releases;
create policy "releases are public" on public.app_releases for select to anon, authenticated using (true);

create or replace function public.announce_release(p_build text, p_source text default 'client')
returns boolean language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if p_build is null or char_length(p_build) not between 3 and 64 or p_build !~ '^[A-Za-z0-9._-]+$' then return false; end if;
  if (select count(*) from public.app_releases where created_at > now() - interval '1 hour') >= 30 then return false; end if;
  insert into public.app_releases (build, source) values (p_build, case when p_source = 'vercel' then 'vercel' else 'client' end)
  on conflict (build) do nothing;
  get diagnostics n = row_count;
  delete from public.app_releases where created_at < now() - interval '30 days';
  return n > 0;
end $$;
revoke execute on function public.announce_release(text, text) from public;
grant execute on function public.announce_release(text, text) to anon, authenticated, service_role;

do $$ begin
  alter publication supabase_realtime add table public.app_releases;
exception when duplicate_object then null;
end $$;
