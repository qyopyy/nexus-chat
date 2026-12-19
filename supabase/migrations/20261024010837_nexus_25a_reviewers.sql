insert into public.badges (key, name, icon, color, description, priority)
select 'moderator', 'Moderator', '🛡️', '#3BA55D', 'Reviews music releases', 85
where not exists (select 1 from public.badges where key = 'moderator');

create or replace function public.can_review()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.my_rank() >= 2 or exists (
    select 1 from public.user_badges ub join public.badges b on b.id = ub.badge_id
    where ub.user_id = (select auth.uid()) and ub.revoked_at is null and b.key = 'moderator');
$$;

create or replace function public.release_visible(p_release uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.dist_releases r
                 where r.id = p_release and (r.owner_id = (select auth.uid()) or public.can_review()));
$$;
create policy "dist releases reviewers read" on public.dist_releases for select to authenticated using (public.can_review());
create policy "dist files reviewers read" on storage.objects for select to authenticated using (bucket_id = 'dist-files' and public.can_review());

create or replace function public.review_release(p_release uuid, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.dist_releases;
begin
  if not public.can_review() then raise exception 'Only admins and moderators can review releases'; end if;
  select * into r from public.dist_releases where id = p_release;
  if r.id is null then raise exception 'Release not found'; end if;
  if r.status not in ('in_review', 'error') then raise exception 'Release is not waiting for review'; end if;
  perform set_config('nexus.admin_write', 'on', true);
  update public.dist_releases set status = 'changes_requested', staff_note = nullif(trim(coalesce(p_note, '')), ''),
    reviewed_by = auth.uid(), updated_at = now() where id = p_release;
  perform set_config('nexus.admin_write', 'off', true);
  perform public.log_admin(r.owner_id, 'release_changes', jsonb_build_object('release', r.title));
end;
$$;

create or replace function public.set_release_status(p_release uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.dist_releases;
begin
  if not public.can_review() then raise exception 'Only admins and moderators can change the submission status'; end if;
  if p_status not in ('draft','in_review','changes_requested','sending','pending','approved','rejected','live','takedown_requested','taken_down','error') then raise exception 'Unknown status'; end if;
  select * into r from public.dist_releases where id = p_release;
  if r.id is null then raise exception 'Release not found'; end if;
  perform set_config('nexus.admin_write', 'on', true);
  update public.dist_releases set
    status = p_status,
    staff_note = case when p_status = 'changes_requested' then coalesce(nullif(trim(coalesce(p_note, '')), ''), staff_note) else staff_note end,
    rejection_reason = case when p_status = 'rejected' then coalesce(nullif(trim(coalesce(p_note, '')), ''), rejection_reason) else rejection_reason end,
    reviewed_by = auth.uid(), updated_at = now()
  where id = p_release;
  perform set_config('nexus.admin_write', 'off', true);
  perform public.log_admin(r.owner_id, 'release_status', jsonb_build_object('release', r.title, 'status', p_status));
end;
$$;
