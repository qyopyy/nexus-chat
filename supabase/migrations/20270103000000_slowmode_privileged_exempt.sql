-- Slowmode exemption for privileged site roles (founder request, 2026-12-24).
--
-- The enforce_slowmode() trigger (20261024163049) already exempts bots and
-- members who are owner/admin OF THE SPACE. This replacement adds the site
-- side: anyone whose profile site_role ranks at VIP or above — vip (1),
-- moderator (2), admin (3), owner (4), founder (5) via public.rank_of() —
-- skips the message-send cooldown everywhere. Regular members (rank 0) are
-- unchanged, and the space owner/admin exemption is preserved verbatim.
--
-- WRITTEN BUT NOT APPLIED — applying needs Martin's separate approval.
-- Until applied, the server trigger keeps enforcing slowmode on privileged
-- users too; the shipped client only stops SHOWING them the countdown.

create or replace function public.enforce_slowmode() returns trigger
language plpgsql security definer set search_path = '' as $$
declare sm integer; s uuid; last timestamptz;
begin
  select slowmode, space_id into sm, s from public.conversations where id = new.conversation_id;
  if coalesce(sm, 0) = 0 or s is null or new.bot_name is not null then return new; end if;
  if exists (select 1 from public.space_members where space_id = s and user_id = new.author_id and role in ('owner','admin')) then return new; end if;
  -- site staff (moderator and up) and VIPs are exempt
  if public.rank_of(new.author_id) >= 1 then return new; end if;
  select max(created_at) into last from public.messages where conversation_id = new.conversation_id and author_id = new.author_id;
  if last is not null and last > now() - make_interval(secs => sm) then
    raise exception 'Slow mode is on — you can send another message in % s', ceil(extract(epoch from (last + make_interval(secs => sm) - now())));
  end if;
  return new;
end $$;
revoke execute on function public.enforce_slowmode() from public, anon, authenticated;
