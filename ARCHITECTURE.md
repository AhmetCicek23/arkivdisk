# Mimari

## Katmanlar

```
┌─────────────────────────────────────────────┐
│  apps/desktop (Electron + React UI)         │
│  Türkçe ekranlar, IPC istemcisi              │
└──────────────────┬──────────────────────────┘
                   │ contextBridge / IPC
┌──────────────────▼──────────────────────────┐
│  Electron main + preload                    │
│  Güvenli API yüzeyi, ayarlar, yaşam döngüsü │
└──────────────────┬──────────────────────────┘
                   │
┌──────────────────▼──────────────────────────┐
│  packages/core                              │
│  drives · scan · hash · duplicates ·        │
│  classify · plan · transfer · recycle · db  │
└─────────────────────────────────────────────┘
                   │
         SQLite  +  Windows FS / WMI
```

## Klasör yapısı

```
C:\dosyaduzenleme\
  apps/desktop/          # Electron + Vite React
  packages/core/         # Domain mantığı (UI bağımsız; node:sqlite)
  testdata/              # Kontrollü fixture’lar
  docs/                  # Kullanıcı / geliştirici notları
  PROJECT_PLAN.md
  ARCHITECTURE.md
  package.json           # npm workspaces
```

## Veri modeli (SQLite)

Şema sürümü migration ile yönetilir. Tablolar (prompt §9):

- `schema_migrations`
- `drives` — kalıcı kimlik, etiket, harf/yol, FS, kapasite, son görülme
- `scan_sessions` — durum, ilerleme, hata özeti
- `files` — yol, boyut, tarihler, tür, bayraklar, disk_id
- `file_hashes` — algoritma + değer
- `duplicate_groups` / `duplicate_members`
- `similarity_groups` / `similarity_members`
- `file_versions`
- `categories`
- `operation_plans` / `operation_items`
- `operation_history`
- `recycle_items`
- `app_settings` / `ai_settings`

## İş durumları

`pending | running | paused | completed | error | cancelled`

## Güvenlik sınırları

1. Core transfer API’si `dryRun` olmadan yazmaz (varsayılan).
2. Silme yalnızca `recycle` veya açık `permanentDelete` + çift onay.
3. Sistem yolları (`System Volume Information`, `$Recycle.Bin`, …) korumalı.
4. Hash doğrulanmadan “aynı dosya” kararı yok.
5. IPC’de yalnızca allowlist metotlar.

## Disk algılama (Windows)

PowerShell/`Get-CimInstance Win32_LogicalDisk` + volume bilgisi. Kalıcı kimlik: serial + label + size + fs. Harf değişiminde yeniden eşleştirme.

## Performans

- Dizin gezintisi: async iterator / batch
- Hash: 1–4 MiB chunk, stream
- DB: prepared statements, transaction batch
- UI: sanal liste / sayfalama; tüm indeksi RAM’e alma

## Test stratejisi

`testdata/` altında aynı/farklı içerik, TR karakter, uzun yol simülasyonu. Gerçek kullanıcı verisi üzerinde yıkıcı test yok.
