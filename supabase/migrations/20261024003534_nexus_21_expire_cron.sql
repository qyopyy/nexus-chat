select cron.schedule(
  'nexus-expire-messages',
  '*/15 * * * *',
  $$ select net.http_post(
       url := 'https://fcnabeudhdlugruqzezn.supabase.co/functions/v1/expire',
       headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', (select secret from public.push_config where id = 1)),
       body := '{}'::jsonb,
       timeout_milliseconds := 60000
     ) $$
);
