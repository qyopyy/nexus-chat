create table if not exists public.licenses (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title            text not null check (char_length(title) between 1 and 300),
  artist           text not null check (char_length(artist) between 1 and 200),
  effective_date   date not null default current_date,
  fee              numeric(12, 2) not null default 80 check (fee >= 0),
  currency         text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  release_type     text not null default 'Single' check (char_length(release_type) <= 40),
  release_date     date,
  isrc             text check (char_length(isrc) <= 20),
  artwork_file     text check (char_length(artwork_file) <= 200),
  artwork_desc     text check (char_length(artwork_desc) <= 2000),
  licensee_legal   text check (char_length(licensee_legal) <= 200),
  licensee_address text check (char_length(licensee_address) <= 400),
  licensee_email   text check (char_length(licensee_email) <= 200),
  payment_method   text check (char_length(payment_method) <= 100),
  ai_disclosure    boolean not null default true,
  status           text not null default 'draft' check (status in ('draft', 'sent', 'signed', 'paid')),
  notes            text check (char_length(notes) <= 2000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists licenses_owner_idx on public.licenses (owner_id, effective_date desc);
alter table public.licenses enable row level security;
create policy "licenses own read" on public.licenses for select to authenticated using (owner_id = (select auth.uid()));
create policy "licenses own insert" on public.licenses for insert to authenticated with check (owner_id = (select auth.uid()) and not public.is_banned());
create policy "licenses own update" on public.licenses for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "licenses own remove" on public.licenses for delete to authenticated using (owner_id = (select auth.uid()));
grant select, insert, update, delete on public.licenses to authenticated;

create table if not exists public.license_profiles (
  owner_id   uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  data       jsonb not null default '{}'::jsonb check (pg_column_size(data) < 8000),
  updated_at timestamptz not null default now()
);
alter table public.license_profiles enable row level security;
create policy "license profile own read" on public.license_profiles for select to authenticated using (owner_id = (select auth.uid()));
create policy "license profile own insert" on public.license_profiles for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "license profile own update" on public.license_profiles for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
grant select, insert, update on public.license_profiles to authenticated;
