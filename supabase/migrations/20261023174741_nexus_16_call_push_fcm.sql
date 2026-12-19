create or replace function public.notify_call_ring()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  cfg public.push_config;
begin
  if new.kind <> 'ring' then return new; end if;
  select * into cfg from public.push_config where id = 1;
  if cfg.secret is null then return new; end if;
  perform net.http_post(
    url := 'https://fcnabeudhdlugruqzezn.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', cfg.secret),
    body := jsonb_build_object('call_event_id', new.id),
    timeout_milliseconds := 5000
  );
  return new;
exception when others then
  return new;
end;
$$;
create trigger call_events_push after insert on public.call_events for each row execute function public.notify_call_ring();

create or replace function public.set_fcm_service_account(p_json text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  j jsonb;
begin
  if public.my_rank() < 4 then raise exception 'Only the owner can change push settings'; end if;
  if p_json is null or trim(p_json) = '' then
    update public.push_config set fcm_service_account = null, updated_at = now() where id = 1;
    return;
  end if;
  j := p_json::jsonb;
  if j ->> 'type' <> 'service_account' or j ->> 'project_id' is null or j ->> 'private_key' is null or j ->> 'client_email' is null then
    raise exception 'That is not a Firebase service-account key (JSON)';
  end if;
  update public.push_config set fcm_service_account = p_json, updated_at = now() where id = 1;
end;
$$;

create or replace function public.push_status()
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'web', coalesce((select vapid_private is not null from public.push_config where id = 1), false),
    'fcm', coalesce((select fcm_service_account is not null from public.push_config where id = 1), false),
    'devices', (select count(*) from public.push_subscriptions where user_id = (select auth.uid()))
  );
$$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
