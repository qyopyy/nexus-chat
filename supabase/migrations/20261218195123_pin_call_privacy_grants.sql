-- Column grants for PIN-call privacy. Already applied on the live database.
grant select, insert, update (pin_calls_enabled, server_call_join) on public.user_privacy to authenticated;
