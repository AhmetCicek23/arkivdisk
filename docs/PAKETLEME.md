# Windows paketleme

## Araç

`electron-builder` — `apps/desktop/electron-builder.yml`

## Komutlar

```powershell
cd C:\dosyaduzenleme
npm run build
npm run pack:dir -w @disk-yonetimi/desktop
npm run dist -w @disk-yonetimi/desktop
```

Çıktı: `apps/desktop/release/`

## Durum (4 Ara 2026 ~01:00 Europe/Istanbul)

| Hedef | Sonuç |
|-------|--------|
| `win-unpacked` | OK — `DiskYonetimi.exe` |
| `zip` | OK — `DiskYonetimi-0.1.0-x64.zip` |
| `portable` | OK — `DiskYonetimi-Portable-0.1.0.exe` |
| `nsis` | OK (ASCII ürün adı ile) — `DiskYonetimi-0.1.0-x64.exe` |

### NSIS `spawn UNKNOWN` teşhisi

**Kök neden:** electron-builder NSIS akışında ara kurucuyu çalıştırıp uninstaller üretir (`WineVmManager.exec` → aslında Windows’ta doğrudan `exec(installerPath)`). Ürün adı `Disk Yönetimi` (unicode/boşluk) iken ara `.exe` spawn’ı `UNKNOWN` ile düşüyordu.

**Onarım:** `productName` / `shortcutName` ASCII: `DiskYonetimi`. UI başlığı uygulamada Türkçe kalabilir. Ayrıca `signAndEditExecutable: false`, `packElevateHelper: false`.

**Workaround (NSIS gerekmezse):** `zip` veya `portable` hedefleri yeterli dağıtım sağlar.

## Gömülü runtime (sistem Node yok)

Tarama servisi `ELECTRON_RUN_AS_NODE=1` ile Electron ikilisini kullanır (`electron/runtime-paths.cjs`). `node:sqlite` Electron 35’te doğrulandı. Yedek sıra: env `DISK_YONETIMI_NODE` → `resources/runtime/node/node.exe` → sistem Node.

Pakette `extraResources`: `core-dist`, `scripts/scan-service.mjs`, `scan-service-entry.cjs`.

## Güvenlik

Installer üretimi silmez/formatlamaz. Gerçek kopya/taşıma yalnız sandbox + onay; kaynak kalıcı silme yok.
