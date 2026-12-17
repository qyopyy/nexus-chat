alter table public.space_bot_installs drop constraint if exists space_bot_installs_system_key_check;
alter table public.space_bot_installs add constraint space_bot_installs_system_key_check check (system_key is null or system_key = any (array['nexus','music','orders','fun','trivia','spotify','utility','games','stats']));
