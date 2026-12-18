-- Expanded pre-save appearance settings. Apply after the pre-save service
-- migration; existing campaigns retain their original theme and gain defaults.
begin;

alter table public.presave_campaigns drop constraint if exists presave_campaigns_theme_check;
alter table public.presave_campaigns
  add constraint presave_campaigns_theme_check check (theme in (
    'midnight', 'paper', 'aurora', 'sunset', 'galaxy', 'nebula', 'starlight',
    'ocean', 'forest', 'rose', 'ember', 'arctic', 'lavender', 'monochrome',
    'neon', 'champagne', 'custom'
  ));
alter table public.presave_campaigns
  add column if not exists background_url text,
  add column if not exists background_overlay integer not null default 55,
  add column if not exists background_motion boolean not null default true,
  add column if not exists background_color text not null default '#101019',
  add column if not exists text_color text not null default '#f5f5fb',
  add column if not exists button_style text not null default 'rounded',
  add column if not exists font_style text not null default 'modern';
alter table public.presave_campaigns drop constraint if exists presave_campaigns_background_url_check;
alter table public.presave_campaigns add constraint presave_campaigns_background_url_check check (public.presave_valid_https(background_url));
alter table public.presave_campaigns drop constraint if exists presave_campaigns_background_overlay_check;
alter table public.presave_campaigns add constraint presave_campaigns_background_overlay_check check (background_overlay between 0 and 90);
alter table public.presave_campaigns drop constraint if exists presave_campaigns_background_color_check;
alter table public.presave_campaigns add constraint presave_campaigns_background_color_check check (background_color ~ '^#[0-9a-fA-F]{6}$');
alter table public.presave_campaigns drop constraint if exists presave_campaigns_text_color_check;
alter table public.presave_campaigns add constraint presave_campaigns_text_color_check check (text_color ~ '^#[0-9a-fA-F]{6}$');
alter table public.presave_campaigns drop constraint if exists presave_campaigns_button_style_check;
alter table public.presave_campaigns add constraint presave_campaigns_button_style_check check (button_style in ('rounded', 'pill', 'square'));
alter table public.presave_campaigns drop constraint if exists presave_campaigns_font_style_check;
alter table public.presave_campaigns add constraint presave_campaigns_font_style_check check (font_style in ('modern', 'editorial', 'mono'));

-- Keep the narrow public projection. Drafts, owner identities and provider
-- credentials remain private; the original campaign RLS/MFA policies apply.
create or replace function public.presave_public(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'slug', c.slug, 'title', c.title, 'artist', c.artist, 'description', c.description,
    'release_at', c.release_at, 'artwork_url', c.artwork_url, 'theme', c.theme,
    'layout', c.layout, 'accent', c.accent, 'button_label', c.button_label,
    'spotify_uri', c.spotify_uri, 'links', c.links, 'show_countdown', c.show_countdown,
    'background_url', c.background_url, 'background_overlay', c.background_overlay,
    'background_motion', c.background_motion, 'background_color', c.background_color,
    'text_color', c.text_color, 'button_style', c.button_style, 'font_style', c.font_style
  ) from public.presave_campaigns c where c.slug = p_slug and c.published;
$$;
revoke all on function public.presave_public(text) from public;
grant execute on function public.presave_public(text) to anon, authenticated, service_role;

commit;
