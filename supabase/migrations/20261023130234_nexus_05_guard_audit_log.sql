create or replace function public.log_admin(p_target uuid, p_action text, p_detail jsonb default '{}')
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.my_rank() < 2 then raise exception 'Staff only'; end if;
  insert into public.admin_actions (actor_id, target_id, action, detail) values (auth.uid(), p_target, p_action, p_detail);
end;
$$;
