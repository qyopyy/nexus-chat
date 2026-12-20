-- Winter Christmas update: admins can permanently delete a "Message deleted"
-- tombstone. Staff-only (rank >= 3, the same roles that can see tombstones),
-- only rows that are already soft-deleted, and — like Delete (moderator) —
-- only authors ranked below you unless it's your own message. This can never
-- hard-delete a live message. Audit-logged via log_admin.
-- Apply in the Supabase SQL editor (or supabase db push). Until applied, the
-- client shows a friendly error and the tombstone stays.

create or replace function public.purge_deleted_message(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  author uuid;
  was_deleted timestamptz;
begin
  select author_id, deleted_at into author, was_deleted
    from public.messages where id = p_id;
  if author is null then raise exception 'Message not found'; end if;
  if was_deleted is null then
    raise exception 'Only a deleted message can be removed this way';
  end if;
  -- rank >= 3 (admin/owner/founder); also enforces author ranked below you
  if author <> auth.uid() then
    perform public.assert_can_moderate(author, 3);
  elsif public.my_rank() < 3 then
    raise exception 'You do not have permission to do that';
  end if;
  perform public.log_admin(author, 'purge_deleted_message', jsonb_build_object('message', p_id));
  delete from public.messages where id = p_id and deleted_at is not null;
end;
$$;
