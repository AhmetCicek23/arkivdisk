# ArkivDisk

**TR:** Windows masaüstü uygulaması — bağlı diskleri tarar, mükerrer/benzer dosyaları bulur, güvenli arşiv planı üretir.  
**EN:** Windows desktop app for multi-disk scanning, duplicate/similar detection, and safe archive planning.

## Güvenlik / Safety

| TR | EN |
|----|----|
| Varsayılan **dry-run** ve güvenli mod | Default **dry-run** + safe mode |
| Otomatik silme / format **kapalı** | No auto-delete / format |
| Kullanıcı diskine izinsiz yazma yok | No unauthorized writes to user disks |
| Kalıcı silme yok | No permanent deletion |

Gerçek sandbox yazma için onay cümlesi: `GERCEK_KOPYA_ONAY`.

## Geliştirme / Development

```powershell
cd C:\dosyaduzenleme
npm install
npm run build:core
npm test
npm run dev:app
```

Paketleme:

```powershell
npm run dist          # NSIS + portable + zip
npm run copy:desktop  # Masaüstü\ArkivDisk klasörüne kopyala
```

## Yapı / Layout

- `packages/core` — tarama, hash, plan, recycle, geçmiş
- `apps/desktop` — Electron + React (Türkçe UI)
- `docs/` — kullanım, güvenlik, paketleme
- `testdata/` — güvenli fixture’lar (kişisel veri yok)

## Sürüm

**v0.3.0** — main-process tarama (ScanBridge spawn yok), örnek klasör UI, progress, drives IPC.

## Lisans

MIT — [LICENSE](LICENSE)
