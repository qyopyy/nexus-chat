-- Distro release collaborators and the Paper workspace theme.
-- Not applied to the live database. Until it is, invites report that the table is missing
-- and saving the Paper theme is rejected by the existing theme check.

alter table public.dist_brands drop constraint if exists dist_brands_theme_check;
alter table public.dist_brands add constraint dist_brands_theme_check
  check (theme in ('classic', '999', 'purple999', 'midnight', 'emerald', 'sunset', 'paper'));
alter table public.dist_brand_global drop constraint if exists dist_brand_global_theme_check;
alter table public.dist_brand_global add constraint dist_brand_global_theme_check
  check (theme in ('classic', '999', 'purple999', 'midnight', 'emerald', 'sunset', 'paper'));

create or replace function public.set_dist_brand(p jsonb)
returns public.dist_brands
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.dist_brands;
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first'; end if;
  if p ? 'logo_url' and nullif(btrim(coalesce(p->>'logo_url', '')), '') is not null and public.dist_brand_clean_url(p->>'logo_url') is null then
    raise exception 'Logo must be an https:// image';
  end if;
  if p ? 'accent' and nullif(p->>'accent', '') is not null and (p->>'accent') !~ '^#[0-9a-fA-F]{6}$' then
    raise exception 'Accent must look like #1DB954';
  end if;
  if p ? 'theme' and nullif(p->>'theme', '') is not null and (p->>'theme') not in ('classic', '999', 'purple999', 'midnight', 'emerald', 'sunset', 'paper') then
    raise exception 'Unknown theme';
  end if;
  insert into public.dist_brands (owner_id) values (me) on conflict do nothing;
  update public.dist_brands set
    name = case when p ? 'name' then nullif(left(btrim(p->>'name'), 48), '') else name end,
    logo_url = case when p ? 'logo_url' then public.dist_brand_clean_url(p->>'logo_url') else logo_url end,
    accent = case when p ? 'accent' then nullif(p->>'accent', '') else accent end,
    tagline = case when p ? 'tagline' then nullif(left(btrim(p->>'tagline'), 120), '') else tagline end,
    support_email = case when p ? 'support_email' then nullif(left(btrim(p->>'support_email'), 120), '') else support_email end,
    hide_nexus = case when p ? 'hide_nexus' then coalesce((p->>'hide_nexus')::boolean, false) else hide_nexus end,
    theme = case when p ? 'theme' then nullif(p->>'theme', '') else theme end,
    updated_at = now()
  where owner_id = me
  returning * into r;
  return r;
end;
$$;

revoke all on function public.set_dist_brand(jsonb) from public, anon;
grant execute on function public.set_dist_brand(jsonb) to authenticated;

create or replace function public.admin_set_dist_brand_global(p jsonb)
returns public.dist_brand_global
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.dist_brand_global;
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  if p ? 'logo_url' and nullif(btrim(coalesce(p->>'logo_url', '')), '') is not null and public.dist_brand_clean_url(p->>'logo_url') is null then
    raise exception 'Logo must be an https:// image';
  end if;
  if p ? 'accent' and nullif(p->>'accent', '') is not null and (p->>'accent') !~ '^#[0-9a-fA-F]{6}$' then
    raise exception 'Accent must look like #1DB954';
  end if;
  if p ? 'theme' and nullif(p->>'theme', '') is not null and (p->>'theme') not in ('classic', '999', 'purple999', 'midnight', 'emerald', 'sunset', 'paper') then
    raise exception 'Unknown theme';
  end if;
  update public.dist_brand_global set
    name = case when p ? 'name' then nullif(left(btrim(p->>'name'), 48), '') else name end,
    logo_url = case when p ? 'logo_url' then public.dist_brand_clean_url(p->>'logo_url') else logo_url end,
    accent = case when p ? 'accent' then nullif(p->>'accent', '') else accent end,
    tagline = case when p ? 'tagline' then nullif(left(btrim(p->>'tagline'), 120), '') else tagline end,
    support_email = case when p ? 'support_email' then nullif(left(btrim(p->>'support_email'), 120), '') else support_email end,
    theme = case when p ? 'theme' then coalesce(nullif(p->>'theme', ''), 'classic') else theme end,
    updated_at = now()
  where id = 1
  returning * into r;
  perform public.log_admin(null, 'distro_brand_global', p);
  return r;
end;
$$;

revoke all on function public.admin_set_dist_brand_global(jsonb) from public, anon;
grant execute on function public.admin_set_dist_brand_global(jsonb) to authenticated;

create table if not exists public.dist_release_collaborators (
  id uuid primary key default gen_random_uuid(),
  release_id uuid not null references public.dist_releases (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  invitee_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('viewer', 'editor')),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'revoked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint dist_collab_not_self check (owner_id <> invitee_id),
  constraint dist_collab_pair unique (release_id, invitee_id)
);

create index if not exists dist_collab_owner_idx on public.dist_release_collaborators (owner_id, release_id);
create index if not exists dist_collab_invitee_idx on public.dist_release_collaborators (invitee_id) where status in ('pending', 'accepted');

alter table public.dist_release_collaborators enable row level security;
revoke all on public.dist_release_collaborators from anon, authenticated;
grant select, insert, update, delete on public.dist_release_collaborators to authenticated;

drop policy if exists dist_collab_select on public.dist_release_collaborators;
create policy dist_collab_select on public.dist_release_collaborators
  for select to authenticated
  using (owner_id = (select auth.uid()) or invitee_id = (select auth.uid()));

drop policy if exists dist_collab_insert on public.dist_release_collaborators;
create policy dist_collab_insert on public.dist_release_collaborators
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and status = 'pending'
    and exists (
      select 1 from public.dist_releases r
      where r.id = release_id and r.owner_id = (select auth.uid())
    )
  );

drop policy if exists dist_collab_owner_update on public.dist_release_collaborators;
create policy dist_collab_owner_update on public.dist_release_collaborators
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.dist_releases r
      where r.id = release_id and r.owner_id = (select auth.uid())
    )
  );

drop policy if exists dist_collab_invitee_update on public.dist_release_collaborators;
create policy dist_collab_invitee_update on public.dist_release_collaborators
  for update to authenticated
  using (invitee_id = (select auth.uid()) and status = 'pending')
  with check (invitee_id = (select auth.uid()) and status in ('accepted', 'declined'));

drop policy if exists dist_collab_delete on public.dist_release_collaborators;
create policy dist_collab_delete on public.dist_release_collaborators
  for delete to authenticated
  using (owner_id = (select auth.uid()));

create or replace function public.dist_collab_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'pending' then
      raise exception 'Invites start as pending';
    end if;
    return new;
  end if;
  if new.release_id is distinct from old.release_id
     or new.owner_id is distinct from old.owner_id
     or new.invitee_id is distinct from old.invitee_id then
    raise exception 'That invite cannot be reassigned';
  end if;
  if (select auth.uid()) = old.invitee_id and (select auth.uid()) is distinct from old.owner_id then
    if new.role is distinct from old.role then
      raise exception 'Only the owner changes the role';
    end if;
    if old.status <> 'pending' or new.status not in ('accepted', 'declined') then
      raise exception 'You can accept or decline a pending invite';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.dist_collab_guard() from public, anon;
grant execute on function public.dist_collab_guard() to authenticated;

drop trigger if exists dist_collab_guard on public.dist_release_collaborators;
create trigger dist_collab_guard
  before insert or update on public.dist_release_collaborators
  for each row execute function public.dist_collab_guard();

-- Accepted collaborators can read the release. Editors can edit a draft the same way the owner can.
-- Viewers do not get an update policy. Status changes still go through the existing release actions.
create or replace function public.release_visible(p_release uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.dist_releases r
    where r.id = p_release
      and (
        r.owner_id = (select auth.uid())
        or public.my_rank() >= 3
        or exists (
          select 1 from public.dist_release_collaborators c
          where c.release_id = r.id
            and c.invitee_id = (select auth.uid())
            and c.status = 'accepted'
        )
      )
  );
$$;

create or replace function public.release_editable(p_release uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.dist_releases r
    where r.id = p_release
      and r.status in ('draft', 'changes_requested', 'rejected')
      and (
        r.owner_id = (select auth.uid())
        or exists (
          select 1 from public.dist_release_collaborators c
          where c.release_id = r.id
            and c.invitee_id = (select auth.uid())
            and c.status = 'accepted'
            and c.role = 'editor'
        )
      )
  );
$$;

drop policy if exists "dist releases collaborator read" on public.dist_releases;
create policy "dist releases collaborator read" on public.dist_releases
  for select to authenticated
  using (
    exists (
      select 1 from public.dist_release_collaborators c
      where c.release_id = id
        and c.invitee_id = (select auth.uid())
        and c.status = 'accepted'
    )
  );

drop policy if exists "dist releases collaborator update" on public.dist_releases;
create policy "dist releases collaborator update" on public.dist_releases
  for update to authenticated
  using (
    status in ('draft', 'changes_requested', 'rejected')
    and exists (
      select 1 from public.dist_release_collaborators c
      where c.release_id = id
        and c.invitee_id = (select auth.uid())
        and c.status = 'accepted'
        and c.role = 'editor'
    )
  )
  with check (
    status in ('draft', 'changes_requested', 'rejected')
    and exists (
      select 1 from public.dist_release_collaborators c
      where c.release_id = id
        and c.invitee_id = (select auth.uid())
        and c.status = 'accepted'
        and c.role = 'editor'
    )
  );
