-- Run only after verifying the endpoint and saving the independent cron bearer in Vault.
-- Vault names: lh_sandbox_origin = https://<ref>.supabase.co and lh_sandbox_tick = CRON_SECRET
BEGIN;
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;
DO $$ BEGIN
 IF (SELECT count(*) FROM vault.decrypted_secrets WHERE name='lh_sandbox_tick'
    AND decrypted_secret ~ '^[A-Za-z0-9_-]{32,}$')<>1 OR
    (SELECT count(*) FROM vault.decrypted_secrets WHERE name='lh_sandbox_origin'
    AND decrypted_secret ~ '^https://[a-z]{20}[.]supabase[.]co$')<>1 THEN
   RAISE EXCEPTION 'Missing cron configuration';
 END IF;
END $$;
SELECT cron.schedule('legalhub-sandbox-sync','*/15 * * * *',$job$
  SELECT net.http_get(
    url:=(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='lh_sandbox_origin'
      AND decrypted_secret ~ '^https://[a-z]{20}[.]supabase[.]co$')||'/functions/v1/legalhub-sandbox/sync',
    headers:=jsonb_build_object('Authorization','Bearer '||
      (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='lh_sandbox_tick')),
    timeout_milliseconds:=80000
  );
$job$);
COMMIT;
