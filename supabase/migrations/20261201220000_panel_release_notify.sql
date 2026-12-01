-- The artist can record a status read from panel.nexusproject.cc.
-- Nexus Bot DMs them only when the stage actually changes.

alter table public.dist_releases add column if not exists panel_stage text;

create or replace function public.notify_panel_release(
  p_release uuid,
  p_stage text,
  p_stores jsonb default '{}'::jsonb,
  p_presave text default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.dist_releases;
  stage text := lower(btrim(coalesce(p_stage, '')));
  clean jsonb := '{}'::jsonb;
  k text;
  v text;
  lines text := '';
  presave text := nullif(btrim(coalesce(p_presave, '')), '');
  body text;
begin
  if auth.uid() is null then
    raise exception 'Sign in to check a release';
  end if;
  if stage not in ('pending', 'qc', 'approved', 'live') then
    raise exception 'Stage must be pending, qc, approved, or live';
  end if;
  select * into r from public.dist_releases where id = p_release and owner_id = auth.uid();
  if r.id is null then
    raise exception 'Release not found';
  end if;
  if r.panel_stage = stage then
    return;
  end if;
  for k, v in select * from jsonb_each_text(coalesce(p_stores, '{}'::jsonb)) loop
    v := btrim(v);
    if k !~ '^[A-Za-z0-9 ._-]{2,40}$' then continue; end if;
    if v !~* '^https://' or char_length(v) > 500 then continue; end if;
    clean := clean || jsonb_build_object(k, v);
  end loop;
  if presave is not null and (presave !~* '^https://' or char_length(presave) > 500) then
    presave := null;
  end if;
  perform set_config('nexus.admin_write', 'on', true);
  update public.dist_releases
    set panel_stage = stage,
        store_links = store_links || clean,
        updated_at = now()
    where id = p_release
    returning * into r;
  perform set_config('nexus.admin_write', 'off', true);
  select coalesce(string_agg(format('%s: %s', key, value), E'\n'), '') into lines from jsonb_each_text(clean);
  body := case stage
    when 'pending' then format(E'⏳ **%s** is pending at the panel.', r.title)
    when 'qc' then format(E'🔎 **%s** moved from pending to QC review.', r.title)
    when 'approved' then format(E'✅ **%s** was approved. It is on the way to stores.', r.title)
    else format(E'🎉 **%s** is live.', r.title)
  end;
  if lines <> '' then
    body := body || E'\n' || lines;
  end if;
  if presave is not null then
    body := body || E'\nPre-save: ' || presave;
  end if;
  perform public.dist_notify_owner(r.owner_id, body);
exception when others then
  perform set_config('nexus.admin_write', 'off', true);
  raise;
end $$;

revoke execute on function public.notify_panel_release(uuid, text, jsonb, text) from public, anon;
grant execute on function public.notify_panel_release(uuid, text, jsonb, text) to authenticated;
