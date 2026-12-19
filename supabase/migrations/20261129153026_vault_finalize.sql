create or replace function public.vault_lock_bytes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.bytes is distinct from old.bytes or new.path is distinct from old.path or new.owner_id is distinct from old.owner_id)
     and coalesce(current_setting('nexus.vault_finalize', true), '') <> 'on'
     and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'File size and location can''t be changed';
  end if;
  return new;
end;
$$;
revoke all on function public.vault_lock_bytes() from public, anon, authenticated;
drop trigger if exists vault_files_lock_bytes on public.vault_files;
create trigger vault_files_lock_bytes before update on public.vault_files for each row execute function public.vault_lock_bytes();

create or replace function public.vault_finalize(p_id uuid)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare r public.vault_files; real_size bigint; lim bigint; other bigint;
begin
  select * into r from public.vault_files where id = p_id and owner_id = auth.uid();
  if not found then raise exception 'File not found'; end if;
  select (o.metadata ->> 'size')::bigint into real_size from storage.objects o where o.bucket_id = 'user-vault' and o.name = r.path;
  if real_size is null then raise exception 'Upload is not finished yet'; end if;
  select i.limit_bytes into lim from public.storage_limit_info(auth.uid()) i;
  if lim is not null then
    select coalesce(sum(bytes), 0) into other from public.vault_files where owner_id = auth.uid() and id <> p_id;
    if other + real_size > lim then
      raise exception 'Your storage is full (% of % used). Ask an admin for more space or free some up.', pg_size_pretty(other + real_size), pg_size_pretty(lim);
    end if;
  end if;
  perform set_config('nexus.vault_finalize', 'on', true);
  update public.vault_files set bytes = real_size, updated_at = now() where id = p_id;
  perform set_config('nexus.vault_finalize', 'off', true);
  return real_size;
end;
$$;
revoke all on function public.vault_finalize(uuid) from public, anon;
grant execute on function public.vault_finalize(uuid) to authenticated;
