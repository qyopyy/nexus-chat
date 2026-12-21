-- Server-side global message search (1.33.0): chatDelight.searchAllMessages
-- now matches with ilike in Postgres instead of downloading the newest 400
-- messages and filtering in the browser. ilike '%...%' cannot use a b-tree,
-- so add pg_trgm GIN indexes to keep it fast as the table grows.
-- Idempotent: safe to run more than once. Apply in the Supabase SQL editor
-- (or supabase db push) — not auto-applied by the app.

create extension if not exists pg_trgm;

create index if not exists messages_content_trgm_idx
  on public.messages using gin (content gin_trgm_ops);

create index if not exists messages_attachment_name_trgm_idx
  on public.messages using gin (attachment_name gin_trgm_ops);
