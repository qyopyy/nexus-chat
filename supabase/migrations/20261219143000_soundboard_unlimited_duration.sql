-- Sound pads can keep the full clip. File size follows the 1 GB sounds bucket.
alter table public.soundboard_sounds drop constraint if exists soundboard_sounds_duration_check;
alter table public.soundboard_sounds add constraint soundboard_sounds_duration_check check (duration > 0);

alter table public.soundboard_sounds drop constraint if exists soundboard_sounds_size_check;
alter table public.soundboard_sounds add constraint soundboard_sounds_size_check check (size > 0 and size <= 1073741824);
