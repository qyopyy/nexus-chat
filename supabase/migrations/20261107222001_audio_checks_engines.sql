alter table public.audio_checks add column if not exists engines jsonb not null default '{}'::jsonb;
