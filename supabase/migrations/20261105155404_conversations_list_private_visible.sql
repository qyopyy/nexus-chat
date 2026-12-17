-- Space members can see channel rows (including locked rooms); message access still uses is_conversation_member.
create or replace function public.can_see_conversation(p_conv uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.conversation_members
    where conversation_id = p_conv and user_id = auth.uid()
  ) or exists (
    select 1 from public.conversations c
    join public.space_members sm on sm.space_id = c.space_id and sm.user_id = auth.uid()
    where c.id = p_conv
  );
$$;

drop policy if exists "conversations read" on public.conversations;
create policy "conversations read" on public.conversations for select to authenticated
  using (public.can_see_conversation(id));

grant execute on function public.can_see_conversation(uuid) to authenticated;
