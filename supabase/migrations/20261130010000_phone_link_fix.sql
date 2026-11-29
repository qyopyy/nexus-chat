-- Phone Link fix:
--  1. Phones accept commands from the owner's own signed-in computers by default
--     (the per-phone switch in Phone Link still turns it off).
--  2. Background battery: a phone app that is asleep can still report battery through a
--     per-device secret. It only updates battery/charging/bg_seen on that one row.
--  3. A sleeping phone gets a wake-up notification when its computer sends a command.

alter table public.nexus_handsets
  add column if not exists bg_secret text check (bg_secret is null or char_length(bg_secret) between 24 and 80),
  add column if not exists bg_seen timestamptz;

alter table public.nexus_handsets alter column control_enabled set default true;
update public.nexus_handsets set control_enabled = true where kind = 'phone' and control_enabled is false;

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

-- Wake a sleeping phone: when its last heartbeat is older than 90 s, send a push so the
-- owner can tap it and Nexus runs the waiting command. One push per device per 30 s.
create or replace function public.nexus_handset_command_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  cfg public.push_config;
begin
  if not exists (
    select 1 from public.nexus_handsets h
    where h.user_id = new.user_id and h.device_id = new.device_id
      and h.control_enabled
      and h.last_seen < now() - interval '90 seconds'
  ) then
    return new;
  end if;
  if exists (
    select 1 from public.nexus_handset_commands c
    where c.user_id = new.user_id and c.device_id = new.device_id
      and c.id <> new.id and c.created_at > now() - interval '30 seconds'
  ) then
    return new;
  end if;
  select * into cfg from public.push_config where id = 1;
  if cfg.secret is null then return new; end if;
  perform net.http_post(
    url := 'https://fcnabeudhdlugruqzezn.supabase.co/functions/v1/phone-wake',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', cfg.secret),
    body := jsonb_build_object('command_id', new.id),
    timeout_milliseconds := 5000);
  return new;
exception when others then
  return new;
end;
$$;

revoke all on function public.nexus_handset_command_push() from public, anon, authenticated;

drop trigger if exists nexus_handset_command_push on public.nexus_handset_commands;
create trigger nexus_handset_command_push
  after insert on public.nexus_handset_commands
  for each row execute function public.nexus_handset_command_push();
