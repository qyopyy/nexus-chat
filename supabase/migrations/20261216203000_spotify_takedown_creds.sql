-- Server-only reader for the Spotify app used by takedown resolve.
-- The client id and secret themselves are stored in vault, not in this file.
create or replace function public.internal_spotify_takedown_creds()
returns jsonb
language sql
stable
security definer
set search_path = public, vault
as $$
  select jsonb_build_object(
    'client_id', (select decrypted_secret from vault.decrypted_secrets where name = 'spotify_takedown_client_id' limit 1),
    'client_secret', (select decrypted_secret from vault.decrypted_secrets where name = 'spotify_takedown_client_secret' limit 1)
  );
$$;

revoke all on function public.internal_spotify_takedown_creds() from public, anon, authenticated;
grant execute on function public.internal_spotify_takedown_creds() to service_role;
