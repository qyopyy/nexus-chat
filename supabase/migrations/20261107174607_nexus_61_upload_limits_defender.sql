-- every upload bucket allows at least 1 GB (attachments & gram stay at 5 GB)
update storage.buckets set file_size_limit = 1073741824
where id in ('artist-media', 'avatars', 'linkbio-music', 'nexus-radio', 'sounds', 'space-music', 'video-thumbs')
  and (file_size_limit is null or file_size_limit < 1073741824);
-- Profile Defender: up to 50 artist profiles for everyone
create or replace function public.defender_limit(p_tier integer)
returns integer language sql immutable set search_path to '' as $$ select 50; $$;
