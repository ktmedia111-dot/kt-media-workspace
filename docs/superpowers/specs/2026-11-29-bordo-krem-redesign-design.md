# KT Media Workspace — bordo/krem yeniden tasarım ve WhatsApp akışı

Tarih: 2026-11-29 · Durum: onay bekliyor

## Amaç
KT Media Workspace, Davetkar uygulamasındaki tasarım mantığını ve iş akışını birebir alacak; renkler bordo ve krem olacak. Kullanıcı Davetkar'daki akışı daha iyi buluyor. Hedef, aynı rahatlığın ekip/prodüksiyon uygulamasına gelmesi.

## Hedefler
- Davetkar'ın görsel dili: koyu yan menü (bordo), çizgi SVG ikonlar, kart + tarih rozetli satır listeleri, rozet renkleri, alttan açılan pencere (telefonda), ortada beliren bildirim, gece modu.
- Telefonda alt sekme çubuğu + sağ altta "+" (yalnızca yönetici, Yeni İş).
- Adres çubuğuyla gezinme (`#/finans` gibi); geri tuşu çalışır.
- WhatsApp (wa.me hazır mesaj, tek dokunuş, önizlemeli):
  1. Çekim hatırlatması (müşteriye, çekimden N gün önce; N varsayılan 3)
  2. Teslim bildirimi (müşteriye, aşama "Teslime Hazır" olunca)
  3. Kalan ödeme hatırlatması (müşteriye; yalnızca yönetici, finans verisiyle)
  4. Ekibe iş bilgisi (tarih, lokasyon, notlar; numarasız açılır, kişi/grup WhatsApp'ta seçilir)
- Ana sayfada "WhatsApp — gönderilecekler" kartı (Davetkar'daki gibi).
- "Tüm Kayıtları Excel'e Aktar" hatasının düzeltilmesi (tek satır + başta görünen `﻿`).

## Hedef dışı
- Veritabanı şeması, RLS kuralları, giriş/yetki mantığı değişmez. Yeni migration yok.
- Otomatik (kendiliğinden giden) WhatsApp yok.

## Kaçınılacaklar
- Herhangi bir verinin silinmesi/değişmesi; mevcut iş kuralları (teslim → arşiv, finanslı iş silinemez) bozulmamalı.
- Ekip üyesine finans bilgisi sızması (kalan ödeme butonu yalnızca yöneticide).

## Kısıtlar
- Düz HTML/CSS/JS, Supabase JS (CDN). GitHub Pages'e `main` push'u canlıya çıkar → push öncesi kullanıcıya sorulur.
- Gerçek hesapla giriş yapılamaz; doğrulama, sahte Supabase istemcisiyle yerel önizlemede yapılır (repoya girmez).

## Yaklaşımlar
1. **Mevcut kod üzerinde yeniden giydirme + liste/menü yapısını Davetkar'a çevirme** (seçilen). Veri ve iş kuralları kodu korunur; görünüm katmanı değişir. En az risk.
2. Davetkar kodunu temel alıp KT Media'yı sıfırdan yazmak. Davetkar yerel veri + GitHub eşitleme kullanıyor, KT Media Supabase + ekip yetkileri; tüm veri katmanı yeniden yazılır → gereksiz risk.
3. Yalnızca CSS'te renk/şekil değişikliği. Menü, telefon alt çubuğu, satır listeleri ve WhatsApp gelmez → isteği karşılamaz.

## Tasarım kararları (Claude'un önerisi)
- Renk: yan menü koyu bordo (~#4a1621), vurgu bordo (~#7a2232), zemin krem (~#f6efe4), kart açık krem (~#fffaf3); gece modunda koyu kahve-bordo zemin.
- Telefon alt çubuğu: Pano, Takvim, İşler, Prodüksiyon, Daha. "Daha" alttan açılan menü: Harddisk, Arşiv, Ekip, Finans (yönetici), Stüdyo Paneli.
- İş listeleri tablo yerine satır listesi (tarih rozeti, başlık, tür·lokasyon·ekip, aşama + teslim rozeti, işlem butonları). Finans geçmişi ve arşiv kayıtları tablo olarak kalır, telefonda yatay kayar.
- "Gönderildi" işaretleri bu cihazda tutulur (localStorage); hatırlatma gün sayısı da cihaz ayarı.
- Bildirim paneli ve iş detayı pencerelerindeki kod içi renkler sınıflara taşınır.
- CSS/JS dosyalarına sürüm parametresi eklenir (`?v=2.0.0`) ki telefonlar eski dosyayı göstermesin.

## Uygulayana kalan
- İkon çizimleri, aralıklar, rozet renk tonları; tüm metinler Türkçe kalır.
