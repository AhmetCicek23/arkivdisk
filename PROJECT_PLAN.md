# Disk Yönetimi ve Akıllı Arşivleme — Proje Planı

**Tarih:** 4 Aralık 2026 (Europe/Istanbul)  
**Çalışma kökü:** `C:\dosyaduzenleme`  
**Kaynak prompt:** `C:\dosyaduzenleme\Disk_Yonetimi_Cursor_Ana_Prompt.md`

## 1. Durum özeti

Proje klasörü başlangıçta boştu (yalnızca ana prompt). Aşama 1 ile mimari, şema, güvenlik kuralları ve uygulama iskeleti oluşturuluyor. Gerçek kullanıcı diskinde silme/format/taşıma **otomatik çalıştırılmaz**.

## 2. Ürün özeti

Çoklu taşınabilir disk → indeks + analiz → kullanıcı onaylı işlem planı → tek hedef diskte düzenli arşiv. Sanal birleşik kütüphane görünümü + isteğe bağlı fiziksel birleştirme.

## 3. Teknoloji yığını

| Katman | Seçim | Gerekçe |
|--------|--------|---------|
| Masaüstü kabuğu | **Electron** | Bu ortamda Rust/cargo yok; Windows disk API’leri, uzun yol, paketleme olgun. Tauri alternatif olarak dokümante; ileride değerlendirilir. |
| UI | React + TypeScript + Vite | Bileşen tabanlı, test edilebilir, Türkçe i18n kolay. |
| Dosya motoru | Node utility process / worker_threads | UI donmaz; akışlı okuma; iptal/duraklat. |
| Veritabanı | SQLite (`node:sqlite`) | Yerel, gömülü, native derleme gerektirmez; migration ile sürümlü şema. |
| Hash | SHA-256 (`crypto`) | Prompt gereksinimi; parçalı okuma. |
| Benzer görsel | dHash/pHash (sonraki aşama) | Birebir mükerrerden ayrı kategori. |
| Metadata | exifr / format sniff (sonraki) | Uzantıya güvenmeme. |
| AI | Opsiyonel adaptör (Aşama 7) | Varsayılan kapalı. |

### Electron vs Tauri (kısa)

- **Tauri:** Daha küçük ikili, Rust FS performansı; **Rust toolchain zorunlu** — şu an kurulu değil.
- **Electron:** Hızlı iskelet, Node ekosistemi (sqlite, hash, WMI köprüsü). Güvenlik için `contextIsolation`, dar IPC, utility process ayrımı.

Karar: **Electron ile başla**; çekirdek domain mantığını `packages/core` içinde UI’dan bağımsız tut ki Tauri geçişi mümkün olsun.

## 4. Aşamalar ve durum

| Aşama | İçerik | Durum |
|-------|--------|--------|
| 1 | Analiz, mimari, şema, riskler, iskelet | Devam |
| 2 | Kabuk, TR UI, dashboard, disk algılama, ayarlar | Sırada |
| 3 | Tarama, metadata, SQLite, pause/cancel/resume | Bekliyor |
| 4 | SHA-256 mükerrer, pHash, sürüm, sınıflandırma | Bekliyor |
| 5 | Klasörleme, önizleme, güvenli kopya/taşı | Bekliyor |
| 6 | Geri dönüşüm, geçmiş, kesintiden devam | Bekliyor |
| 7 | Opsiyonel AI | Bekliyor |
| 8 | Test, paket, dokümantasyon | Bekliyor |

## 5. Güvenli varsayılanlar

- `safeMode: true`, `dryRun: true` (ayarlarda açıkça kapatılana kadar)
- `autoDeleteDuplicates: false`
- `protectSystemFolders: true`
- Taşıma = kopyala → doğrula → (ayrı onay) kaynak sil
- Testler yalnızca `testdata/` veya geçici klasör

## 6. Belirsizlikler / riskler

1. Taşınabilir disk **kalıcı kimliği** (harf değişir) — Volume Serial + etiket + boyut ile fuzzy match.
2. FAT32’de izin/sahiplik sınırlı — kullanıcıya uyarı.
3. Kilitli dosyalar — atla + rapor; izin yükseltme yok.
4. Çok büyük disklerde indeks boyutu — sayfalı UI, batch insert.
5. Electron güncelleme kanalı — kişisel kullanımda manuel MSI yeterli (Aşama 8).

## 7. İlk teslimat (bu oturum)

- `ARCHITECTURE.md`, `PROJECT_PLAN.md`
- Monorepo iskeleti (`apps/desktop`, `packages/core`)
- SQLite şema + migration
- Disk listeleme (salt okunur)
- Dashboard iskeleti (TR)
- Fixture tabanlı SHA-256 / mükerrer birim testleri
- Dry-run varsayılanları
