-- Nexus Drop integrity: let a drop carry the sender-computed SHA-256 of its
-- file, so the receiver can verify the download byte-for-byte (the pattern
-- Drive uses for vault files).
--
-- WRITTEN BUT NOT APPLIED by the v1.75.0 batch — applying it needs Martin's
-- separate approval. The client already degrades gracefully without it:
-- senders compute the hash and retry the insert without the field when the
-- column is missing, and receivers verify only when a hash is present.
--
-- The nexus_drop_validate trigger inspects named columns only, so the new
-- column does not affect it. Existing rows keep sha256 = null (unverified),
-- which the UI labels honestly.

alter table public.nexus_drops
  add column if not exists sha256 text
  check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$');
