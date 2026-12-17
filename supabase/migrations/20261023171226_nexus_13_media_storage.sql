insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('dist-files', 'dist-files', false, 1073741824, array['image/jpeg','image/png','audio/wav','audio/x-wav','audio/wave','audio/vnd.wave','audio/flac','audio/x-flac']),
  ('videos', 'videos', false, null, array['video/mp4','video/quicktime','video/webm','video/x-m4v','video/x-matroska']),
  ('video-thumbs', 'video-thumbs', true, 10485760, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy "dist files upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'dist-files' and (storage.foldername(name))[1] = (select auth.uid())::text
              and public.release_editable(public.try_uuid((storage.foldername(name))[2])));
create policy "dist files update" on storage.objects for update to authenticated
  using (bucket_id = 'dist-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "dist files read" on storage.objects for select to authenticated
  using (bucket_id = 'dist-files' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.my_rank()) >= 3));

create policy "video files upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'videos' and (storage.foldername(name))[1] = (select auth.uid())::text and not public.is_banned());
create policy "video files read" on storage.objects for select to authenticated
  using (bucket_id = 'videos' and public.video_watchable(public.try_uuid((storage.foldername(name))[2])));
create policy "thumbs upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'video-thumbs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "thumbs update" on storage.objects for update to authenticated
  using (bucket_id = 'video-thumbs' and (storage.foldername(name))[1] = (select auth.uid())::text);

do $$
declare t text;
begin
  foreach t in array array['dist_releases','dist_tracks','videos','video_comments'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
