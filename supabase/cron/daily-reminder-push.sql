-- Sabah 10:00 (Türkiye) hatırlatma bildirimi zamanlayıcısı.
-- Supabase → SQL Editor'de ADIM ADIM çalıştırın (kurulum rehberi: docs/kurulum-sabah-hatirlatma.md).

-- ADIM A · Gerekli eklentiler (Database → Extensions ekranından da açılabilir)
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- ADIM B · Zamanlayıcı anahtarını yalnızca yoksa üret ve kasaya koy
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'reminder_cron_secret') then
    perform vault.create_secret(gen_random_uuid()::text, 'reminder_cron_secret');
  end if;
end;
$$;

-- ADIM C · Değeri log'a, commit'e veya sohbete yazmayın.
-- `supabase db query --remote=<project-ref>` kısıtlı bir SQL rolü kullanır ve
-- Vault değerini çözmeye yetmeyebilir. Aktarım seçenekleri için kurulum rehberine bakın.

-- ADIM D · Aynı adlı eski görev varsa kaldır; sonra her gün 07:00 UTC = 10:00 Türkiye'de kur
select cron.unschedule(jobid)
from cron.job
where jobname = 'kt-daily-reminder-push';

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
