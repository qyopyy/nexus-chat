
create table if not exists public.message_bookmarks (
  user_id uuid not null references auth.users (id) on delete cascade,
  message_id uuid not null references public.messages (id) on delete cascade,
  note text not null default '' check (char_length(note) <= 280),
  created_at timestamptz not null default now(),
  primary key (user_id, message_id)
);

alter table public.message_bookmarks enable row level security;
drop policy if exists message_bookmarks_own on public.message_bookmarks;
create policy message_bookmarks_own on public.message_bookmarks
  for all to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.messages m
      where m.id = public.message_bookmarks.message_id
        and public.is_conversation_member(m.conversation_id)
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.messages m
      where m.id = public.message_bookmarks.message_id
        and public.is_conversation_member(m.conversation_id)
    )
  );
revoke all on table public.message_bookmarks from anon, public;
grant select, insert, update, delete on public.message_bookmarks to authenticated;

