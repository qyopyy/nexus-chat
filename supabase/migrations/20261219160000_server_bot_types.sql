-- Official server bots: moderation, welcome, levels, polls, DJ, and translate.
-- Also lets staff install Utility, Game, and Stats bots. The live install function
-- still rejected those three keys even after the table check was widened.

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', b.id, 'authenticated', 'authenticated', b.email, '',
       '{"provider":"bot","providers":["bot"]}'::jsonb,
       jsonb_build_object('username', b.username, 'display_name', b.display_name), now(), now()
from (values
  ('00000000-0000-4000-8000-00000000b010'::uuid, 'modbot@bots.nexus.invalid', 'modbot', 'Mod Bot'),
  ('00000000-0000-4000-8000-00000000b011'::uuid, 'welcomebot@bots.nexus.invalid', 'welcomebot', 'Welcome Bot'),
  ('00000000-0000-4000-8000-00000000b012'::uuid, 'levelbot@bots.nexus.invalid', 'levelbot', 'Level Bot'),
  ('00000000-0000-4000-8000-00000000b013'::uuid, 'pollbot@bots.nexus.invalid', 'pollbot', 'Poll Bot'),
  ('00000000-0000-4000-8000-00000000b014'::uuid, 'djbot@bots.nexus.invalid', 'djbot', 'DJ Bot'),
  ('00000000-0000-4000-8000-00000000b015'::uuid, 'translatebot@bots.nexus.invalid', 'translatebot', 'Translate Bot')
) as b(id, email, username, display_name)
where not exists (select 1 from auth.users u where u.id = b.id);

update public.profiles set
  is_bot = true,
  avatar_color = case id
    when '00000000-0000-4000-8000-00000000b010' then '#ED4245'
    when '00000000-0000-4000-8000-00000000b011' then '#57F287'
    when '00000000-0000-4000-8000-00000000b012' then '#FAA61A'
    when '00000000-0000-4000-8000-00000000b013' then '#5865F2'
    when '00000000-0000-4000-8000-00000000b014' then '#1DB954'
    when '00000000-0000-4000-8000-00000000b015' then '#00A8FC'
    else avatar_color end,
  bio = case id
    when '00000000-0000-4000-8000-00000000b010' then 'Server rules and staff: /rules /mods /report'
    when '00000000-0000-4000-8000-00000000b011' then 'Welcome text and server info: /welcome /serverinfo'
    when '00000000-0000-4000-8000-00000000b012' then 'XP rank and leaderboard: /rank /leaderboard'
    when '00000000-0000-4000-8000-00000000b013' then 'Quick polls: /poll Question | A | B'
    when '00000000-0000-4000-8000-00000000b014' then 'Listen together: /nowplaying /queue'
    when '00000000-0000-4000-8000-00000000b015' then 'Translate a line: /translate hu Hello'
    else bio end
where id in (
  '00000000-0000-4000-8000-00000000b010',
  '00000000-0000-4000-8000-00000000b011',
  '00000000-0000-4000-8000-00000000b012',
  '00000000-0000-4000-8000-00000000b013',
  '00000000-0000-4000-8000-00000000b014',
  '00000000-0000-4000-8000-00000000b015'
);

alter table public.space_bot_installs drop constraint if exists space_bot_installs_system_key_check;
alter table public.space_bot_installs add constraint space_bot_installs_system_key_check
  check (system_key is null or system_key = any (array[
    'nexus','music','orders','fun','trivia','spotify','utility','games','stats',
    'mod','welcome','level','poll','dj','translate'
  ]));

create or replace function public.install_bot_to_space(
  p_space uuid, p_system_key text default null, p_community_bot_id uuid default null
)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  iid uuid;
  bot public.community_bots;
begin
  if me is null then raise exception 'Sign in first'; end if;
  if not public.is_space_staff(p_space) then raise exception 'Server staff can invite bots'; end if;
  if (p_system_key is null) = (p_community_bot_id is null) then
    raise exception 'Pick one system bot or one community bot';
  end if;
  if p_system_key is not null then
    if p_system_key not in ('nexus','music','orders','fun','trivia','spotify','utility','games','stats','mod','welcome','level','poll','dj','translate') then
      raise exception 'Unknown system bot';
    end if;
    insert into public.space_bot_installs (space_id, system_key, installed_by)
    values (p_space, p_system_key, me)
    on conflict do nothing
    returning id into iid;
    if iid is null then
      select id into iid from public.space_bot_installs where space_id = p_space and system_key = p_system_key;
    end if;
    return iid;
  end if;
  select * into bot from public.community_bots where id = p_community_bot_id;
  if bot.id is null then raise exception 'Bot not found'; end if;
  if not bot.public and bot.owner_id <> me then raise exception 'That bot is private'; end if;
  insert into public.space_bot_installs (space_id, community_bot_id, installed_by)
  values (p_space, p_community_bot_id, me)
  on conflict do nothing
  returning id into iid;
  if iid is null then
    select id into iid from public.space_bot_installs where space_id = p_space and community_bot_id = p_community_bot_id;
  end if;
  return iid;
end;
$$;

create or replace function public.list_public_bots()
returns json language plpgsql security definer set search_path to '' as $function$
declare community json;
begin
  select coalesce(json_agg(json_build_object('kind', 'community', 'id', b.id, 'slug', b.slug, 'name', b.name, 'description', b.description,
    'color', b.color, 'avatar_url', b.avatar_url, 'commands', b.commands, 'uses', b.uses) order by b.created_at desc), '[]'::json)
  into community from public.community_bots b where b.public = true;
  return json_build_object(
    'system', json_build_array(
      json_build_object('kind','system','key','nexus','slug','nexusbot','name','Nexus Bot','description','Dice, 8-ball, choose-one — and your new-release alerts.','color','#5865F2','commands', json_build_array('/help','/roll','/flip','/8ball','/choose')),
      json_build_object('kind','system','key','utility','slug','utilitybot','name','Utility Bot','description','Calculator, world clock, weather, dictionary, reminders and QR codes.','color','#00A8FC','commands', json_build_array('/calc','/time','/weather','/define','/remind','/qr')),
      json_build_object('kind','system','key','games','slug','gamebot','name','Game Bot','description','Number guessing, would-you-rather, truth or dare, riddles and slots.','color','#F23F43','commands', json_build_array('/guess','/wyr','/truth','/dare','/riddle','/reveal','/slots')),
      json_build_object('kind','system','key','stats','slug','statsbot','name','Stats Bot','description','Message counts, top chatters this week and user info.','color','#FAA61A','commands', json_build_array('/stats','/top','/userinfo')),
      json_build_object('kind','system','key','music','slug','musicbot','name','Music Bot','description','ISRCs, track & UPC lookup, new releases and artist follows with release alerts.','color','#EB459E','commands', json_build_array('/isrc','/song','/upc','/newreleases','/follow','/following','/unfollow')),
      json_build_object('kind','system','key','spotify','slug','spotifybot','name','Spotify Bot','description','Search Spotify tracks, albums, and artists.','color','#1DB954','commands', json_build_array('/spotify','/track','/album','/artist')),
      json_build_object('kind','system','key','fun','slug','funbot','name','Fun Bot','description','Jokes, facts, rock-paper-scissors, rates & ships.','color','#FEE75C','commands', json_build_array('/joke','/fact','/rps','/rate','/ship')),
      json_build_object('kind','system','key','trivia','slug','triviabot','name','Trivia Bot','description','20+ music & general trivia questions.','color','#57F287','commands', json_build_array('/trivia','/answer')),
      json_build_object('kind','system','key','orders','slug','orderbot','name','Order Bot','description','Premium plans and your order status.','color','#3BA55D','commands', json_build_array('/premium','/orders')),
      json_build_object('kind','system','key','mod','slug','modbot','name','Mod Bot','description','Server rules, staff list, and a report line.','color','#ED4245','commands', json_build_array('/rules','/mods','/report')),
      json_build_object('kind','system','key','welcome','slug','welcomebot','name','Welcome Bot','description','Welcome text and a short server card.','color','#57F287','commands', json_build_array('/welcome','/serverinfo')),
      json_build_object('kind','system','key','level','slug','levelbot','name','Level Bot','description','Your XP rank and the server leaderboard.','color','#FAA61A','commands', json_build_array('/rank','/leaderboard')),
      json_build_object('kind','system','key','poll','slug','pollbot','name','Poll Bot','description','Start a poll from chat.','color','#5865F2','commands', json_build_array('/poll')),
      json_build_object('kind','system','key','dj','slug','djbot','name','DJ Bot','description','What the server music room is playing.','color','#1DB954','commands', json_build_array('/nowplaying','/queue')),
      json_build_object('kind','system','key','translate','slug','translatebot','name','Translate Bot','description','Translate a line into another language.','color','#00A8FC','commands', json_build_array('/translate'))
    ),
    'community', community);
end;
$function$;

create or replace function public.bot_by_slug(p_slug text)
returns json
language plpgsql security definer set search_path = '' as $$
declare
  slug text := lower(trim(p_slug));
  row public.community_bots;
begin
  if slug in ('nexusbot','nexus') then
    return json_build_object('kind','system','key','nexus','slug','nexusbot','name','Nexus Bot','description','Fun slash commands for every chat.','color','#5865F2','commands', json_build_array('/help','/roll','/flip','/8ball','/choose'));
  elsif slug in ('musicbot','music') then
    return json_build_object('kind','system','key','music','slug','musicbot','name','Music Bot','description','ISRC codes, Deezer + Spotify track lookup.','color','#EB459E','commands', json_build_array('/isrc','/song','/upc','/spotify','/track'));
  elsif slug in ('orderbot','orders') then
    return json_build_object('kind','system','key','orders','slug','orderbot','name','Order Bot','description','Premium plans and your order status.','color','#3BA55D','commands', json_build_array('/premium','/orders'));
  elsif slug in ('funbot','fun') then
    return json_build_object('kind','system','key','fun','slug','funbot','name','Fun Bot','description','Jokes, facts, rock-paper-scissors, rates & ships.','color','#FEE75C','commands', json_build_array('/joke','/fact','/rps','/rate','/ship'));
  elsif slug in ('triviabot','trivia') then
    return json_build_object('kind','system','key','trivia','slug','triviabot','name','Trivia Bot','description','Quick trivia rounds in any chat.','color','#57F287','commands', json_build_array('/trivia','/answer'));
  elsif slug in ('spotifybot','spotify') then
    return json_build_object('kind','system','key','spotify','slug','spotifybot','name','Spotify Bot','description','Search Spotify tracks, albums, and artists.','color','#1DB954','commands', json_build_array('/spotify','/track','/album','/artist'));
  elsif slug in ('utilitybot','utility') then
    return json_build_object('kind','system','key','utility','slug','utilitybot','name','Utility Bot','description','Calculator, world clock, weather, dictionary, reminders and QR codes.','color','#00A8FC','commands', json_build_array('/calc','/time','/weather','/define','/remind','/qr'));
  elsif slug in ('gamebot','games') then
    return json_build_object('kind','system','key','games','slug','gamebot','name','Game Bot','description','Number guessing, would-you-rather, truth or dare, riddles and slots.','color','#F23F43','commands', json_build_array('/guess','/wyr','/truth','/dare','/riddle','/reveal','/slots'));
  elsif slug in ('statsbot','stats') then
    return json_build_object('kind','system','key','stats','slug','statsbot','name','Stats Bot','description','Message counts, top chatters this week and user info.','color','#FAA61A','commands', json_build_array('/stats','/top','/userinfo'));
  elsif slug in ('modbot','mod') then
    return json_build_object('kind','system','key','mod','slug','modbot','name','Mod Bot','description','Server rules, staff list, and a report line.','color','#ED4245','commands', json_build_array('/rules','/mods','/report'));
  elsif slug in ('welcomebot','welcome') then
    return json_build_object('kind','system','key','welcome','slug','welcomebot','name','Welcome Bot','description','Welcome text and a short server card.','color','#57F287','commands', json_build_array('/welcome','/serverinfo'));
  elsif slug in ('levelbot','level') then
    return json_build_object('kind','system','key','level','slug','levelbot','name','Level Bot','description','Your XP rank and the server leaderboard.','color','#FAA61A','commands', json_build_array('/rank','/leaderboard'));
  elsif slug in ('pollbot','poll') then
    return json_build_object('kind','system','key','poll','slug','pollbot','name','Poll Bot','description','Start a poll from chat.','color','#5865F2','commands', json_build_array('/poll'));
  elsif slug in ('djbot','dj') then
    return json_build_object('kind','system','key','dj','slug','djbot','name','DJ Bot','description','What the server music room is playing.','color','#1DB954','commands', json_build_array('/nowplaying','/queue'));
  elsif slug in ('translatebot','translate') then
    return json_build_object('kind','system','key','translate','slug','translatebot','name','Translate Bot','description','Translate a line into another language.','color','#00A8FC','commands', json_build_array('/translate'));
  end if;

  select * into row from public.community_bots where community_bots.slug = slug and (public = true or owner_id = auth.uid());
  if row.id is null then return null; end if;
  return json_build_object(
    'kind','community','id',row.id,'slug',row.slug,'name',row.name,'description',row.description,
    'color',row.color,'avatar_url',row.avatar_url,'owner_id',row.owner_id,'public',row.public,
    'commands',row.commands,'uses',row.uses,'created_at',row.created_at
  );
end;
$$;
