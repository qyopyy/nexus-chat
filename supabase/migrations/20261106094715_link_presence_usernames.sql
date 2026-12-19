create table if not exists public.user_presence (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  status text not null default 'offline'
    check (status in ('online', 'idle', 'dnd', 'offline')),
  online_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.user_presence enable row level security;

drop policy if exists user_presence_select on public.user_presence;
create policy user_presence_select on public.user_presence
  for select to authenticated
  using (user_id = auth.uid());

alter table public.linkbio_pages
  add column if not exists show_presence boolean not null default true;
