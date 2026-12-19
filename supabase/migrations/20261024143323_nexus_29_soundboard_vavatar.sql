-- Soundboard: user-uploaded clips (≤30 s, ≤100 MB) in a public bucket
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sounds', 'sounds', true, 104857600, array['audio/mpeg','audio/mp3','audio/wav','audio/x-wav','audio/wave','audio/ogg','audio/webm','audio/aac','audio/mp4','audio/x-m4a','audio/m4a','audio/flac','audio/x-flac','audio/opus'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "sounds own insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'sounds' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "sounds own update" on storage.objects for update to authenticated
  using (bucket_id = 'sounds' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "sounds own remove" on storage.objects for delete to authenticated
  using (bucket_id = 'sounds' and (storage.foldername(name))[1] = auth.uid()::text);

create table public.soundboard_sounds (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 32),
  emoji text not null default '🔊' check (char_length(emoji) between 1 and 16),
  path text not null check (char_length(path) < 300),
  duration real not null check (duration > 0 and duration <= 30.5),
  size bigint not null check (size > 0 and size <= 104857600),
  volume real not null default 1 check (volume between 0.05 and 1),
  created_at timestamptz not null default now()
);
create index soundboard_sounds_owner on public.soundboard_sounds (owner_id, created_at desc);
alter table public.soundboard_sounds enable row level security;

create policy "sounds read own" on public.soundboard_sounds for select to authenticated using (owner_id = (select auth.uid()));
create policy "sounds add own" on public.soundboard_sounds for insert to authenticated
  with check (owner_id = (select auth.uid()) and path like (select auth.uid())::text || '/%');
create policy "sounds edit own" on public.soundboard_sounds for update to authenticated using (owner_id = (select auth.uid()));
create policy "sounds delete own" on public.soundboard_sounds for delete to authenticated using (owner_id = (select auth.uid()));

revoke insert, update on public.soundboard_sounds from authenticated, anon;
grant select, delete on public.soundboard_sounds to authenticated;
grant insert (owner_id, name, emoji, path, duration, size, volume) on public.soundboard_sounds to authenticated;
grant update (name, emoji, volume) on public.soundboard_sounds to authenticated;

create or replace function public.soundboard_limit() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.soundboard_sounds where owner_id = new.owner_id) >= 60 then
    raise exception 'Soundboard is full (60 sounds) — delete one first';
  end if;
  return new;
end $$;
create trigger soundboard_limit before insert on public.soundboard_sounds for each row execute function public.soundboard_limit();

-- V-Avatar look (anime avatar config), stored on the profile
alter table public.profiles add column if not exists vavatar jsonb
  check (vavatar is null or (jsonb_typeof(vavatar) = 'object' and octet_length(vavatar::text) < 6000));
