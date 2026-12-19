create table if not exists public.message_saves (
  user_id uuid not null references public.profiles (id) on delete cascade,
  message_id uuid not null references public.messages (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, message_id)
);
create index if not exists message_saves_user_idx on public.message_saves (user_id, created_at desc);

alter table public.message_saves enable row level security;
drop policy if exists "message_saves read" on public.message_saves;
create policy "message_saves read" on public.message_saves for select to authenticated
  using (user_id = auth.uid());
drop policy if exists "message_saves insert" on public.message_saves;
create policy "message_saves insert" on public.message_saves for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.messages m
      where m.id = message_id and public.is_conversation_member(m.conversation_id)
    )
  );
drop policy if exists "message_saves delete" on public.message_saves;
create policy "message_saves delete" on public.message_saves for delete to authenticated
  using (user_id = auth.uid());

create table if not exists public.message_pins (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  message_id uuid not null references public.messages (id) on delete cascade,
  pinned_by uuid references public.profiles (id) on delete set null,
  pinned_at timestamptz not null default now(),
  primary key (conversation_id, message_id)
);
create index if not exists message_pins_conv_idx on public.message_pins (conversation_id, pinned_at desc);

alter table public.message_pins enable row level security;
drop policy if exists "message_pins read" on public.message_pins;
create policy "message_pins read" on public.message_pins for select to authenticated
  using (public.is_conversation_member(conversation_id));
drop policy if exists "message_pins write" on public.message_pins;
create policy "message_pins write" on public.message_pins for insert to authenticated
  with check (
    public.is_conversation_member(conversation_id)
    and exists (select 1 from public.messages m where m.id = message_id and m.conversation_id = conversation_id)
  );
drop policy if exists "message_pins delete" on public.message_pins;
create policy "message_pins delete" on public.message_pins for delete to authenticated
  using (public.is_conversation_member(conversation_id));
