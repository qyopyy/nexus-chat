-- Big day batch (v1.61.0) — Community Contributions board (feature requests
-- open to everyone + staff-reviewed bug-fix proposals) and scheduled
-- messages. Every client for these features fails soft until this is
-- applied, so the release works before and after the migration.
-- Approved for this batch by Martin 2026-12-23.

-- ── 1. Community requests (features are public, bug fixes are private) ────
create table if not exists public.community_requests (
  id bigint generated always as identity primary key,
  author_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('feature', 'bugfix')),
  title text not null check (char_length(title) between 1 and 120),
  body text not null check (char_length(body) between 1 and 4000),
  category text not null default 'general' check (char_length(category) between 1 and 40),
  status text not null default 'new' check (status in ('new', 'planned', 'in_progress', 'shipped', 'declined')),
  votes int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists community_requests_kind_status_idx on public.community_requests (kind, status, created_at desc);
create index if not exists community_requests_author_idx on public.community_requests (author_id, created_at desc);
alter table public.community_requests enable row level security;
revoke all on public.community_requests from anon;
grant select, insert on public.community_requests to authenticated;
drop policy if exists community_requests_read on public.community_requests;
create policy community_requests_read on public.community_requests for select to authenticated
  using (
    kind = 'feature'
    or author_id = (select auth.uid())
    or (select public.my_rank()) >= 2
  );
drop policy if exists community_requests_insert on public.community_requests;
create policy community_requests_insert on public.community_requests for insert to authenticated
  with check (author_id = (select auth.uid()));

create table if not exists public.community_votes (
  request_id bigint not null references public.community_requests (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (request_id, user_id)
);
alter table public.community_votes enable row level security;
revoke all on public.community_votes from anon, authenticated;
grant select on public.community_votes to authenticated;
drop policy if exists community_votes_read_own on public.community_votes;
create policy community_votes_read_own on public.community_votes for select to authenticated
  using (user_id = (select auth.uid()));

-- Voting goes through one RPC so the counter can never drift from the rows.
create or replace function public.community_vote(p_request bigint, p_on boolean)
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if not exists (select 1 from public.community_requests where id = p_request and kind = 'feature') then
    raise exception 'Only feature requests can be voted on';
  end if;
  if p_on then
    insert into public.community_votes (request_id, user_id) values (p_request, auth.uid())
    on conflict do nothing;
  else
    delete from public.community_votes where request_id = p_request and user_id = auth.uid();
  end if;
  update public.community_requests r
    set votes = (select count(*) from public.community_votes v where v.request_id = r.id)
    where r.id = p_request
    returning votes into n;
  return n;
end $$;
revoke execute on function public.community_vote(bigint, boolean) from public, anon;
grant execute on function public.community_vote(bigint, boolean) to authenticated;

-- Status is staff-only (rank >= 2) and audit-logged.
create or replace function public.community_set_status(p_request bigint, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select public.my_rank()) < 2 then raise exception 'Staff only'; end if;
  if p_status not in ('new', 'planned', 'in_progress', 'shipped', 'declined') then
    raise exception 'Unknown status';
  end if;
  update public.community_requests set status = p_status where id = p_request;
  if not found then raise exception 'No such request'; end if;
  perform public.log_admin(null, 'community_status', jsonb_build_object('request', p_request, 'status', p_status));
end $$;
revoke execute on function public.community_set_status(bigint, text) from public, anon;
grant execute on function public.community_set_status(bigint, text) to authenticated;

-- ── 2. Scheduled messages (own rows only; the client sends when due) ───────
create table if not exists public.scheduled_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  conversation_id text not null check (char_length(conversation_id) between 1 and 120),
  body text not null check (char_length(body) between 1 and 4000),
  send_at timestamptz not null,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists scheduled_messages_user_idx on public.scheduled_messages (user_id, send_at);
alter table public.scheduled_messages enable row level security;
revoke all on public.scheduled_messages from anon;
grant select, insert, update, delete on public.scheduled_messages to authenticated;
drop policy if exists scheduled_messages_own on public.scheduled_messages;
create policy scheduled_messages_own on public.scheduled_messages for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
