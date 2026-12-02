
create table if not exists public.chat_labels (
  user_id uuid not null references auth.users (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 24),
  color text not null default 'slate' check (color in ('slate', 'teal', 'gold', 'rose', 'violet')),
  created_at timestamptz not null default now(),
  primary key (user_id, conversation_id, label)
);
alter table public.chat_labels enable row level security;
drop policy if exists chat_labels_own on public.chat_labels;
create policy chat_labels_own on public.chat_labels
  for all to authenticated
  using ((select auth.uid()) = user_id and public.is_conversation_member(conversation_id))
  with check ((select auth.uid()) = user_id and public.is_conversation_member(conversation_id));
revoke all on table public.chat_labels from anon, public;
grant select, insert, update, delete on public.chat_labels to authenticated;
