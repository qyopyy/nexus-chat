create or replace function public.admin_list_space_verifications(p_status text default 'pending')
returns json language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  return (select coalesce(json_agg(x), '[]'::json) from (
    select r.*, json_build_object('name', s.name, 'icon_url', s.icon_url, 'icon_color', s.icon_color, 'verified', s.verified) as space,
           (select count(*) from public.space_members m where m.space_id = r.space_id) as members
    from public.space_verification_requests r left join public.spaces s on s.id = r.space_id
    where r.status = p_status
    order by case when p_status = 'pending' then r.created_at end asc, r.created_at desc
    limit 100) x);
end $$;
revoke execute on function public.admin_list_space_verifications(text) from public, anon;
grant execute on function public.admin_list_space_verifications(text) to authenticated;
