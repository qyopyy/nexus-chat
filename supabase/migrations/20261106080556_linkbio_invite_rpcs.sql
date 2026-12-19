create or replace function public.linkbio_invite_check(p_code text)
returns json
language plpgsql
stable
security definer
set search_path to ''
as $fn$
declare inv public.linkbio_invites;
declare c text := upper(trim(p_code));
begin
  select * into inv from public.linkbio_invites where code = c;
  if inv.id is null then return json_build_object('ok', false, 'error', 'invalid invite'); end if;
  if inv.revoked_at is not null then return json_build_object('ok', false, 'error', 'invite revoked'); end if;
  if inv.expires_at is not null and inv.expires_at < now() then return json_build_object('ok', false, 'error', 'invite expired'); end if;
  if inv.uses >= inv.max_uses then return json_build_object('ok', false, 'error', 'invite used up'); end if;
  return json_build_object('ok', true, 'code', inv.code, 'remaining', inv.max_uses - inv.uses);
end;
$fn$;

create or replace function public.linkbio_invite_redeem(p_code text)
returns json
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  me uuid := auth.uid();
  inv public.linkbio_invites;
  c text := upper(trim(p_code));
begin
  if me is null then raise exception 'not authenticated'; end if;
  select * into inv from public.linkbio_invites where code = c for update;
  if inv.id is null then raise exception 'invalid invite'; end if;
  if inv.revoked_at is not null then raise exception 'invite revoked'; end if;
  if inv.expires_at is not null and inv.expires_at < now() then raise exception 'invite expired'; end if;
  if inv.uses >= inv.max_uses then raise exception 'invite used up'; end if;
  if exists (select 1 from public.linkbio_invite_redemptions where invite_id = inv.id and user_id = me) then
    return json_build_object('ok', true, 'already', true);
  end if;
  insert into public.linkbio_invite_redemptions (invite_id, user_id) values (inv.id, me);
  update public.linkbio_invites set uses = uses + 1 where id = inv.id;
  return json_build_object('ok', true, 'already', false);
end;
$fn$;

create or replace function public.linkbio_invite_create(p_max_uses int default 1, p_note text default null, p_days int default 30)
returns json
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  me uuid := auth.uid();
  code text;
  inv public.linkbio_invites;
begin
  if me is null then raise exception 'not authenticated'; end if;
  if not exists (select 1 from public.profiles p where p.id = me and p.site_role in ('owner','admin')) then
    raise exception 'forbidden';
  end if;
  code := upper(substr(encode(extensions.gen_random_bytes(6), 'hex'), 1, 8));
  insert into public.linkbio_invites (code, created_by, note, max_uses, expires_at)
  values (
    code, me, nullif(left(coalesce(p_note, ''), 120), ''),
    greatest(1, least(coalesce(p_max_uses, 1), 100)),
    case when coalesce(p_days, 30) > 0 then now() + make_interval(days => least(p_days, 365)) else null end
  )
  returning * into inv;
  insert into public.admin_actions (actor_id, action, target_id, detail)
  values (me, 'linkbio_invite', null, jsonb_build_object('code', inv.code, 'max_uses', inv.max_uses));
  return json_build_object(
    'id', inv.id, 'code', inv.code, 'max_uses', inv.max_uses, 'uses', inv.uses,
    'expires_at', inv.expires_at, 'note', inv.note
  );
end;
$fn$;

create or replace function public.linkbio_invite_list()
returns json
language plpgsql
stable
security definer
set search_path to ''
as $fn$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not authenticated'; end if;
  if not exists (select 1 from public.profiles p where p.id = me and p.site_role in ('owner','admin','moderator')) then
    raise exception 'forbidden';
  end if;
  return coalesce((
    select json_agg(json_build_object(
      'id', i.id, 'code', i.code, 'note', i.note, 'max_uses', i.max_uses, 'uses', i.uses,
      'expires_at', i.expires_at, 'revoked_at', i.revoked_at, 'created_at', i.created_at
    ) order by i.created_at desc)
    from public.linkbio_invites i
  ), '[]'::json);
end;
$fn$;

create or replace function public.linkbio_invite_revoke(p_id uuid)
returns json
language plpgsql
security definer
set search_path to ''
as $fn$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not authenticated'; end if;
  if not exists (select 1 from public.profiles p where p.id = me and p.site_role in ('owner','admin')) then
    raise exception 'forbidden';
  end if;
  update public.linkbio_invites set revoked_at = now() where id = p_id and revoked_at is null;
  return public.linkbio_invite_list();
end;
$fn$;

insert into public.linkbio_invites (code, created_by, note, max_uses, expires_at)
select 'NEXUS999', p.id, 'Founder welcome invite', 50, now() + interval '365 days'
from public.profiles p where p.username = 'qyopy'
on conflict (code) do nothing;

grant execute on function public.linkbio_invite_check(text) to anon, authenticated;
grant execute on function public.linkbio_invite_redeem(text) to authenticated;
grant execute on function public.linkbio_invite_create(int, text, int) to authenticated;
grant execute on function public.linkbio_invite_list() to authenticated;
grant execute on function public.linkbio_invite_revoke(uuid) to authenticated;
