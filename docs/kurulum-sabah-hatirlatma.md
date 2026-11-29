# Sabah hatırlatma bildirimi — kurulum

Her gün Türkiye saatiyle 10:00'da yöneticilere çekim hatırlatması gönderilir. Fonksiyon, `app_settings.reminder_days` değerini (varsayılan 2) kullanır; arşivlenmemiş ve `job_messages` tablosunda `kind = 'hatirlat'` kaydı olmayan işleri bulur. Uygulama içi bildirim oluşturur ve kayıtlı yönetici cihazlarına Web Push gönderir. WhatsApp mesajını yönetici uygulamadan kendisi gönderir; ücretli WhatsApp API kullanılmaz.

Proje: `rxqndfcscmzaexbcpdvm` · [KT Media Workspace](https://ktmedia111-dot.github.io/kt-media-workspace/)

## 1. Veritabanı

`supabase/migrations/20261130090000_job_messages_and_reminder_settings.sql` zaten uygulanmış olmalı. Bu kurulumu tekrarlarken migration'ı yeniden çalıştırmayın.

## 2. Edge Function

CLI ile giriş yapılmamışsa terminalde:

```sh
npm exec --yes --package=supabase@latest -- supabase login
```

Supabase Dashboard → Account Settings → Access Tokens bölümünden token oluşturup yalnızca terminaldeki isteme yapıştırın. Token'ı sohbete, SQL Editor'e veya dosyaya koymayın. Girişin başarılı olduğunu doğrulayın:

```sh
npm exec --yes --package=supabase@latest -- supabase projects list
```

Fonksiyonu yayınlayın. JWT doğrulaması kapalı olmalı; uç nokta `x-cron-secret` başlığını ayrıca denetler:

```sh
npm exec --yes --package=supabase@latest -- supabase functions deploy daily-reminder-push --no-verify-jwt --remote=rxqndfcscmzaexbcpdvm
```

## 3. Push anahtarları ve zamanlayıcı sırrı

Supabase → **Edge Functions → Secrets** ekranında secret adlarını kontrol edin. Mevcut değerleri açmayın.

`VAPID_PUBLIC_KEY` ve `VAPID_PRIVATE_KEY` adları mevcut olmalı. Uygulamadaki genel anahtar `app.js` içinde tanımlıdır. Özel anahtar `send-job-push` fonksiyonunun kullandığı anahtarla aynı olmalıdır.

SQL Editor'de `supabase/cron/daily-reminder-push.sql` dosyasının **A ve B adımlarını** çalıştırın. B adımı `reminder_cron_secret` değerini yalnızca Vault'ta henüz yoksa üretir.

Vault'taki sırrı **Edge Functions → Secrets** ekranında `CRON_SECRET` adıyla kaydedin. Supabase CLI'nin `db query --remote=<project-ref>` komutu kısıtlı bir SQL rolü kullanır ve Vault şifresini çözmeye yetmeyebilir. Dashboard SQL Editor'de `select decrypted_secret from vault.decrypted_secrets where name = 'reminder_cron_secret';` sorgusunu çalıştırıp değeri kopyalamak, değeri SQL Editor'de geçici olarak gösterir. Bu yolu yalnızca bu görünürlüğü kabul ediyorsanız kullanın; değeri doğrudan Supabase secret alanına yapıştırın, sohbete veya başka bir çıktıya taşımayın. Alternatif olarak veritabanı parolasına sahipseniz doğrudan PostgreSQL bağlantısıyla shell belleğinde aktarın.

## 4. Cron'u kurma

`supabase/cron/daily-reminder-push.sql` dosyasının **D adımını** SQL Editor'de çalıştırın. Bu adım aynı adlı eski görevi kaldırıp her gün `0 7 * * *` UTC (Türkiye saatiyle 10:00) zamanını kurar. Durumu doğrulayın:

```sql
select jobname, schedule, active
from cron.job
where jobname = 'kt-daily-reminder-push';
```

## 5. Test

Fonksiyonu başlıksız çağırın; cevap `403` ve `{"error":"forbidden"}` olmalı. Ardından `supabase/cron/daily-reminder-push.sql` içindeki TEST sorgusunu çalıştırıp birkaç saniye sonra `net._http_response` tablosundan sonucu okuyun. JSON'da `due`, `days`, `admins`, `pushed`, `removed` ve `inApp` alanları görünür.

`due = 0` ise gerçek iş kayıtlarını değiştirmeyin. Daha geniş tarih aralığıyla test etmek gerekirse sadece `app_settings.reminder_days` değerini geçici olarak artırın ve ardından önceki değerine geri alın. `inApp` değeri `ok` olmalı. `pushed = 0` aboneliği olmayan yönetici cihazları için normal olabilir; cihazda uygulama zilinden bildirimleri açın. iPhone'da önce Safari → Paylaş → Ana Ekrana Ekle adımını uygulayın.

## Notlar

- Bildirim yalnızca onaylı ve aktif yöneticilere gider.
- Daha önce `hatirlat` olarak kaydedilmiş işler yinelenmez.
- Süresi dolmuş (404/410) push abonelikleri temizlenir.
- Secret değerlerini hiçbir komut çıktısına, dosyaya, sorgu sonucuna veya commit'e eklemeyin.
