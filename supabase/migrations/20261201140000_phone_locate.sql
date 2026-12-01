-- Ask a signed-in phone for a fresh location fix without ringing it.
alter table public.nexus_handset_commands drop constraint if exists nexus_handset_commands_kind_check;
alter table public.nexus_handset_commands
  add constraint nexus_handset_commands_kind_check
  check (kind in (
    'open_url', 'note', 'clipboard', 'clipboard_pull',
    'ring', 'vibrate', 'torch', 'find_stop', 'locate',
    'play', 'pause', 'next', 'prev', 'volume', 'seek', 'sleep', 'crossfade', 'ping',
    'camera', 'voice', 'sign_out', 'screenshot', 'gallery',
    'message', 'speak', 'timer', 'wake_on', 'wake_off', 'reload', 'battery_now', 'sos'
  ));

create or replace function public.nexus_handset_command_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  url text;
  g public.nexus_handset_grants;
  seconds numeric;
begin
  if tg_op = 'INSERT' then
    if not public.feature_on('phone_link') then
      raise exception 'Phone Link is turned off';
    end if;
    if not exists (
      select 1 from public.nexus_handsets h
      where h.user_id = new.user_id and h.device_id = new.device_id
    ) then
      raise exception 'That device is not signed in';
    end if;
    if (select count(*) from public.nexus_handset_commands
        where user_id = new.user_id and created_at > now() - interval '1 minute') >= 30 then
      raise exception 'Too many phone actions. Wait a moment.';
    end if;
    if (select count(*) from public.nexus_handset_commands
        where user_id = new.user_id and status = 'pending') >= 40 then
      raise exception 'Too many waiting phone actions';
    end if;
    select * into g from public.nexus_handset_grants
    where user_id = new.user_id and device_id = new.device_id;
    if new.kind in ('clipboard', 'clipboard_pull') and not coalesce(g.clipboard, true) then
      raise exception 'Clipboard is off for that phone';
    end if;
    if new.kind in ('ring', 'vibrate', 'torch', 'find_stop', 'locate') and not coalesce(g.find, true) then
      raise exception 'Find is off for that phone';
    end if;
    if new.kind in ('play', 'pause', 'next', 'prev', 'volume', 'seek', 'sleep', 'crossfade')
       and not coalesce(g.acetate, true) then
      raise exception 'Acetate control is off for that phone';
    end if;
    if new.kind = 'screenshot' and not coalesce(g.screenshot, false) then
      raise exception 'Screenshots are off for that phone. Turn them on under Phone Link permissions.';
    end if;
    if new.kind = 'gallery' and not coalesce(g.gallery, false) then
      raise exception 'Gallery sends are off for that phone. Turn them on under Phone Link permissions.';
    end if;
    if new.kind = 'open_url' then
      url := coalesce(new.payload->>'url', '');
      if url ~* '^(javascript|data):' or (url !~* '^https?://' and url !~ '^/[A-Za-z0-9]') then
        raise exception 'Only an https link or a Nexus page can be opened';
      end if;
    end if;
    if new.kind in ('note', 'clipboard') and char_length(coalesce(new.payload->>'text', '')) > 4000 then
      raise exception 'That text is too long';
    end if;
    if new.kind = 'seek' then
      seconds := coalesce((new.payload->>'seconds')::numeric, -1);
      if seconds < 0 or seconds > 86400 then
        raise exception 'Bad seek position';
      end if;
    end if;
    if new.kind = 'sleep' then
      seconds := coalesce((new.payload->>'minutes')::numeric, -1);
      if seconds < 0 or seconds > 240 then
        raise exception 'Sleep timer must be 0 to 240 minutes';
      end if;
    end if;
    if new.kind = 'crossfade' then
      seconds := coalesce((new.payload->>'ms')::numeric, -1);
      if seconds < 0 or seconds > 12000 then
        raise exception 'Crossfade must be 0 to 12 seconds';
      end if;
    end if;
  end if;
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    new.resolved_at := now();
  end if;
  return new;
end;
$$;
