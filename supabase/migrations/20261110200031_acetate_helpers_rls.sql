create or replace function public.acetate_free_quota()
returns bigint
language sql
immutable
set search_path = ''
as $$
  select 5368709120::bigint;
$$;

create or replace function public.acetate_premium_active(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.acetate_entitlements e
    where e.user_id = p_user
      and e.tier = 'premium'
      and (
        e.lifetime
        or e.expires_at is null
        or e.expires_at > now()
      )
  );
$$;

create or replace function public.acetate_entitlement_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.tier = 'premium' and new.source = 'admin' then
    new.lifetime := true;
    new.expires_at := null;
  end if;
  if new.tier is distinct from 'premium' then
    new.lifetime := false;
    new.expires_at := null;
    if new.source is distinct from 'checkout' then
      new.source := 'none';
    end if;
  end if;
  if new.source = 'checkout' and auth.role() is distinct from 'service_role' then
    raise exception 'Acetate checkout is not available';
  end if;
  if new.tier = 'premium' and new.source is distinct from 'admin' and new.source is distinct from 'checkout' then
    raise exception 'Unknown premium source';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists acetate_entitlement_guard on public.acetate_entitlements;
create trigger acetate_entitlement_guard
  before insert or update on public.acetate_entitlements
  for each row execute function public.acetate_entitlement_guard();

create or replace function public.acetate_touch_project()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists acetate_projects_touch on public.acetate_projects;
create trigger acetate_projects_touch
  before update on public.acetate_projects
  for each row execute function public.acetate_touch_project();

drop trigger if exists acetate_tracks_touch on public.acetate_tracks;
create trigger acetate_tracks_touch
  before update on public.acetate_tracks
  for each row execute function public.acetate_touch_project();

drop policy if exists acetate_projects_owner on public.acetate_projects;
create policy acetate_projects_owner on public.acetate_projects
  for all
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists acetate_tracks_owner on public.acetate_tracks;
create policy acetate_tracks_owner on public.acetate_tracks
  for all
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists acetate_memberships_owner on public.acetate_memberships;
create policy acetate_memberships_owner on public.acetate_memberships
  for all
  using (
    exists (select 1 from public.acetate_projects p where p.id = project_id and p.owner_id = (select auth.uid()))
  )
  with check (
    exists (select 1 from public.acetate_projects p where p.id = project_id and p.owner_id = (select auth.uid()))
    and exists (select 1 from public.acetate_tracks t where t.id = track_id and t.owner_id = (select auth.uid()))
  );

drop policy if exists acetate_versions_owner_read on public.acetate_versions;
create policy acetate_versions_owner_read on public.acetate_versions
  for select
  using (owner_id = (select auth.uid()));

drop policy if exists acetate_versions_owner_delete on public.acetate_versions;
create policy acetate_versions_owner_delete on public.acetate_versions
  for delete
  using (owner_id = (select auth.uid()));

drop policy if exists acetate_comments_read on public.acetate_comments;
create policy acetate_comments_read on public.acetate_comments
  for select
  using (
    author_id = (select auth.uid())
    or exists (select 1 from public.acetate_tracks t where t.id = track_id and t.owner_id = (select auth.uid()))
  );

drop policy if exists acetate_comments_insert on public.acetate_comments;
create policy acetate_comments_insert on public.acetate_comments
  for insert
  with check (
    author_id = (select auth.uid())
    and exists (select 1 from public.acetate_tracks t where t.id = track_id and t.owner_id = (select auth.uid()))
  );

drop policy if exists acetate_comments_delete on public.acetate_comments;
create policy acetate_comments_delete on public.acetate_comments
  for delete
  using (
    author_id = (select auth.uid())
    or exists (select 1 from public.acetate_tracks t where t.id = track_id and t.owner_id = (select auth.uid()))
  );

drop policy if exists acetate_shares_owner_read on public.acetate_shares;
create policy acetate_shares_owner_read on public.acetate_shares
  for select
  using (owner_id = (select auth.uid()));

revoke all on public.acetate_shares from anon, authenticated;
grant select (
  id, owner_id, kind, track_id, project_id, token, listing, expires_at, revoked, allow_download, views, created_at
) on public.acetate_shares to authenticated;

drop policy if exists acetate_entitlements_read on public.acetate_entitlements;
create policy acetate_entitlements_read on public.acetate_entitlements
  for select
  using (user_id = (select auth.uid()) or public.my_rank() >= 3);

drop policy if exists acetate_entitlements_admin_write on public.acetate_entitlements;
create policy acetate_entitlements_admin_write on public.acetate_entitlements
  for all
  using (public.my_rank() >= 3)
  with check (public.my_rank() >= 3);
