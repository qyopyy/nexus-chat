-- Mega Chat ×20 (v1.70.0): role icons, RSVP "can't", group photos.
-- Written for this batch; NOT applied by the batch — the client degrades
-- gracefully until it is applied (role-icon writes report "pending",
-- group photo shows a "needs the update" note, RSVP "can't" falls back).

-- 1) Icon (emoji) for custom server roles, shown beside usernames.
alter table public.space_roles add column if not exists icon text;

-- 2) Allow "can't" as an event RSVP status (was going/maybe only).
alter table public.space_event_rsvps drop constraint if exists space_event_rsvps_status_check;
alter table public.space_event_rsvps
  add constraint space_event_rsvps_status_check check (status in ('going', 'maybe', 'cant'));

-- 3) Group conversation photo.
alter table public.conversations add column if not exists photo_url text;

create or replace function public.set_group_photo(p_conv uuid, p_url text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = p_conv and cm.user_id = auth.uid()
  ) then
    raise exception 'not a member of this conversation';
  end if;
  update public.conversations
    set photo_url = nullif(p_url, '')
    where id = p_conv and kind = 'group';
end;
$$;

grant execute on function public.set_group_photo(uuid, text) to authenticated;
