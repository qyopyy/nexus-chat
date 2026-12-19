create policy "profiles readable" on public.profiles for select to authenticated using (true);
create policy "profiles self update" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "friendships own" on public.friendships for select to authenticated
  using ((select auth.uid()) in (requester_id, addressee_id));

create policy "spaces members read" on public.spaces for select to authenticated
  using (public.is_space_member(id));
create policy "spaces owner update" on public.spaces for update to authenticated
  using (owner_id = (select auth.uid()));
create policy "spaces owner delete" on public.spaces for delete to authenticated
  using (owner_id = (select auth.uid()));

create policy "space_members read" on public.space_members for select to authenticated
  using (public.is_space_member(space_id));
create policy "space_members leave" on public.space_members for delete to authenticated
  using (user_id = (select auth.uid()) and role <> 'owner');

create policy "conversations read" on public.conversations for select to authenticated
  using (public.is_conversation_member(id));
create policy "conversations rename group" on public.conversations for update to authenticated
  using (kind = 'group' and public.is_conversation_member(id));

create policy "conversation_members read" on public.conversation_members for select to authenticated
  using (public.is_conversation_member(conversation_id));

create policy "messages read" on public.messages for select to authenticated
  using (public.is_conversation_member(conversation_id));
create policy "messages own update" on public.messages for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));

create policy "reactions read" on public.message_reactions for select to authenticated
  using (public.is_conversation_member(conversation_id));
create policy "reactions delete" on public.message_reactions for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "read_states own" on public.read_states for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "call_events read" on public.call_events for select to authenticated
  using (public.is_conversation_member(conversation_id));

do $$
declare t text;
begin
  foreach t in array array['messages','message_reactions','call_events','friendships','conversations','conversation_members','space_members','profiles'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

create policy "app topics read" on realtime.messages for select to authenticated
  using (public.can_access_topic((select realtime.topic())));
create policy "app topics write" on realtime.messages for insert to authenticated
  with check (public.can_access_topic((select realtime.topic())));

insert into storage.buckets (id, name, public, file_size_limit)
values ('attachments', 'attachments', true, 26214400), ('avatars', 'avatars', true, 10485760)
on conflict (id) do nothing;

create policy "attachments upload" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'attachments'
    and public.is_conversation_member(((storage.foldername(name))[1])::uuid)
  );
create policy "avatars upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars update" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars own read" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
