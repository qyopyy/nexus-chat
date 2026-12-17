create or replace function public.create_order(p_tier text, p_months int default 1)
returns json language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  seller uuid := public.seller_id();
  amt numeric;
  v_order bigint;
  conv uuid;
  bconv uuid;
  uname text;
  hook text;
  bot uuid := '00000000-0000-4000-8000-00000000b002';
begin
  if me is null then raise exception 'Sign in first'; end if;
  if public.is_banned() then raise exception 'You are banned'; end if;
  if me = seller then raise exception 'You own the shop 🙂'; end if;
  if public.tier_price(p_tier) is null or p_months not in (1, 3, 6, 12) then raise exception 'Pick a plan'; end if;
  if (select count(*) from public.premium_orders where user_id = me and status in ('pending', 'awaiting_payment')) >= 3 then
    raise exception 'You already have open orders — finish or cancel those first';
  end if;
  amt := round(public.tier_price(p_tier) * p_months, 2);
  insert into public.premium_orders (user_id, tier, months, amount_usd) values (me, p_tier, p_months, amt) returning id into v_order;
  select '@' || username into uname from public.profiles where id = me;

  if not exists (select 1 from public.friendships where (requester_id = me and addressee_id = seller) or (requester_id = seller and addressee_id = me)) then
    insert into public.friendships (requester_id, addressee_id, status) values (me, seller, 'pending');
  end if;

  conv := public.dm_between(me, seller);
  insert into public.messages (conversation_id, author_id, content)
  values (conv, me, format('Hi! I''d like to buy %s for %s month%s — $%s. (Order #%s) 🛒', public.tier_name(p_tier), p_months, case when p_months > 1 then 's' else '' end, amt, v_order));

  perform public.bot_say(bot, public.dm_between(bot, seller), format(
    E'🧾 New order #%s\n%s wants %s · %s month%s · $%s\n1) Send them your PayPal address privately in your chat\n2) When the money arrives: Studio → Orders → Mark paid → Activate',
    v_order, uname, public.tier_name(p_tier), p_months, case when p_months > 1 then 's' else '' end, amt));
  bconv := public.dm_between(bot, me);
  perform public.bot_say(bot, bconv, format(
    E'Thanks for your order #%s! 💜\n%s · %s month%s · $%s\nqyopy will send you the PayPal address privately in your chat. Send exactly $%s and put "Order #%s" in the note. Your plan turns on as soon as the payment is confirmed — I''ll message you here.',
    v_order, public.tier_name(p_tier), p_months, case when p_months > 1 then 's' else '' end, amt, amt, v_order));

  select value into hook from public.dist_settings where key = 'order_webhook';
  if hook is not null and hook like 'https://%' then
    perform net.http_post(url := hook, headers := '{"Content-Type":"application/json"}'::jsonb,
      body := jsonb_build_object('content', format('🧾 New Nexus order #%s — %s · %s · %s mo · $%s', v_order, uname, public.tier_name(p_tier), p_months, amt), 'username', 'Nexus Orders'));
  end if;
  return json_build_object('order_id', v_order, 'amount', amt, 'conversation_id', conv, 'bot_conversation_id', bconv);
end;
$$;

create or replace function public.cancel_my_order(p_order bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.premium_orders set status = 'cancelled', updated_at = now()
  where id = p_order and user_id = auth.uid() and status in ('pending', 'awaiting_payment');
  if not found then raise exception 'Order can''t be cancelled'; end if;
end;
$$;

create or replace function public.set_order_status(p_order bigint, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  o public.premium_orders;
  bot uuid := '00000000-0000-4000-8000-00000000b002';
  v_until timestamptz;
  msg text;
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  if p_status not in ('pending','awaiting_payment','paid','fulfilled','cancelled') then raise exception 'Unknown status'; end if;
  select * into o from public.premium_orders where id = p_order;
  if o.id is null then raise exception 'Order not found'; end if;
  update public.premium_orders set status = p_status, note = coalesce(nullif(trim(coalesce(p_note, '')), ''), note), handled_by = auth.uid(), updated_at = now() where id = p_order;
  if p_status = 'fulfilled' and o.status <> 'fulfilled' then
    perform set_config('nexus.admin_write', 'on', true);
    update public.profiles set
      premium_tier = case when premium_until > now() and public.tier_rank(premium_tier) > public.tier_rank(o.tier) then premium_tier else o.tier end,
      premium_until = greatest(coalesce(premium_until, now()), now()) + make_interval(days => 30 * o.months)
    where id = o.user_id returning premium_until into v_until;
    perform set_config('nexus.admin_write', 'off', true);
    msg := format(E'✅ Order #%s is complete — %s is active until %s. Enjoy! ⚡', o.id, public.tier_name(o.tier), to_char(v_until, 'YYYY-MM-DD'));
  elsif p_status = 'paid' then
    msg := format('💸 Payment for order #%s received — activating your plan now.', o.id);
  elsif p_status = 'awaiting_payment' then
    msg := format('⏳ Order #%s is waiting for your payment of $%s (PayPal details are in your chat with qyopy).', o.id, o.amount_usd);
  elsif p_status = 'cancelled' then
    msg := format('❌ Order #%s was cancelled.%s', o.id, coalesce(' ' || nullif(trim(coalesce(p_note, '')), ''), ''));
  end if;
  if msg is not null then perform public.bot_say(bot, public.dm_between(bot, o.user_id), msg); end if;
end;
$$;

create or replace function public.grant_premium(p_user uuid, p_tier text, p_days int)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  if p_tier is not null and public.tier_rank(p_tier) = 0 then raise exception 'Unknown plan'; end if;
  perform set_config('nexus.admin_write', 'on', true);
  update public.profiles set premium_tier = case when p_days > 0 then p_tier else null end,
    premium_until = case when p_days > 0 then greatest(coalesce(premium_until, now()), now()) + make_interval(days => p_days) else null end
  where id = p_user;
  perform set_config('nexus.admin_write', 'off', true);
  perform public.log_admin(p_user, 'premium', jsonb_build_object('tier', p_tier, 'days', p_days));
end;
$$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.expired_messages(int) from authenticated;
revoke execute on function public.dm_between(uuid, uuid) from authenticated;
revoke execute on function public.bot_say(uuid, uuid, text) from authenticated;
