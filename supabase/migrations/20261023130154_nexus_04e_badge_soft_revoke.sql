alter table public.user_badges add column if not exists revoked_at timestamptz;
alter table public.badges add column if not exists archived_at timestamptz;

create or replace function public.admin_grant_badge(p_user uuid, p_badge uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_can_moderate(null, 3);
  insert into public.user_badges (user_id, badge_id, granted_by) values (p_user, p_badge, auth.uid())
  on conflict (user_id, badge_id) do update set revoked_at = null, granted_by = auth.uid(), granted_at = now();
  perform public.log_admin(p_user, 'grant_badge', jsonb_build_object('badge', (select name from public.badges where id = p_badge)));
end;
$$;

create or replace function public.admin_revoke_badge(p_user uuid, p_badge uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_can_moderate(null, 3);
  update public.user_badges set revoked_at = now() where user_id = p_user and badge_id = p_badge;
  perform public.log_admin(p_user, 'revoke_badge', jsonb_build_object('badge', (select name from public.badges where id = p_badge)));
end;
$$;

create or replace function public.admin_delete_badge(p_badge uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  nm text;
begin
  perform public.assert_can_moderate(null, 3);
  update public.badges set archived_at = now() where id = p_badge returning name into nm;
  update public.user_badges set revoked_at = now() where badge_id = p_badge and revoked_at is null;
  perform public.log_admin(null, 'delete_badge', jsonb_build_object('badge', nm));
end;
$$;
