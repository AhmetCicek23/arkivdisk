# Disk Yönetimi — sabah demosu

Kök: `C:\dosyaduzenleme` · Dal: `cursor/disk-yonetimi-iskelet-b547` · Sürüm: 0.1.0

Bu not Ahmet’in sabah hızlı denemesi içindir. Uygulama **kararlı MVP**; yeni büyük özellik beklenmez.

## Güvenli sınırlar (değişmez)

- **Dry-run varsayılan** — onay olmadan gerçek yazma yok
- **Kullanıcı diskine yazma yok** — yalnız `testdata`, `.data`, `%TEMP%\disk-yonetimi-sandbox*`
- **Format yok** · **kalıcı silme yok**
- Gerçek sandbox işlemleri için onay cümlesi: `GERCEK_KOPYA_ONAY`
- Kod imzası yok (sertifika yok) — SmartScreen uyarısı normal

## Nasıl açılır

### A) Unpacked exe (en hızlı)

```
C:\dosyaduzenleme\apps\desktop\release\win-unpacked\DiskYonetimi.exe
```

Pencere başlığı: **Disk Yönetimi**.

### B) Geliştirme

```powershell
cd C:\dosyaduzenleme
npm run build:core
npm run dev:app
```

### C) Installer / portable (isteğe bağlı)

`apps\desktop\release\`

- `DiskYonetimi-0.1.0-x64.exe` (NSIS)
- `DiskYonetimi-Portable-0.1.0.exe`
- `DiskYonetimi-0.1.0-x64.zip`

> Not: Phase7 sonrası yalnız `win-unpacked` yeniden paketlendi olabilir. Installer eski kalırsa `npm run dist` ile yenilenir; demo için unpacked yeterli.

## Nasıl dene (≈5 dk)

1. **Dashboard** — disk listesi (salt okunur). İstersen Kaynak / Hedef işaretle (yalnız seçim; diske yazılmaz).
2. **Fixture tara** — `testdata` taranır; pause/cancel dene.
3. **Mükerrerler / Benzer** — SHA-256 ve dHash grupları; silme yok.
4. **Sürümler** — aynı isim ailesi + boyut/hash yakınlığı adayları; silme yok.
5. **Plan** — dry-run önizleme; isteğe bağlı onaylı sandbox kopya.
6. **Sınıflandır** — foto EXIF, video ftyp/mvhd, PDF/Word hafif ipuçları (OCR yok).
7. **Geri dönüşüm** — dry-run veya onaylı sandbox taşıma + **geri al**; kalıcı silme yok.
8. **Geçmiş** — tarama/plan/kopya/recycle olayları (SQLite).

Bağlantı kesilme: seçili kaynak/hedef kaybolursa üstte güvenli durdurma banner’ı (iskelet).

## Test durumu

`npm test` → core **32/32** yeşil (son commit).

## Sabah sonrası backlog

Bkz. plan: sertifika imza, gerçek çoklu-disk tarama, OCR, richer video, restore cilası — **şimdi başlatılmadı**.
