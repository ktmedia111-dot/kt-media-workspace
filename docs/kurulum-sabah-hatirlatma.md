# Sabah hatırlatma bildirimi — kurulum

Her sabah 10:00'da yöneticilerin telefonuna şu bildirim gelir:
"Bugün 3 çekim hatırlatması gönderilecek". Bildirime dokununca Genel Bakış açılır. Oradaki "WhatsApp — gönderilecekler" kartında her müşteri için **Hatırlat** → **WhatsApp'ta aç** → **Gönder**. Ücretsiz; mesaj senin WhatsApp Business numarandan gider.

Uygulama tarafı yayında. Aşağıdaki adımlar Supabase panelinde **bir kez** yapılır (supabase.com → KT Media projesi).

## 1. Veritabanı tabloları
**SQL Editor → New query**, `supabase/migrations/20261130090000_job_messages_and_reminder_settings.sql` dosyasının tamamını yapıştır → **Run**.
Bundan sonra "gönderildi" işaretleri tüm cihazlarda ortak olur ve "kaç gün önce" ayarı tüm ekip için tek olur (varsayılan 2 gün).

## 2. Bildirim fonksiyonu
1. **Edge Functions → Deploy a new function → Via Editor**.
2. Ad: `daily-reminder-push`.
3. `supabase/functions/daily-reminder-push/index.ts` içeriğini yapıştır → **Deploy**.
4. Fonksiyonun **Details / Settings** ekranında **Enforce JWT verification** (Verify JWT) seçeneğini **kapat** → kaydet. (Fonksiyonu kendi gizli anahtarı korur.)

## 3. Gizli bilgiler
**Edge Functions → Secrets** ekranında şu adların olup olmadığına bak:

| Ad | Değer |
|---|---|
| `VAPID_PUBLIC_KEY` | `BNIDnBKxPqkTTmVODBfKUWS5Nr4sMM4uCCFz_Xd4kAHh2v-2vwTE9XJ-RXnLH8-9fKPvIsqjAfIsKcNpmBxWDQ8` (app.js'teki genel anahtar) |
| `VAPID_PRIVATE_KEY` | Bu genel anahtarın özel çifti. "Yeni iş atandı" bildirimleri çalıştığına göre `send-job-push` için bir kez girilmiş olmalı; listede farklı bir adla duruyorsa aynı değeri bu adla da ekle. |
| `CRON_SECRET` | 4. adımda üretilecek |

Özel anahtar hiçbir yerde bulunamazsa haber ver: yeni bir anahtar çifti üretip uygulamayı güncelleriz (o durumda herkes "Bu cihazda bildirimleri aç"a bir kez daha basar).

## 4. Zamanlayıcı
**SQL Editor**'de `supabase/cron/daily-reminder-push.sql` dosyasını adım adım çalıştır:
- **A** eklentileri açar.
- **B** zamanlayıcı anahtarını üretir (yalnızca bir kez).
- **C** anahtarı gösterir → bu değeri 3. adımda `CRON_SECRET` olarak gir.
- **D** her gün 10:00 için zamanlar.

Hemen denemek için dosyanın sonundaki **TEST** satırlarını çalıştır. Cevapta `"due": ...` görürsün; çekimine 2 gün kalan iş varsa telefona bildirim gelir.

## 5. Telefonda bildirimi aç
Uygulamayı aç → sağ üstteki zil → **Bu cihazda bildirimleri aç**.
iPhone'da önce Safari'de **Paylaş → Ana Ekrana Ekle** ile uygulamayı ana ekrana ekle ve oradan aç (iOS 16.4 ve üstü).

## Notlar
- Bildirim yalnızca **yöneticilere** gider. Gönderilecek hatırlatma yoksa bildirim gelmez.
- Elle gönderdiğin ya da "Gönderildi say" dediğin hatırlatmalar ertesi sabahki listeye girmez.
- Saati değiştirmek veya kapatmak için `daily-reminder-push.sql` dosyasının sonundaki satırlar kullanılır.
