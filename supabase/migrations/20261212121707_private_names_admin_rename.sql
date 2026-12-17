create table if not exists public.private_names (
  owner_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('space', 'member')),
  target text not null,
  scope text not null default '',
  name text not null check (char_length(name) between 1 and 40),
  updated_at timestamptz not null default now(),
  primary key (owner_id, kind, target, scope)
);
alter table public.private_names enable row level security;

drop policy if exists private_names_owner on public.private_names;
create policy private_names_owner on public.private_names
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

revoke all on public.private_names from anon, public;
grant select, insert, update, delete on public.private_names to authenticated;

create or replace function public.admin_set_display_name(p_user uuid, p_name text)
returns text
language plpgsql
security definer
set search_path to ''
as $$
declare
  v text := left(trim(coalesce(p_name, '')), 32);
  old text;
  target_rank int;
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  if p_user is null then raise exception 'Missing user'; end if;
  if char_length(v) < 1 then raise exception 'Name can''t be empty'; end if;
  select public.role_rank(site_role), display_name into target_rank, old from public.profiles where id = p_user;
  if target_rank is null then raise exception 'User not found'; end if;
  if p_user <> auth.uid() and target_rank >= public.my_rank() then
    raise exception 'Cannot rename someone at or above your rank';
  end if;
  update public.profiles set display_name = v where id = p_user;
  insert into public.admin_actions (actor_id, action, target_id, detail)
    values (auth.uid(), 'set_display_name', p_user, jsonb_build_object('old', old, 'new', v));
  return v;
end;
$$;
revoke all on function public.admin_set_display_name(uuid, text) from public, anon;
grant execute on function public.admin_set_display_name(uuid, text) to authenticated;

create or replace function public.admin_rename_space(p_space uuid, p_name text)
returns text
language plpgsql
security definer
set search_path to ''
as $$
declare
  v text := left(trim(coalesce(p_name, '')), 60);
  old text;
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  if char_length(v) < 1 then raise exception 'Name can''t be empty'; end if;
  select name into old from public.spaces where id = p_space;
  if old is null then raise exception 'Server not found'; end if;
  update public.spaces set name = v where id = p_space;
  insert into public.admin_actions (actor_id, action, target_id, detail)
    values (auth.uid(), 'rename_space', null, jsonb_build_object('space', p_space, 'old', old, 'new', v));
  return v;
end;
$$;
revoke all on function public.admin_rename_space(uuid, text) from public, anon;
grant execute on function public.admin_rename_space(uuid, text) to authenticated;
