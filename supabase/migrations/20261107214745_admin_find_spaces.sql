create or replace function public.admin_find_spaces(p_query text)
returns json language plpgsql stable security definer set search_path = '' as $$
declare q text := lower(btrim(coalesce(p_query, '')));
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  if char_length(q) < 2 then return '[]'::json; end if;
  return (select coalesce(json_agg(x), '[]'::json) from (
    select s.id, s.name, s.verified, s.invite_code, s.vanity_code
    from public.spaces s
    where s.invite_code = q or s.vanity_code = q or s.name ilike '%' || replace(replace(q, '%', ''), '_', '\_') || '%'
    order by s.verified desc, s.created_at desc limit 20) x);
end $$;
revoke execute on function public.admin_find_spaces(text) from public, anon;
grant execute on function public.admin_find_spaces(text) to authenticated;
