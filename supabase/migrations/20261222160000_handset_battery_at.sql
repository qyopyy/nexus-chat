-- 1.47.0 Devices: timestamp the battery reading itself.
-- Until now `nexus_handsets.battery` was a single untimestamped number: the UI showed it
-- next to `last_seen` (a heartbeat ANY row write bumps), so a days-old percent looked
-- current. `battery_at` records when the percent was actually read; the background
-- runner's RPC stamps it too. The web app degrades gracefully before this runs (it
-- retries the handset write without battery_at), so order is not critical.

alter table public.nexus_handsets
  add column if not exists battery_at timestamptz;

create or replace function public.nexus_handset_bg_report(
  p_device_id text,
  p_secret text,
  p_battery integer,
  p_charging boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  if p_device_id is null or p_secret is null or char_length(p_secret) < 24 then
    return false;
  end if;
  update public.nexus_handsets
     set battery = case when p_battery between 0 and 100 then p_battery::smallint else battery end,
         battery_at = case when p_battery between 0 and 100 then now() else battery_at end,
         charging = coalesce(p_charging, charging),
         bg_seen = now()
   where device_id = p_device_id
     and bg_secret is not null
     and bg_secret = p_secret;
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

revoke all on function public.nexus_handset_bg_report(text, text, integer, boolean) from public;
grant execute on function public.nexus_handset_bg_report(text, text, integer, boolean) to anon, authenticated;
