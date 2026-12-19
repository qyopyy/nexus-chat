create table if not exists public.bot_state (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  kind text not null check (kind in ('trivia', 'guess', 'riddle')),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (conversation_id, kind)
);
alter table public.bot_state enable row level security;
revoke all on public.bot_state from anon, authenticated;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-8000-00000000b007', 'authenticated', 'authenticated', 'utilitybot@bots.nexus.invalid', '',
   '{"provider":"bot","providers":["bot"]}', '{"username":"utilitybot","display_name":"Utility Bot"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-8000-00000000b008', 'authenticated', 'authenticated', 'gamebot@bots.nexus.invalid', '',
   '{"provider":"bot","providers":["bot"]}', '{"username":"gamebot","display_name":"Game Bot"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-8000-00000000b009', 'authenticated', 'authenticated', 'statsbot@bots.nexus.invalid', '',
   '{"provider":"bot","providers":["bot"]}', '{"username":"statsbot","display_name":"Stats Bot"}', now(), now())
on conflict (id) do nothing;

insert into public.profiles (id, username, display_name, avatar_color, bio, is_bot)
values
  ('00000000-0000-4000-8000-00000000b007', 'utilitybot', 'Utility Bot', '#00A8FC', 'Tools: /calc /time /weather /define /remind /qr', true),
  ('00000000-0000-4000-8000-00000000b008', 'gamebot', 'Game Bot', '#F23F43', 'Chat games: /guess /wyr /truth /dare /riddle /slots', true),
  ('00000000-0000-4000-8000-00000000b009', 'statsbot', 'Stats Bot', '#FAA61A', 'Chat stats: /stats /top /userinfo', true)
on conflict (id) do update set username = excluded.username, display_name = excluded.display_name, avatar_color = excluded.avatar_color, bio = excluded.bio, is_bot = true;

update public.profiles set bio = case id
  when '00000000-0000-4000-8000-00000000b001' then 'Type /help in any chat · sends your new-release alerts'
  when '00000000-0000-4000-8000-00000000b003' then 'Music: /isrc /song /upc /newreleases /follow /following /unfollow'
  when '00000000-0000-4000-8000-00000000b004' then 'Fun: /joke /fact /rps /rate /ship'
  when '00000000-0000-4000-8000-00000000b005' then 'Trivia night: /trivia /answer — 20+ questions'
  when '00000000-0000-4000-8000-00000000b006' then 'Spotify: /spotify /track /album /artist'
  when '00000000-0000-4000-8000-00000000b002' then 'Premium plans & receipts: /premium /orders'
  else bio end
where id in ('00000000-0000-4000-8000-00000000b001', '00000000-0000-4000-8000-00000000b002', '00000000-0000-4000-8000-00000000b003',
             '00000000-0000-4000-8000-00000000b004', '00000000-0000-4000-8000-00000000b005', '00000000-0000-4000-8000-00000000b006');
