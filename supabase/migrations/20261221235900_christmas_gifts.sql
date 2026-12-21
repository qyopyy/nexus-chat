-- Christmas Gifts (1.36.0): daily December gift calendar + admin presents.
-- gift_claims records one claim per user per December door; gift_tokens is the
-- collectible inventory (unique emoji tokens, rarity tiers, unique serials).
-- Owners read only their own rows (RLS); all writes go through the two
-- security-definer RPCs below, so a claim is atomic and once-per-day, premium
-- extension reuses the same greatest(now, premium_until) + days rule as
-- grant_premium, and admin presents are rank-checked (my_rank() >= 3) and
-- audit-logged via log_admin. Admins gift UNLIMITED — no cap in the RPC.
-- Idempotent. Apply in the Supabase SQL editor (or supabase db push).
-- Until applied, the app answers "setup pending" and keeps claims/tokens in
-- on-device storage instead of failing.

create table if not exists public.gift_claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  day integer not null check (day between 1 and 31),
  premium_days integer not null default 0 check (premium_days between 0 and 7),
  claimed_at timestamptz not null default now(),
  unique (user_id, day)
);

create table if not exists public.gift_tokens (
  id uuid primary key default gen_random_uuid(),
  serial text not null unique check (serial ~ '^NXG-[0-9]{4}-[A-Z0-9]{6}$'),
  owner uuid not null references public.profiles (id) on delete cascade,
  rarity text not null check (rarity in ('common', 'rare', 'epic', 'legendary', 'mythic')),
  emoji text not null,
  name text not null,
  source text not null default 'calendar' check (source in ('calendar', 'admin')),
  day integer check (day is null or day between 1 and 31),
  gifted_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists gift_tokens_owner_idx on public.gift_tokens (owner, created_at desc);
create index if not exists gift_claims_user_idx on public.gift_claims (user_id, day);

alter table public.gift_claims enable row level security;
alter table public.gift_tokens enable row level security;

drop policy if exists "gift_claims own read" on public.gift_claims;
create policy "gift_claims own read" on public.gift_claims
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "gift_tokens own read" on public.gift_tokens;
create policy "gift_tokens own read" on public.gift_tokens
  for select to authenticated using (auth.uid() = owner);

-- Extend the caller's premium by p_days (0 = token only). Keeps an active
-- higher-or-equal tier; otherwise sets p_tier. Mirrors grant_premium's rule.
create or replace function public.apply_gift_premium(p_user uuid, p_tier text, p_days int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_days is null or p_days <= 0 then return; end if;
  perform set_config('nexus.admin_write', 'on', true);
  update public.profiles
     set premium_tier = case
           when premium_until is not null and premium_until > now()
                and premium_tier is not null and public.tier_rank(premium_tier) >= public.tier_rank(p_tier)
             then premium_tier
           else p_tier
         end,
         premium_until = greatest(coalesce(premium_until, now()), now()) + make_interval(days => p_days)
   where id = p_user;
  perform set_config('nexus.admin_write', 'off', true);
end;
$$;

-- Claim today's (or a missed) December door. The client sends the
-- deterministic reward from the shared table; the server clamps premium to
-- 0–7, validates the rarity, enforces once-per-day via the unique
-- constraint, mints the token and extends premium — all in one transaction.
create or replace function public.claim_daily_gift(
  p_day int, p_premium_days int, p_tier text, p_rarity text, p_emoji text, p_name text, p_serial text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  inserted_claim boolean := false;
begin
  if me is null then raise exception 'Sign in first'; end if;
  if p_day is null or p_day < 1 or p_day > 31 then raise exception 'Bad gift day'; end if;
  if p_rarity not in ('common', 'rare', 'epic', 'legendary', 'mythic') then raise exception 'Bad rarity'; end if;
  if p_serial is null or p_serial !~ '^NXG-[0-9]{4}-[A-Z0-9]{6}$' then raise exception 'Bad serial'; end if;

  insert into public.gift_claims (user_id, day, premium_days)
  values (me, p_day, least(greatest(coalesce(p_premium_days, 0), 0), 7))
  on conflict (user_id, day) do nothing
  returning true into inserted_claim;

  if not coalesce(inserted_claim, false) then
    return jsonb_build_object('already', true, 'day', p_day);
  end if;

  insert into public.gift_tokens (serial, owner, rarity, emoji, name, source, day)
  values (p_serial, me, p_rarity, left(coalesce(p_emoji, '🎁'), 16), left(coalesce(p_name, 'Gift Token'), 80), 'calendar', p_day)
  on conflict (serial) do nothing;

  perform public.apply_gift_premium(me, coalesce(p_tier, 'premium'), least(greatest(coalesce(p_premium_days, 0), 0), 7));

  return jsonb_build_object('already', false, 'day', p_day, 'serial', p_serial);
end;
$$;

-- Admin present: rank >= 3 (admin/owner/founder), UNLIMITED gifting — no
-- daily cap, by design. Grants premium days and/or a token to the target and
-- writes an audit row via log_admin.
create or replace function public.admin_gift_present(
  p_target uuid, p_premium_days int, p_tier text, p_rarity text, p_emoji text, p_name text, p_serial text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  if p_target is null or not exists (select 1 from public.profiles where id = p_target) then raise exception 'No such user'; end if;
  if p_rarity not in ('common', 'rare', 'epic', 'legendary', 'mythic') then raise exception 'Bad rarity'; end if;
  if p_serial is null or p_serial !~ '^NXG-[0-9]{4}-[A-Z0-9]{6}$' then raise exception 'Bad serial'; end if;

  insert into public.gift_tokens (serial, owner, rarity, emoji, name, source, day, gifted_by)
  values (p_serial, p_target, p_rarity, left(coalesce(p_emoji, '🎁'), 16), left(coalesce(p_name, 'Gift Token'), 80), 'admin', null, auth.uid())
  on conflict (serial) do nothing;

  perform public.apply_gift_premium(p_target, coalesce(p_tier, 'premium'), least(greatest(coalesce(p_premium_days, 0), 0), 365));

  perform public.log_admin(p_target, 'christmas_gift', jsonb_build_object(
    'rarity', p_rarity, 'serial', p_serial, 'premium_days', coalesce(p_premium_days, 0), 'tier', coalesce(p_tier, 'premium')));

  return jsonb_build_object('ok', true, 'serial', p_serial);
end;
$$;

revoke all on function public.apply_gift_premium(uuid, text, int) from public;
revoke all on function public.claim_daily_gift(int, int, text, text, text, text, text) from public;
revoke all on function public.admin_gift_present(uuid, int, text, text, text, text, text) from public;
grant execute on function public.claim_daily_gift(int, int, text, text, text, text, text) to authenticated, service_role;
grant execute on function public.admin_gift_present(uuid, int, text, text, text, text, text) to authenticated, service_role;
