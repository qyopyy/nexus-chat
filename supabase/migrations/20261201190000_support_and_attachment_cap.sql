-- Support replies lock the ticket row, signed-in people can see their own ticket list,
-- and chat attachments over 1 GB are rejected unless the uploader is an admin or the owner.
-- Not applied to the live database. Until it is, the contact page simply hides "your tickets",
-- and the storage bucket may still stop every file at its existing size cap.

create or replace function public.customer_reply_ticket(p_id uuid, p_key text, p_body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.support_tickets;
begin
  if p_key is null or char_length(p_key) < 16 then
    raise exception 'Ticket not found';
  end if;
  select * into t from public.support_tickets where id = p_id for update;
  if not found or t.access_key is distinct from p_key then
    raise exception 'Ticket not found';
  end if;
  if char_length(btrim(coalesce(p_body, ''))) < 2 then
    raise exception 'Write a reply first';
  end if;
  if (select count(*) from public.support_messages where ticket_id = p_id and staff_id is null and created_at > now() - interval '10 minutes') >= 5 then
    raise exception 'Slow down a little — we''ve got your messages';
  end if;
  insert into public.support_messages (ticket_id, body) values (p_id, left(btrim(p_body), 5000));
  update public.support_tickets set status = 'open', updated_at = now() where id = p_id;
end;
$$;

revoke all on function public.customer_reply_ticket(uuid, text, text) from public, anon;
grant execute on function public.customer_reply_ticket(uuid, text, text) to anon, authenticated, service_role;

create or replace function public.get_support_ticket(p_id uuid, p_key text)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'ticket_no', t.ticket_no,
    'subject', t.subject,
    'status', t.status,
    'category', t.category,
    'name', t.name,
    'created_at', t.created_at,
    'messages', coalesce((
      select json_agg(json_build_object(
        'from', case when m.staff_id is null then 'you' else 'support' end,
        'staff', (select display_name from public.profiles p where p.id = m.staff_id),
        'body', m.body,
        'at', m.created_at
      ) order by m.created_at)
      from public.support_messages m
      where m.ticket_id = t.id
    ), '[]'::json)
  )
  from public.support_tickets t
  where t.id = p_id
    and p_key is not null
    and char_length(p_key) >= 16
    and t.access_key = p_key;
$$;

revoke all on function public.get_support_ticket(uuid, text) from public;
grant execute on function public.get_support_ticket(uuid, text) to anon, authenticated, service_role;

create or replace function public.my_support_tickets()
returns table (
  ticket_no bigint,
  subject text,
  status text,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select t.ticket_no, t.subject, t.status, t.updated_at
  from public.support_tickets t
  where t.user_id = (select auth.uid())
  order by t.updated_at desc
  limit 20;
$$;

revoke all on function public.my_support_tickets() from public, anon;
grant execute on function public.my_support_tickets() to authenticated;

create or replace function public.guard_attachment_upload()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  bytes bigint;
begin
  if new.bucket_id is distinct from 'attachments' then
    return new;
  end if;
  bytes := nullif(new.metadata->>'size', '')::bigint;
  if bytes is null or public.my_rank() >= 3 then
    return new;
  end if;
  if bytes > 1073741824 then
    raise exception 'Chat files are limited to 1 GB';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_attachment_upload() from public, anon;
grant execute on function public.guard_attachment_upload() to authenticated, service_role;

drop trigger if exists guard_attachment_upload on storage.objects;
create trigger guard_attachment_upload
  before insert or update on storage.objects
  for each row execute function public.guard_attachment_upload();

update storage.buckets set file_size_limit = null where id = 'attachments';
