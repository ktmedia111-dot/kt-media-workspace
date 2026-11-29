# Bordo/krem yeniden tasarım — uygulama planı

> Native yürütme (kullanıcı "Approved, start" dedi). Spec: `docs/superpowers/specs/2026-11-29-bordo-krem-redesign-design.md`

**Goal:** Davetkar'ın tasarım mantığı + 4 WhatsApp mesajı, bordo/krem renklerle; veri katmanı aynen kalır.
**Architecture:** `index.html` iskeleti ve `styles.css` baştan; `app.js` içinde görünüm fonksiyonları, yönlendirme ve yeni WhatsApp bölümü değişir, Supabase çağrıları değişmez.
**Tech Stack:** Düz HTML/CSS/JS, supabase-js (CDN).

## Global Constraints
- Supabase sorguları, tablo/sütun adları, RLS ve iş kuralları değişmez; migration yok.
- Kalan ödeme mesajı ve tüm finans görünümü yalnızca `isAdmin()`.
- Metinler Türkçe.

## Review Focus
1. Telefon numarası `0532 123 45 67`, `+90 532…`, `532…` biçimlerinde → hepsi `90532…`; boş numara → numarasız wa.me, uyarıyla.
2. Ekip üyesi (yönetici değil) → Yeni İş, durum/teslim/arşiv/sil butonları ve ödeme mesajı görünmez.
3. Telefonda (375px) yatay taşma yok; alt çubuk + "Daha" menüsü tüm sayfalara ulaşır.
4. Bildirimden gelen `?job_id=` → iş detayı açılır.
5. Excel aktarma: her iş ayrı satır, başta BOM görünmez.

## Tasks
1. **İskelet + stil:** `index.html` (SVG menü, `#/sayfa` linkleri, alt çubuk, Daha menüsü, +), `styles.css` (tokenlar, gece modu, tüm mevcut sınıflar). Doğrulama: sahte istemcili önizlemede her sayfa açılır, konsol temiz.
2. **Yönlendirme:** `hashchange` → `page`; `go(page)`; finans yönetici koruması. Doğrulama: geri tuşu, menü aktif durumu.
3. **Listeler ve detay:** `jobRows` satır listesi; `openJobDetails` tüm işlem butonlarını taşır; `focusJob` → `openJobDetails`; bildirim paneli sınıflara taşınır; takvim Davetkar düzeni.
4. **WhatsApp:** `waPhone(raw)`, `waText(kind, job, extra)`, `openWa(jobId, kind, extra)`, `waSent(kind,id)`, panodaki "gönderilecekler" kartı, finans alacak satırlarında ödeme butonu. Doğrulama: Review Focus 1–2.
5. **CSV düzeltmesi + sürüm parametresi** (`?v=2.0.0`). Doğrulama: Review Focus 5.
