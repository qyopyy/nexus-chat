-- Founder profile power: force a member's display name from the Admin →
-- Founder tab. Companion to admin_set_username (20261105101032), which
-- already covers the @username with rank, rules and collision checks.
--
-- WRITTEN BUT NOT APPLIED by the founder Admin Panel batch — applying it
-- needs Martin's separate approval. The client already degrades honestly
-- without it: the Founder tab's display-name field detects the missing
-- function and reports that the migration is pending; username renames,
-- the checkmark and suspend/ban all work through the pre-existing RPCs.
--
-- Gate: FOUNDER ONLY (my_rank() >= 5) — this is a brand-new power, gated
-- at the rank Martin asked for. The target guard mirrors
-- admin_set_username: nobody can rename someone at or above their own
-- rank (themselves excepted). The write goes through the sanctioned
-- nexus.admin_write flag exactly like the other admin RPCs —
-- protect_profile_columns is not weakened — and the change is recorded
-- in admin_actions, the same audit table every admin RPC writes to.

create or replace function public.admin_set_display_name(p_user uuid, p_name text)
returns text
language plpgsql
security definer
set search_path to ''
as $$
declare
  v text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  old text;
  target_rank int;
begin
  if public.my_rank() < 5 then raise exception 'Founder only'; end if;
  if p_user is null then raise exception 'Missing user'; end if;
  select public.role_rank(site_role) into target_rank from public.profiles where id = p_user;
  if target_rank is null then raise exception 'User not found'; end if;
  if p_user <> auth.uid() and target_rank >= public.my_rank() then
    raise exception 'Cannot rename someone at or above your rank';
  end if;
  if char_length(v) < 1 or char_length(v) > 40 then
    raise exception 'Display names are 1–40 characters';
  end if;
  select display_name into old from public.profiles where id = p_user;
  if old = v then return v; end if;
  perform set_config('nexus.admin_write', 'on', true);
  update public.profiles set display_name = v where id = p_user;
  perform set_config('nexus.admin_write', 'off', true);
  insert into public.admin_actions (actor_id, action, target_id, detail)
    values (auth.uid(), 'set_display_name', p_user, jsonb_build_object('old', old, 'new', v));
  return v;
end;
$$;
revoke all on function public.admin_set_display_name(uuid, text) from public;
grant execute on function public.admin_set_display_name(uuid, text) to authenticated;
