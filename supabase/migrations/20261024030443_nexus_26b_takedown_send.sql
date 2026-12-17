create table if not exists public.email_codes (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  email       text not null,
  code_hash   text not null,
  attempts    int not null default 0,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists email_codes_user_idx on public.email_codes (user_id, created_at desc);
alter table public.email_codes enable row level security;
-- no policies: only the server (service role) touches codes

create table if not exists public.verified_emails (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  email       text not null,
  verified_at timestamptz not null default now(),
  primary key (user_id, email)
);
alter table public.verified_emails enable row level security;
create policy "verified emails own read" on public.verified_emails for select to authenticated using (user_id = (select auth.uid()));
grant select on public.verified_emails to authenticated;

alter table public.takedown_notices add column if not exists sent_via text check (sent_via in ('nexus','email_app','form'));
alter table public.takedown_notices add column if not exists provider_id text;
