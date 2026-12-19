drop policy if exists untitled_projects_public_read on public.untitled_projects;
create policy untitled_projects_public_read on public.untitled_projects for select using (visibility = 'public');

drop policy if exists untitled_tracks_public_read on public.untitled_tracks;
create policy untitled_tracks_public_read on public.untitled_tracks for select using (
  exists (select 1 from public.untitled_projects p where p.id = project_id and p.visibility = 'public')
);
