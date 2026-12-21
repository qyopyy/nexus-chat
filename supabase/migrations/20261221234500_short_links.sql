-- Link shortener (1.34.0): Apps → Link shortener creates
-- nexusproject.cc/s/<code> links. Codes are 5–10 chars (vault share
-- tokens on the same /s/ path are hex, 16+ chars, so they never clash).
-- Owners manage only their own rows (RLS). The public redirect resolves
-- a code through resolve_short_link(), a security-definer RPC that
-- returns the target and counts the click — there is deliberately no
-- public select policy, so the table itself is never listable.
-- Idempotent. Apply in the Supabase SQL editor (or supabase db push).
-- Until applied, the app answers "setup pending" and keeps new links in
-- its on-device history instead of failing.

create table if not exists public.short_links (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  url text not null,
  owner uuid not null references public.profiles (id) on delete cascade,
  clicks integer not null default 0,
  created_at timestamptz not null default now(),
  constraint short_links_code_check check (code ~ '^[A-Za-z0-9_-]{5,10}$'),
  constraint short_links_url_check check (url ~ '^https?://')
);

create index if not exists short_links_owner_created_idx
  on public.short_links (owner, created_at desc);

alter table public.short_links enable row level security;

drop policy if exists "short_links own read" on public.short_links;
create policy "short_links own read" on public.short_links
  for select to authenticated using (auth.uid() = owner);

drop policy if exists "short_links own insert" on public.short_links;
create policy "short_links own insert" on public.short_links
  for insert to authenticated with check (auth.uid() = owner);

drop policy if exists "short_links own delete" on public.short_links;
create policy "short_links own delete" on public.short_links
  for delete to authenticated using (auth.uid() = owner);

create or replace function public.resolve_short_link(p_code text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  target text;
begin
  if p_code is null or p_code !~ '^[A-Za-z0-9_-]{5,10}$' then
    return null;
  end if;
  update public.short_links
     set clicks = clicks + 1
   where code = p_code
  returning url into target;
  return target;
end;
$$;

revoke all on function public.resolve_short_link(text) from public;
grant execute on function public.resolve_short_link(text) to anon, authenticated, service_role;
