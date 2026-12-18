-- Admin traffic shield. When active, the app stops serving members and /api returns 503.
-- Staff (rank 3 and up, including the founder) can still open Nexus and turn it off.

insert into public.site_notices (id, body, active)
values (
  'shield',
  'Nexus is in protection mode. Heavy traffic is paused so the site can stay up. Try again shortly.',
  false
)
on conflict (id) do nothing;

create or replace function public.shield_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select active from public.site_notices where id = 'shield'), false);
$$;

revoke all on function public.shield_active() from public;
grant execute on function public.shield_active() to anon, authenticated;

-- Founder, owner, and admin can change notices. Moderators and members cannot.
drop policy if exists site_notices_write on public.site_notices;
create policy site_notices_write on public.site_notices
  for all to authenticated
  using (public.my_rank() >= 3)
  with check (public.my_rank() >= 3);
