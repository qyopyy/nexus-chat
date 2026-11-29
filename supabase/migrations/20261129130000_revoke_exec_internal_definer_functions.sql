-- Trigger functions are never called through the API, and two unused RPCs: nobody needs EXECUTE on them.
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
      and p.proname in ('acetate_notify','acetate_storage_guard','bump_last_message','gram_count','handle_new_user',
        'log_release_status','nexus_locator_track','notify_call_ring','notify_new_message','poll_votes_guard',
        'presave_before_update','shield_quota','vault_quota','space_has_channel_access','space_update_role')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.sig);
  end loop;
end $$;
