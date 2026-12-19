-- Logged-out visitors (anon) could call 121 SECURITY DEFINER functions. Lock the ones that only make sense
-- for signed-in users (mutations, admin tools, personal data). Public-page helpers stay callable:
-- linkbio_public/hit/click/check_password/presence/owner_*/invite_check/log_security, premium_gift_preview,
-- space_invite_preview, untitled_share_resolve/record_listen/profile/follow_list, gram_profile/gram_view/gram_feed,
-- release_by_code, list_public_bots, bot_by_slug, user_by_username, and the RLS helper predicates
-- (can_see_conversation, is_space_staff, space_role, space_has_channel_access, bump_can_see).
do $$
declare
  r record;
  login_only text[] := array[
    -- trigger functions (never called directly)
    'check_game_invite_pref','notification_inbox_on_message','pulse_like_bump','untitled_bump_track_count',
    -- admin
    'admin_clear_push','admin_create_badge','linkbio_admin_block_host','linkbio_admin_clear_links','linkbio_admin_list',
    'linkbio_admin_network','linkbio_admin_set_badge','linkbio_admin_set_premium','linkbio_admin_set_published',
    'linkbio_admin_set_username','linkbio_admin_unblock_host','linkbio_admin_suspend','claim_set','claim_dispute',
    'create_premium_gift','list_premium_gifts','bump_expire_stale',
    -- Wump / Bump (personal location data)
    'bump_create_group','bump_create_invite','bump_follow_list','bump_get_profile','bump_heartbeat','bump_inbox',
    'bump_join_group','bump_leave_group','bump_nearby','bump_publish','bump_redeem_invite','bump_send_message',
    'bump_set_follow','bump_set_place','bump_thread','bump_upsert_profile','bump_clear','bump_group_members_list',
    'bump_list_groups','bump_my_presence','wump_explore_mark','wump_explore_stats','wump_save_place',
    'wump_delete_saved_place','wump_list_saved_places',
    -- account / chat
    'claim_username','release_username','make_primary_username','my_music_link','set_music_share','presence_heartbeat',
    'notification_inbox_mark_read','list_saved_messages','toggle_save_message','pin_message','unpin_message',
    'search_messages','capsule_info','redeem_premium_gift','unlock_channel','vault_share_create','vault_usage',
    'linkbio_invite_create','linkbio_invite_list','linkbio_invite_redeem','linkbio_invite_revoke','linkbio_mine',
    'linkbio_save','linkbio_stats','untitled_share_create',
    -- bots / servers (management)
    'create_community_bot','update_community_bot','install_bot_to_space','uninstall_bot_from_space','create_channel',
    'space_assign_role','space_clear_media','space_create_invite','space_create_role','space_delete_channel',
    'space_delete_role','space_revoke_invite','space_set_appearance','space_set_channel','space_set_info',
    'space_set_role','space_set_slowmode','space_set_vanity','space_update_role'
  ];
  n int := 0;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where ns.nspname = 'public' and p.proname = any(login_only)
  loop
    execute format('revoke execute on function %s from public, anon', r.sig);
    execute format('grant execute on function %s to authenticated, service_role', r.sig);
    n := n + 1;
  end loop;
  raise notice 'locked % function signatures', n;
end $$;

-- trigger functions don't need to be callable by anyone directly
revoke execute on function public.check_game_invite_pref() from authenticated;
revoke execute on function public.notification_inbox_on_message() from authenticated;
revoke execute on function public.pulse_like_bump() from authenticated;
revoke execute on function public.untitled_bump_track_count() from authenticated;

-- mutable search_path warning
do $$ declare r record; begin
  for r in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid=p.pronamespace
           where n.nspname='public' and p.proname='linkbio_is_premium' loop
    execute format('alter function %s set search_path = %L', r.sig, '');
  end loop;
end $$;
