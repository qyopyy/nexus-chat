create or replace function public.register_push(p_kind text, p_endpoint text, p_p256dh text, p_auth text, p_platform text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if p_kind not in ('web', 'fcm') then raise exception 'bad kind'; end if;
  insert into public.push_subscriptions (user_id, kind, endpoint, p256dh, auth, platform, last_seen)
  values (auth.uid(), p_kind, p_endpoint, p_p256dh, p_auth, left(p_platform, 40), now())
  on conflict (endpoint) do update
    set user_id = excluded.user_id, kind = excluded.kind, p256dh = excluded.p256dh, auth = excluded.auth,
        platform = excluded.platform, last_seen = now();
end;
$$;
revoke execute on function public.register_push(text, text, text, text, text) from public, anon;
grant execute on function public.register_push(text, text, text, text, text) to authenticated;
