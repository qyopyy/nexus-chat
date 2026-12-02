
create table if not exists public.conversation_mutes (
  user_id uuid not null references auth.users (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  until timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, conversation_id)
);
alter table public.conversation_mutes enable row level security;
drop policy if exists conversation_mutes_own on public.conversation_mutes;
create policy conversation_mutes_own on public.conversation_mutes
  for all to authenticated
  using ((select auth.uid()) = user_id and public.is_conversation_member(conversation_id))
  with check ((select auth.uid()) = user_id and public.is_conversation_member(conversation_id));
revoke all on table public.conversation_mutes from anon, public;
grant select, insert, update, delete on public.conversation_mutes to authenticated;
