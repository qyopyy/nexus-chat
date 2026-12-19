create or replace function public.protect_profile_columns()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('nexus.admin_write', true), '') = 'on' then return new; end if;
  if auth.uid() is null then return new; end if;
  if new.site_role is distinct from old.site_role
     or new.banned_until is distinct from old.banned_until
     or new.ban_reason is distinct from old.ban_reason
     or new.username is distinct from old.username
     or new.id is distinct from old.id
     or new.created_at is distinct from old.created_at then
    raise exception 'You are not allowed to change that';
  end if;
  return new;
end;
$$;

create trigger protect_profile
  before update on public.profiles
  for each row execute function public.protect_profile_columns();

create or replace function public.role_rank(r text)
returns int language sql immutable set search_path = '' as $$
  select case r when 'owner' then 4 when 'admin' then 3 when 'moderator' then 2 when 'vip' then 1 else 0 end;
$$;

create or replace function public.my_rank()
returns int language sql stable security definer set search_path = '' as $$
  select coalesce((select public.role_rank(site_role) from public.profiles where id = (select auth.uid())), 0);
$$;

create or replace function public.rank_of(p_user uuid)
returns int language sql stable security definer set search_path = '' as $$
  select coalesce((select public.role_rank(site_role) from public.profiles where id = p_user), 0);
$$;

create or replace function public.is_banned()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select banned_until > now() from public.profiles where id = (select auth.uid())), false);
$$;

create or replace function public.first_user_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles where site_role = 'owner' and id <> new.id) then
    perform set_config('nexus.admin_write', 'on', true);
    update public.profiles set site_role = 'owner' where id = new.id;
  end if;
  return new;
end;
$$;

create trigger on_profile_created_owner
  after insert on public.profiles
  for each row execute function public.first_user_owner();
