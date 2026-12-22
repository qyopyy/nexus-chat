-- Reports queue v2 (store UGC compliance, 1.51.0):
--  * widen the reason list with the two categories the app stores require —
--    'violence' and 'self_harm' (the pickers already offered the other seven);
--  * let a report point at non-message content (a NexusGram post, a shared
--    Drive / Acetate / Team item) via content_kind + content_ref, so the
--    staff queue can show a snapshot/link for everything reportable;
--  * file_report2 mirrors file_report exactly, plus the two new columns.
-- The original file_report RPC is untouched: older clients keep working, and
-- the new client falls back to it until this migration is applied.

do $$
declare cname text;
begin
  select conname into cname
  from pg_constraint
  where conrelid = 'public.reports'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) like '%impersonation%';
  if cname is not null then
    execute format('alter table public.reports drop constraint %I', cname);
  end if;
end $$;

alter table public.reports
  add constraint reports_reason_check
  check (reason in ('spam', 'harassment', 'hate', 'nsfw', 'sexual', 'violence', 'self_harm', 'scam', 'impersonation', 'other'));

alter table public.reports add column if not exists content_kind text;
alter table public.reports add column if not exists content_ref text;

create or replace function public.file_report2(
  p_reason text,
  p_details text,
  p_message uuid default null,
  p_user uuid default null,
  p_content_kind text default null,
  p_content_ref text default null
)
returns bigint language plpgsql security definer set search_path = '' as $$
declare m public.messages; target uuid := p_user; conv uuid; ex text; rid bigint;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_message is null and p_user is null and p_content_ref is null then raise exception 'Nothing to report'; end if;
  if (select count(*) from public.reports where reporter_id = auth.uid() and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'You''ve sent a lot of reports — try again in a bit';
  end if;
  if p_message is not null then
    select * into m from public.messages where id = p_message;
    if not found then raise exception 'Message not found'; end if;
    if not public.is_conversation_member(m.conversation_id) then raise exception 'You can only report messages you can see'; end if;
    target := m.author_id; conv := m.conversation_id; ex := left(coalesce(m.content, m.attachment_name, ''), 500);
    if exists (select 1 from public.reports where reporter_id = auth.uid() and message_id = p_message and status = 'open') then
      raise exception 'You already reported this message';
    end if;
  elsif p_content_ref is not null then
    ex := left(coalesce(p_content_ref, ''), 500);
    if exists (select 1 from public.reports where reporter_id = auth.uid() and content_ref = p_content_ref and status = 'open') then
      raise exception 'You already reported this';
    end if;
  end if;
  if target is not null and target = auth.uid() then raise exception 'You can''t report yourself'; end if;
  insert into public.reports (reporter_id, target_user, message_id, conversation_id, excerpt, reason, details, content_kind, content_ref)
  values (
    auth.uid(), target, p_message, conv, ex, p_reason,
    nullif(left(btrim(coalesce(p_details, '')), 1000), ''),
    nullif(left(btrim(coalesce(p_content_kind, '')), 40), ''),
    nullif(left(btrim(coalesce(p_content_ref, '')), 500), '')
  )
  returning id into rid;
  return rid;
end $$;
revoke execute on function public.file_report2(text, text, uuid, uuid, text, text) from public, anon;
grant execute on function public.file_report2(text, text, uuid, uuid, text, text) to authenticated;
