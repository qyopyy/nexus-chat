alter table public.shield_works add column if not exists upc text check (upc is null or upc ~ '^[0-9]{12,14}$');
alter table public.shield_works add column if not exists acr_id text check (char_length(acr_id) <= 100);
alter table public.shield_works add column if not exists acr_status text check (acr_status in ('pending', 'ready', 'error', 'skipped'));
alter table public.shield_works add column if not exists acr_error text check (char_length(acr_error) <= 500);

create or replace function public.protect_shield_columns()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('nexus.admin_write', true), '') = 'on' or auth.uid() is null then return new; end if;
  if new.hash_count is distinct from old.hash_count or new.owner_id is distinct from old.owner_id or new.sha256 is distinct from old.sha256
     or new.acr_id is distinct from old.acr_id or new.acr_status is distinct from old.acr_status or new.acr_error is distinct from old.acr_error then
    raise exception 'Use Shield actions for that';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- ownership documents (contracts, split sheets, licences…) stored in the owner-only vault
create table if not exists public.shield_docs (
  id         uuid primary key default gen_random_uuid(),
  work_id    uuid not null references public.shield_works (id) on delete cascade,
  owner_id   uuid not null references public.profiles (id) on delete cascade,
  kind       text not null default 'other' check (kind in ('contract', 'split_sheet', 'proof', 'license', 'artwork', 'other')),
  name       text not null check (char_length(name) between 1 and 300),
  path       text not null check (char_length(path) <= 500),
  mime       text check (char_length(mime) <= 120),
  bytes      bigint,
  created_at timestamptz not null default now()
);
create index if not exists shield_docs_work_idx on public.shield_docs (work_id, created_at desc);
create index if not exists shield_docs_owner_idx on public.shield_docs (owner_id);
alter table public.shield_docs enable row level security;
create policy "shield docs read" on public.shield_docs for select to authenticated using (owner_id = (select auth.uid()) or public.my_rank() >= 3);
create policy "shield docs insert" on public.shield_docs for insert to authenticated
  with check (owner_id = (select auth.uid()) and exists (select 1 from public.shield_works w where w.id = work_id and w.owner_id = (select auth.uid())));
create policy "shield docs remove" on public.shield_docs for delete to authenticated using (owner_id = (select auth.uid()));
