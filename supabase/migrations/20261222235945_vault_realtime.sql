-- Nexus Drive realtime (1.58.0): let the Drive surfaces (Studio Drive, the
-- Drive app, the standalone /drive/app) hear about their own vault changes
-- live — uploads from Snap/chat, share links created elsewhere, deletes —
-- instead of only on the next manual reload. RLS still applies to realtime
-- (rows are only delivered to their owner). Idempotent.
do $$
declare t text;
begin
  foreach t in array array['vault_files', 'vault_shares'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;
