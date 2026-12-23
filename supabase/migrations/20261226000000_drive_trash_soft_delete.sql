-- Drive trash: soft delete for vault_files (Drive round 2, v1.69.0).
--
-- SHIPPED UNAPPLIED — database migrations are only applied with Martin's
-- explicit approval. The client handles both worlds: before this migration
-- the deleted_at column does not exist, trashSupported() probes for it and
-- every trash feature stays hidden (deletes remain permanent, exactly as
-- before); after it, Delete moves files to a Trash view with a 30-day
-- restore window, and only an explicit "delete forever" / empty-trash (or
-- the retention passing, once a purge job exists) removes bytes.
--
-- What it changes:
--   1. vault_files.deleted_at — null while a file is live, the moment it
--      was trashed otherwise. A plain nullable column: no existing query,
--      policy or trigger changes meaning.
--   2. A partial index so the trash list (owner + deleted_at) stays fast.
--
-- Deliberately NOT changed:
--   - vault_usage() / the quota trigger: trashed files still occupy real
--     storage (their objects are still in the bucket), so they keep
--     counting toward usage until they are purged for good. That is how
--     every real trash works, and the Trash UI says so.
--   - RLS policies: owner-only read/update/delete already cover the new
--     column; trashing is an UPDATE by the owner, purging a DELETE.

alter table public.vault_files
  add column if not exists deleted_at timestamptz;

create index if not exists vault_files_trash_idx
  on public.vault_files (owner_id, deleted_at desc)
  where deleted_at is not null;
