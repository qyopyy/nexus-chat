create or replace function public.space_music_on(p_space uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select music_enabled from public.spaces where id = p_space), false);
$$;

create policy "artist pages readable" on public.artist_pages for select to authenticated using (true);
create policy "claims own or staff" on public.artist_claims for select to authenticated
  using (user_id = (select auth.uid()) or (select public.my_rank()) >= 3);
create policy "artist posts readable" on public.artist_posts for select to authenticated using (true);
create policy "artist posts by owner" on public.artist_posts for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and not public.is_banned() and not public.is_muted()
    and exists (select 1 from public.artist_pages p where p.id = page_id and p.owner_id = (select auth.uid()))
  );
create policy "comments readable" on public.artist_post_comments for select to authenticated using (true);
create policy "comments insert" on public.artist_post_comments for insert to authenticated
  with check (author_id = (select auth.uid()) and not public.is_banned() and not public.is_muted());
create policy "watch own read" on public.artist_watch for select to authenticated using (user_id = (select auth.uid()));
create policy "watch own insert" on public.artist_watch for insert to authenticated with check (user_id = (select auth.uid()));
create policy "watch own update" on public.artist_watch for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "tracks read" on public.space_tracks for select to authenticated using (public.is_space_member(space_id));
create policy "tracks add" on public.space_tracks for insert to authenticated
  with check (added_by = (select auth.uid()) and public.is_space_member(space_id) and public.space_music_on(space_id) and not public.is_banned());
create policy "tracks remove" on public.space_tracks for update to authenticated
  using (public.is_space_member(space_id) and (added_by = (select auth.uid())
         or exists (select 1 from public.spaces s where s.id = space_id and s.owner_id = (select auth.uid()))));
create policy "player read" on public.space_player for select to authenticated using (public.is_space_member(space_id));
create policy "player start" on public.space_player for insert to authenticated
  with check (public.is_space_member(space_id) and public.space_music_on(space_id));
create policy "player control" on public.space_player for update to authenticated
  using (public.is_space_member(space_id) and public.space_music_on(space_id));

create policy "attachments member read" on storage.objects for select to authenticated
  using (bucket_id = 'attachments' and public.is_conversation_member(public.try_uuid((storage.foldername(name))[1])));

insert into storage.buckets (id, name, public, file_size_limit)
values ('space-music', 'space-music', false, 52428800), ('artist-media', 'artist-media', true, 52428800)
on conflict (id) do nothing;
create policy "space music upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'space-music' and public.is_space_member(public.try_uuid((storage.foldername(name))[1]))
              and public.space_music_on(public.try_uuid((storage.foldername(name))[1])));
create policy "space music read" on storage.objects for select to authenticated
  using (bucket_id = 'space-music' and public.is_space_member(public.try_uuid((storage.foldername(name))[1])));
create policy "artist media upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'artist-media' and exists (
    select 1 from public.artist_pages p
    where p.id::text = (storage.foldername(name))[1] and p.owner_id = (select auth.uid())));

do $$
declare t text;
begin
  foreach t in array array['artist_posts','artist_post_comments','artist_pages','space_tracks','space_player','spaces'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;
