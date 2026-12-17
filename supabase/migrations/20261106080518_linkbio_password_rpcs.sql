create or replace function public.linkbio_page_json(r public.linkbio_pages, p_owner boolean default false)
returns json
language plpgsql
stable
set search_path to ''
as $fn$
begin
  return json_build_object(
    'id', r.id,
    'owner_id', case when p_owner then r.owner_id else null end,
    'username', r.username,
    'display_name', r.display_name,
    'bio', r.bio,
    'avatar_url', r.avatar_url,
    'links', coalesce(r.links, '[]'::jsonb),
    'theme', r.theme,
    'background', r.background,
    'animated_bg', r.animated_bg,
    'font', r.font,
    'glow', r.glow,
    'accent', r.accent,
    'premium', public.linkbio_is_premium(r),
    'premium_until', case when p_owner then r.premium_until else null end,
    'published', r.published,
    'view_count', r.view_count,
    'password_enabled', r.password_enabled,
    'password_protected', r.password_enabled and r.page_password_hash is not null,
    'button_style', r.button_style,
    'layout', r.layout,
    'show_views', r.show_views,
    'show_branding', r.show_branding,
    'nsfw', r.nsfw,
    'seo_title', r.seo_title,
    'seo_description', r.seo_description,
    'banner_url', r.banner_url,
    'music_url', r.music_url,
    'custom_status', r.custom_status,
    'created_at', case when p_owner then r.created_at else null end,
    'updated_at', case when p_owner then r.updated_at else null end
  );
end;
$fn$;

create or replace function public.linkbio_unlock_token(r public.linkbio_pages)
returns text
language sql
stable
set search_path to ''
as $$
  select encode(
    extensions.digest(
      convert_to(r.username || ':' || coalesce(r.page_password_hash, '') || ':' || to_char(now(), 'IYYY-IW'), 'UTF8'),
      'sha256'
    ),
    'hex'
  );
$$;

create or replace function public.linkbio_public(p_username text, p_unlock text default null)
returns json
language plpgsql
stable
security definer
set search_path to ''
as $fn$
declare r public.linkbio_pages;
declare locked boolean;
declare j json;
begin
  select * into r from public.linkbio_pages
  where username = lower(trim(p_username)) and published = true;
  if r.id is null then return null; end if;
  locked := r.password_enabled and r.page_password_hash is not null
    and (p_unlock is null or p_unlock <> public.linkbio_unlock_token(r));
  j := public.linkbio_page_json(r, false);
  if locked then
    j := (j::jsonb || jsonb_build_object(
      'locked', true,
      'bio', null,
      'links', '[]'::jsonb,
      'music_url', null,
      'banner_url', null,
      'custom_status', null
    ))::json;
  else
    j := (j::jsonb || jsonb_build_object('locked', false))::json;
  end if;
  return j;
end;
$fn$;

create or replace function public.linkbio_check_password(p_username text, p_password text)
returns json
language plpgsql
security definer
set search_path to ''
as $fn$
declare r public.linkbio_pages;
begin
  select * into r from public.linkbio_pages
  where username = lower(trim(p_username)) and published = true;
  if r.id is null then return json_build_object('ok', false, 'error', 'not found'); end if;
  if not (r.password_enabled and r.page_password_hash is not null) then
    return json_build_object('ok', true, 'token', null, 'needed', false);
  end if;
  if p_password is null or length(p_password) < 1 then
    return json_build_object('ok', false, 'error', 'password required');
  end if;
  if extensions.crypt(p_password, r.page_password_hash) <> r.page_password_hash then
    return json_build_object('ok', false, 'error', 'wrong password');
  end if;
  return json_build_object('ok', true, 'token', public.linkbio_unlock_token(r), 'needed', true);
end;
$fn$;

grant execute on function public.linkbio_public(text, text) to anon, authenticated;
grant execute on function public.linkbio_check_password(text, text) to anon, authenticated;
