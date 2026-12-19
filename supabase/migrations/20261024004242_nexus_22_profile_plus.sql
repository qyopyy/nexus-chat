alter table public.profiles add column if not exists view_count int not null default 0;
alter table public.profiles add column if not exists like_count int not null default 0;
alter table public.profiles add column if not exists profile_effect text check (profile_effect in ('none','aurora','stars','hearts','snow','matrix','confetti','fire','bubbles','neon'));
alter table public.profiles add column if not exists profile_border text check (profile_border in ('none','rainbow','neon','gold','fire','ice'));
alter table public.profiles add column if not exists profile_theme text check (profile_theme in ('none','midnight','sunset','ocean','forest','candy','mono'));

create or replace function public.protect_profile_columns()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('nexus.admin_write', true), '') = 'on' then return new; end if;
  if auth.uid() is null then return new; end if;
  if new.site_role is distinct from old.site_role
     or new.banned_until is distinct from old.banned_until
     or new.ban_reason is distinct from old.ban_reason
     or new.muted_until is distinct from old.muted_until
     or new.mute_reason is distinct from old.mute_reason
     or new.member_no is distinct from old.member_no
     or new.username is distinct from old.username
     or new.view_count is distinct from old.view_count
     or new.like_count is distinct from old.like_count
     or new.id is distinct from old.id
     or new.created_at is distinct from old.created_at then
    raise exception 'You are not allowed to change that';
  end if;
  return new;
end;
$$;

-- one view per visitor per day counts towards the all-time total
create table if not exists public.profile_views (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  viewer_id  uuid not null references public.profiles (id) on delete cascade,
  day        date not null default current_date,
  primary key (profile_id, viewer_id, day)
);
create index if not exists profile_views_viewer_idx on public.profile_views (viewer_id);
alter table public.profile_views enable row level security;

create or replace function public.record_profile_view(p_profile uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  if auth.uid() is null or auth.uid() = p_profile then
    select view_count into n from public.profiles where id = p_profile;
    return coalesce(n, 0);
  end if;
  insert into public.profile_views (profile_id, viewer_id) values (p_profile, auth.uid()) on conflict do nothing;
  if found then
    perform set_config('nexus.admin_write', 'on', true);
    update public.profiles set view_count = view_count + 1 where id = p_profile returning view_count into n;
    perform set_config('nexus.admin_write', 'off', true);
  else
    select view_count into n from public.profiles where id = p_profile;
  end if;
  return coalesce(n, 0);
end;
$$;

create table if not exists public.profile_likes (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (profile_id, user_id)
);
create index if not exists profile_likes_user_idx on public.profile_likes (user_id);
alter table public.profile_likes enable row level security;
create policy "profile likes own read" on public.profile_likes for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.toggle_profile_like(p_profile uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare
  liked boolean;
  n int;
begin
  if auth.uid() is null or auth.uid() = p_profile then raise exception 'You can''t like your own profile'; end if;
  if public.is_banned() then raise exception 'You are banned'; end if;
  perform set_config('nexus.admin_write', 'on', true);
  if exists (select 1 from public.profile_likes where profile_id = p_profile and user_id = auth.uid()) then
    -- unlike
    with gone as (select 1 from public.profile_likes where profile_id = p_profile and user_id = auth.uid())
    select 1 into n from gone;
    perform public.unlike_profile_row(p_profile, auth.uid());
    update public.profiles set like_count = greatest(0, like_count - 1) where id = p_profile returning like_count into n;
    liked := false;
  else
    insert into public.profile_likes (profile_id, user_id) values (p_profile, auth.uid());
    update public.profiles set like_count = like_count + 1 where id = p_profile returning like_count into n;
    liked := true;
  end if;
  perform set_config('nexus.admin_write', 'off', true);
  return json_build_object('liked', liked, 'count', n);
end;
$$;
