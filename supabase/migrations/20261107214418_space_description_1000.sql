create or replace function public.space_set_appearance(p_space uuid, p_icon_url text default null, p_banner_url text default null, p_background_url text default null,
  p_icon_color text default null, p_description text default null, p_name text default null)
returns void language plpgsql security definer set search_path to '' as $function$
begin
  if not public.is_space_staff(p_space) then raise exception 'Staff only'; end if;
  update public.spaces set
    icon_url = coalesce(p_icon_url, icon_url),
    banner_url = coalesce(p_banner_url, banner_url),
    background_url = coalesce(p_background_url, background_url),
    icon_color = coalesce(nullif(trim(p_icon_color), ''), icon_color),
    description = case when p_description is null then description else nullif(left(trim(p_description), 1000), '') end,
    name = case when p_name is null or trim(p_name) = '' then name else left(trim(p_name), 64) end
  where id = p_space;
end;
$function$;
