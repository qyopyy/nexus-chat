alter table public.conversations add column if not exists wallpaper_url text;

create or replace function public.set_conversation_wallpaper(p_conv uuid, p_url text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  url text := nullif(btrim(coalesce(p_url, '')), '');
begin
  if me is null then
    raise exception 'Sign in first';
  end if;
  if not public.is_conversation_member(p_conv) then
    raise exception 'Not in this chat';
  end if;
  if url is not null and url !~ '^https://' then
    raise exception 'Wallpaper must be an https image';
  end if;
  if url is not null and char_length(url) > 2000 then
    raise exception 'Wallpaper URL is too long';
  end if;
  update public.conversations set wallpaper_url = url where id = p_conv;
end;
$$;

grant execute on function public.set_conversation_wallpaper(uuid, text) to authenticated;

create or replace function public.list_pinned_messages(p_conv uuid)
returns table (
  message_id uuid,
  pinned_by uuid,
  pinned_at timestamptz,
  author_id uuid,
  content text,
  attachment_name text,
  attachment_type text,
  created_at timestamptz,
  deleted_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first';
  end if;
  if not public.is_conversation_member(p_conv) then
    raise exception 'Not in this chat';
  end if;
  return query
    select p.message_id, p.pinned_by, p.pinned_at, m.author_id, m.content, m.attachment_name, m.attachment_type, m.created_at, m.deleted_at
    from public.message_pins p
    join public.messages m on m.id = p.message_id
    where p.conversation_id = p_conv
    order by p.pinned_at desc
    limit 50;
end;
$$;

grant execute on function public.list_pinned_messages(uuid) to authenticated;
