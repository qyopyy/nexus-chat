-- Shield originals can be up to 5 GB per file.
update storage.buckets
set file_size_limit = 5368709120
where id = 'shield-vault';
