-- Sabah 10:00 (Türkiye) hatırlatma bildirimi zamanlayıcısı.
-- Supabase → SQL Editor'de ADIM ADIM çalıştırın (kurulum rehberi: docs/kurulum-sabah-hatirlatma.md).

-- ADIM A · Gerekli eklentiler (Database → Extensions ekranından da açılabilir)
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- ADIM B · Zamanlayıcı anahtarını üret ve kasaya (Vault) koy — YALNIZCA BİR KEZ çalıştırın
select vault.create_secret(encode(extensions.gen_random_bytes(24), 'hex'), 'reminder_cron_secret');

-- ADIM C · Anahtarı görüntüle; bu değeri Edge Functions → Secrets'a CRON_SECRET adıyla girin
select decrypted_secret from vault.decrypted_secrets where name = 'reminder_cron_secret';

-- ADIM D · Her gün 07:00 UTC = 10:00 Türkiye saatinde çalıştır
select cron.schedule(
  'kt-daily-reminder-push',
  '0 7 * * *',
  $$
  select net.http_post(
    url := 'https://rxqndfcscmzaexbcpdvm.supabase.co/functions/v1/daily-reminder-push',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'reminder_cron_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);

-- TEST · Hemen bir kez çalıştırmak için:
-- select net.http_post(
--   url := 'https://rxqndfcscmzaexbcpdvm.supabase.co/functions/v1/daily-reminder-push',
--   headers := jsonb_build_object('Content-Type', 'application/json',
--     'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'reminder_cron_secret')),
--   body := '{}'::jsonb);
-- Sonucu görmek için (birkaç saniye sonra):
-- select id, status_code, content from net._http_response order by id desc limit 3;

-- Saati değiştirmek: select cron.alter_job((select jobid from cron.job where jobname = 'kt-daily-reminder-push'), schedule := '0 6 * * *');
-- Kapatmak:         select cron.unschedule('kt-daily-reminder-push');
