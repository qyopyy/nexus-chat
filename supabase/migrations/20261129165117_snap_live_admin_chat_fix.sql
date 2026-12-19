create or replace function public.admin_live_chat(p_stream uuid, p_limit int default 150)
returns table (id bigint, author_id uuid, author text, body text, created_at timestamptz, deleted_at timestamptz, banned boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_rank() < 3 then raise exception 'Admins only'; end if;
  return query
  select c.id, c.author_id, coalesce(p.display_name, p.username), c.body, c.created_at, c.deleted_at,
         public.live_is_banned((select s.host_id from public.live_streams s where s.id = p_stream), c.author_id)
  from public.live_chat c join public.profiles p on p.id = c.author_id
  where c.stream_id = p_stream order by c.id desc limit least(greatest(p_limit, 1), 500);
end;
$$;
