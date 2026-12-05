# ArkivDisk — paketleme

```powershell
cd C:\dosyaduzenleme
npm run dist
npm run copy:desktop
```

| Hedef | Çıktı |
|-------|--------|
| `win-unpacked` | `ArkivDisk.exe` |
| `zip` | `ArkivDisk-0.2.0-x64.zip` |
| `portable` | `ArkivDisk-Portable-0.2.0.exe` |
| `nsis` | `ArkivDisk-0.2.0-x64.exe` |

`productName` / kısayol: **ArkivDisk** (ASCII).  
`signExecutable: false` — Authenticode yok.

Masaüstü kopya: `%USERPROFILE%\Desktop\ArkivDisk\`
