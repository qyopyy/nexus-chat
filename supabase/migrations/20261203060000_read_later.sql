
create table if not exists public.read_later (
  user_id uuid not null references auth.users (id) on delete cascade,
  message_id uuid not null references public.messages (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, message_id)
);

alter table public.read_later enable row level security;
drop policy if exists read_later_own on public.read_later;
create policy read_later_own on public.read_later
  for all to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.messages m
      where m.id = public.read_later.message_id
        and public.is_conversation_member(m.conversation_id)
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.messages m
      where m.id = public.read_later.message_id
        and public.is_conversation_member(m.conversation_id)
    )
  );
revoke all on table public.read_later from anon, public;
grant select, insert, update, delete on public.read_later to authenticated;

