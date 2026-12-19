create or replace function public.linkbio_page_json(r public.linkbio_pages, p_owner boolean default false)
returns json
language plpgsql
stable
set search_path to ''
as $fn$
declare
  owner_role text;
  prest json;
begin
  select site_role into owner_role from public.profiles where id = r.owner_id;
  begin
    prest := public.linkbio_presence(r.username);
  exception when others then
    prest := json_build_object('status', 'offline');
  end;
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
    'show_presence', coalesce(r.show_presence, true),
    'nsfw', r.nsfw,
    'seo_title', r.seo_title,
    'seo_description', r.seo_description,
    'banner_url', r.banner_url,
    'music_url', r.music_url,
    'custom_status', r.custom_status,
    'verified', public.linkbio_owner_verified(r.owner_id),
    'site_role', owner_role,
    'badges', public.linkbio_owner_badges(r.owner_id),
    'presence', prest,
    'created_at', case when p_owner then r.created_at else null end,
    'updated_at', case when p_owner then r.updated_at else null end
  );
end;
$fn$;
