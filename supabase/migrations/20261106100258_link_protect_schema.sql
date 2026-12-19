alter table public.linkbio_pages
  add column if not exists suspended boolean not null default false,
  add column if not exists suspend_reason text;

create table if not exists public.linkbio_blocked_hosts (
  host text primary key,
  reason text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.linkbio_blocked_hosts enable row level security;

create table if not exists public.linkbio_security_events (
  id bigserial primary key,
  kind text not null,
  page_id uuid references public.linkbio_pages (id) on delete set null,
  username text,
  detail text,
  ip_hash text,
  created_at timestamptz not null default now()
);

create index if not exists linkbio_security_events_at_idx
  on public.linkbio_security_events (created_at desc);

alter table public.linkbio_security_events enable row level security;

drop policy if exists linkbio_blocked_hosts_staff on public.linkbio_blocked_hosts;
create policy linkbio_blocked_hosts_staff on public.linkbio_blocked_hosts
  for all to authenticated
  using (public.my_rank() >= 2)
  with check (public.my_rank() >= 2);

drop policy if exists linkbio_security_events_staff on public.linkbio_security_events;
create policy linkbio_security_events_staff on public.linkbio_security_events
  for select to authenticated
  using (public.my_rank() >= 2);
