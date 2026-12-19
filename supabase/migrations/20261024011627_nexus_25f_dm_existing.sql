-- reopening an existing DM (e.g. one created by a premium order) doesn't need a friendship
create or replace function public.get_or_create_dm(p_user uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  conv uuid;
begin
  if me is null then raise exception 'not authenticated'; end if;
  if p_user = me then raise exception 'cannot DM yourself'; end if;
  select c.id into conv
  from public.conversations c
  join public.conversation_members a on a.conversation_id = c.id and a.user_id = me
  join public.conversation_members b on b.conversation_id = c.id and b.user_id = p_user
  where c.kind = 'dm'
  limit 1;
  if conv is not null then return conv; end if;
  if not (public.are_friends(me, p_user) or public.shares_space(me, p_user)) then
    raise exception 'You can only message friends or people in your spaces';
  end if;
  insert into public.conversations (kind, created_by) values ('dm', me) returning id into conv;
  insert into public.conversation_members (conversation_id, user_id) values (conv, me), (conv, p_user);
  return conv;
end;
$$;
