# Windows paketleme

## Araç

`electron-builder` — yapılandırma: `apps/desktop/electron-builder.yml`

## Komutlar

```powershell
cd C:\dosyaduzenleme
npm run build
npm run pack:dir -w @disk-yonetimi/desktop   # unpacked klasör
npm run dist -w @disk-yonetimi/desktop       # NSIS kurulum (mümkünse)
```

Çıktı: `apps/desktop/release/`

## Durum (4 Ara 2026)

- `pack:dir` / `electron-builder --win dir` **başarılı**: `apps/desktop/release/win-unpacked/Disk Yönetimi.exe`
- `dist` / NSIS bu ortamda `spawn UNKNOWN` ile düştü (WineVm/makensis yolu). Yapılandırma hazır; NSIS başka Windows kurulumunda veya güncel builder ile yeniden denenebilir.
- Kod imzalama yok.
- Paket şu an tarama için sistem Node + `scan-service.mjs` köprüsüne dayanır; Node gömme sonraki iş.

## Güvenlik

Installer üretimi dosya silmez/formatlamaz. Gerçek kopya yalnız sandbox onayıyla.
