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

1. **Diskler** — salt okunur liste
2. **Tarama** — kaynak olarak `testdata` (veya boş fixture); pause/cancel dene
3. **Mükerrer / benzer** — SHA-256 + JPEG/PNG dHash sonuçları
4. **Plan** — dry-run kopya/taşıma önizleme; onaylı gerçek kopya yalnız sandbox
5. **Geri dönüşüm** — dry-run varsayılan; onaylı gerçek taşıma → uygulama `.data/recycle` (kalıcı silme yok)
6. Video dosyalarında sınıflandırma hafif **ftyp/mvhd** metadata kullanır (ffmpeg yok)

## İkon / imza

- İkon: `apps/desktop/build/icon.ico` (`node scripts/generate-icon.mjs`)
- Kod imzası **yok** — sertifika yok; `signAndEditExecutable: false` (SmartScreen uyarısı normal)

Ayrıntılı paket notları: [PAKETLEME.md](./PAKETLEME.md) · güvenlik: [GUVENLIK.md](./GUVENLIK.md)
