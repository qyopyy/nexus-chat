-- Phones often send M4A/MP4 as video/mp4; WAV/MP3 variants differ by OS.
-- Match space-music: no MIME allowlist so uploads aren't rejected by content-type.
update storage.buckets
set allowed_mime_types = null,
    file_size_limit = 104857600
where id = 'nexus-radio';
