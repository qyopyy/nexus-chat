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
      json_build_object('kind','system','key','orders','slug','orderbot','name','Order Bot','description','Premium plans and your order status.','color','#3BA55D','commands', json_build_array('/premium','/orders'))
    ),
    'community', community);
end;
$function$;
