alter table public.profiles
  add column if not exists site_role text not null default 'member'
    check (site_role in ('owner', 'admin', 'moderator', 'vip', 'member')),
  add column if not exists avatar_decoration text check (char_length(avatar_decoration) <= 32),
  add column if not exists banner_color text check (char_length(banner_color) <= 32),
  add column if not exists bio text check (char_length(bio) <= 190),
  add column if not exists banned_until timestamptz,
  add column if not exists ban_reason text check (char_length(ban_reason) <= 200);
