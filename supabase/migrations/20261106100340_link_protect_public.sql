create or replace function public.linkbio_public(p_username text, p_unlock text default null)
returns json
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  r public.linkbio_pages;
  j json;
  locked boolean;
begin
  select * into r from public.linkbio_pages
  where username = lower(trim(p_username)) and published = true;
  if r.id is null then return null; end if;
  if coalesce(r.suspended, false) then
    return json_build_object(
      'id', r.id,
      'username', r.username,
      'display_name', r.display_name,
      'suspended', true,
      'suspend_reason', coalesce(r.suspend_reason, 'This Nexus Link was suspended for security.'),
      'published', false,
      'locked', true,
      'links', '[]'::jsonb,
      'theme', coalesce(r.theme, 'midnight'),
      'background', 'none',
      'animated_bg', false,
      'font', 'glow',
      'glow', false,
      'accent', null,
      'premium', false,
      'view_count', 0,
      'show_branding', true,
      'bio', null,
      'music_url', null,
      'banner_url', null,
      'custom_status', null
    );
  end if;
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
