create or replace function public.notification_inbox_on_message()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare member uuid; author_name text; preview text;
begin
  select coalesce(nullif(display_name, ''), username, 'Someone') into author_name from profiles where id = new.author_id;
  preview := case
    when new.hidden then '🙈 Hidden message'
    when new.spoiler then '⚠️ Spoiler'
    else left(coalesce(nullif(trim(new.content), ''), new.attachment_name, 'Sent an attachment'), 160) end;
  for member in select cm.user_id from conversation_members cm where cm.conversation_id = new.conversation_id and cm.user_id <> new.author_id
  loop
    insert into notification_inbox (user_id, kind, title, body, conversation_id, message_id, actor_id)
    values (member, 'message', author_name, preview, new.conversation_id, new.id, new.author_id);
  end loop;
  return new;
end;
$function$;
