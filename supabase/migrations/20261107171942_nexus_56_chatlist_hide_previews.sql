create or replace function public.get_conversation_list()
returns table(id uuid, kind text, name text, created_at timestamptz, last_message_at timestamptz, last_message text, last_author_id uuid, other_user_id uuid, member_count integer)
language sql stable security definer set search_path to '' as $function$
  select
    c.id, c.kind, c.name, c.created_at, c.last_message_at,
    case
      when lm.id is null then null
      when lm.hidden then '🙈 Hidden message'
      when lm.spoiler then '⚠️ Spoiler'
      when lm.content <> '' then lm.content
      else '📎 ' || coalesce(lm.attachment_name, 'Attachment')
    end,
    lm.author_id,
    (select cm2.user_id from public.conversation_members cm2
      where cm2.conversation_id = c.id and cm2.user_id <> auth.uid() limit 1),
    (select count(*)::int from public.conversation_members cm3 where cm3.conversation_id = c.id)
  from public.conversations c
  join public.conversation_members cm on cm.conversation_id = c.id and cm.user_id = auth.uid()
  left join lateral (
    select m.id, m.content, m.author_id, m.attachment_name, m.hidden, m.spoiler
    from public.messages m
    where m.conversation_id = c.id and m.deleted_at is null
    order by m.created_at desc
    limit 1
  ) lm on true
  where c.kind in ('dm', 'group')
  order by coalesce(c.last_message_at, c.created_at) desc;
$function$;
