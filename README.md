# Disk Yönetimi ve Akıllı Arşivleme

Windows masaüstü uygulaması: çoklu taşınabilir disk tarama, SHA-256 mükerrer tespiti, sınıflandırma ve **kullanıcı onaylı** arşivleme.

Kaynak gereksinimler: `Disk_Yonetimi_Cursor_Ana_Prompt.md`

## Güvenlik

- Varsayılan **dry-run** ve **güvenli mod** açık
- Otomatik silme / format **kapalı**
- Gerçek kullanıcı verisinde yıkıcı işlem çalıştırılmaz

## Geliştirme

```powershell
cd C:\dosyaduzenleme
npm install
npm run build:core
npm test
npm run dev:app -w @disk-yonetimi/desktop
```

Sabah demosu / unpacked exe: [docs/KULLANIM.md](docs/KULLANIM.md) · paket: [docs/PAKETLEME.md](docs/PAKETLEME.md)

Disk listesi (CLI, salt okunur):

```powershell
node scripts/list-drives.mjs
```

## Yapı

- `packages/core` — tarama, hash, DB, disk algılama
- `apps/desktop` — Electron + React (TR)
- `PROJECT_PLAN.md` / `ARCHITECTURE.md` — Aşama 1 dokümanları
