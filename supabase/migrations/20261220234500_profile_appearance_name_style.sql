-- Winter Christmas update: real + realtime theme/profile styling.
-- appearance: server-synced theme choice (incl. Christmas default vs an
-- explicit Default/other pick) + snow/lights/sound FX settings, applied
-- across devices via the existing profiles realtime subscription.
-- name_style: colored / font / animated username, shown to everyone.
-- Avatar decorations already live in profiles.avatar_decoration (text),
-- so the new Christmas decoration ids need no schema change.
-- Idempotent. Apply in the Supabase SQL editor (or supabase db push).
-- Until applied, the client keeps everything in localStorage and sync
-- silently no-ops — settings never break.

alter table public.profiles add column if not exists appearance jsonb;
alter table public.profiles add column if not exists name_style jsonb;
