KT MEDIA WORKSPACE

Bu depo, KT Media ekibinin çekim işlerini, prodüksiyon aşamalarını, teslim
durumunu, arşiv görünürlüğünü, harddisk kayıtlarını ve finans bilgilerini
yöneten web uygulamasını içerir.

DEPLOY
- Uygulama GitHub Pages üzerinden yayınlanır.
- Tarayıcı tarafındaki Supabase ayarları supabase-config.js dosyasındadır.
- Yalnızca Supabase publishable/anon anahtarı tarayıcıda kullanılmalıdır.
  service_role veya başka bir secret anahtarı depoya eklemeyin.

VERİTABANI GÜNCELLEMELERİ
- Supabase değişiklikleri supabase/migrations/ içindeki SQL migration
  dosyalarında tutulur ve dosya adındaki sıra ile uygulanır.
- Mevcut veritabanına güncelleme yaparken henüz uygulanmamış migration'ları
  Supabase SQL Editor'de çalıştırın; tabloları silmeyin veya sıfırlamayın.
- Uygulama erişim denetimi Supabase RLS politikaları ile korunur. Arayüzde bir
  düğmeyi gizlemek tek başına erişim kontrolü sayılmaz.

UYGULAMA AKIŞI
- İş listeleri çekim tarihine göre sıralanır.
- Teslim durumu iş aşamasından ayrı tutulur. Bir işi teslim edildi olarak
  işaretlemek için önce aşamasını "Teslime Hazır" yapın.
- Arşivleme işi ana listelerden çıkarır; iş ve finans kayıtları silinmez.
- Finans ve harddisk bağlantısı olan işler kalıcı olarak silinemez; arşivleyin.
- Prodüksiyon Merkezi iş aşaması ve teslim tarihi takibini sağlar.
