# Disk Yönetimi — sabah demosu (kısa)

Kök: `C:\dosyaduzenleme` · Dal: `cursor/disk-yonetimi-iskelet-b547`

## Güvenli varsayılanlar

- **Dry-run açık** — gerçek yazma yok
- Kullanıcı diskine yazma / format / kalıcı silme **yok**
- Gerçek kopya veya recycle taşıma: yalnız sandbox (`testdata`, `.data`, `%TEMP%\disk-yonetimi-sandbox*`) + onay cümlesi `GERCEK_KOPYA_ONAY`

## Uygulamayı açma

### Geliştirme (`dev:app`)

```powershell
cd C:\dosyaduzenleme
npm run build:core
npm run dev:app -w @disk-yonetimi/desktop
```

Vite `127.0.0.1:5173` + Electron penceresi açılır.

### Unpacked exe (paket demosu)

```powershell
C:\dosyaduzenleme\apps\desktop\release\win-unpacked\DiskYonetimi.exe
```

Installer / portable / zip: `apps\desktop\release\` (`DiskYonetimi-0.1.0-x64.exe`, `…-Portable-…`, `…-x64.zip`).

## Demo akışı (2–3 dk)

1. **Diskler** — salt okunur liste; isteğe bağlı **Kaynak / Hedef** işaretle (yalnız seçim; diske yazılmaz)
2. **Tarama** — kaynak olarak `testdata`; pause/cancel; bağlantı kesilirse güvenli durdurma banner’ı (iskelet)
3. **Mükerrer / benzer** — SHA-256 + JPEG/PNG dHash
4. **Plan / sınıflandır** — dry-run; PDF/Word hafif ipuçları (OCR yok); video ftyp/mvhd
5. **Geri dönüşüm** — taşıma + **geri al** (dry-run veya onaylı sandbox); kalıcı silme yok


## İkon / imza

- İkon: `apps/desktop/build/icon.ico` (`node scripts/generate-icon.mjs`)
- Kod imzası **yok** — sertifika yok; `signAndEditExecutable: false` (SmartScreen uyarısı normal)

Ayrıntılı paket notları: [PAKETLEME.md](./PAKETLEME.md) · güvenlik: [GUVENLIK.md](./GUVENLIK.md)
