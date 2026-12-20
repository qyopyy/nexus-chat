-- Unapplied until the owner approves. Do not run this against the live project from an agent.
-- Raises the Shield 360 vault bucket cap from 5 GB to 50 GB so a later global-limit
-- increase can store a larger original as one object. New uploads still cannot
-- exceed the project's global Storage file size limit (50 MB on the Free plan).
-- Originals over that object cap continue to be stored as parts plus a manifest.

update storage.buckets
set file_size_limit = 53687091200
where id = 'shield-vault';
