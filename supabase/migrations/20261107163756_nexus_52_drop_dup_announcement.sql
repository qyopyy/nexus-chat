-- the Staff Desk site notice already covers this
drop function if exists public.admin_set_announcement(text, text, text, timestamptz);
alter table public.site_settings drop column if exists announcement, drop column if exists announcement_tone, drop column if exists announcement_link, drop column if exists announcement_until, drop column if exists announcement_at;
