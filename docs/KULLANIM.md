# ArkivDisk — kullanım

Kök: `C:\dosyaduzenleme` · Sürüm: **0.2.0**

## Güvenli sınırlar

- **Dry-run varsayılan** — onay olmadan gerçek yazma yok
- **Kullanıcı diskine yazma yok** — yalnız `testdata`, `.data`, `%TEMP%\disk-yonetimi-sandbox*`
- **Format yok** · **kalıcı silme yok**
- Gerçek sandbox işlemleri için onay: `GERCEK_KOPYA_ONAY`
- Kod imzası yok — SmartScreen uyarısı normal olabilir

## İlk açılış

Uygulama ilk açılışta kısa yardım sihirbazı gösterir (güvenli akış + dry-run uyarısı).  
«Bir daha gösterme» işaretlenebilir; **Yardım** düğmesi ile tekrar açılır.

## Nasıl açılır

### A) Masaüstü kurulum klasörü

```
%USERPROFILE%\Desktop\ArkivDisk\
```

- `ArkivDisk-*-x64.exe` — NSIS kurulum
- `ArkivDisk-Portable-*.exe` — taşınabilir
- `KURULUM.txt` — kısa kurulum notu

### B) Unpacked exe

```
C:\dosyaduzenleme\apps\desktop\release\win-unpacked\ArkivDisk.exe
```

### C) Geliştirme

```powershell
cd C:\dosyaduzenleme
npm run build:core
npm run dev:app
```

## Hızlı deneme

1. **Genel bakış** — disk listesi (salt okunur)
2. **Fixture tara** — `testdata`
3. **Mükerrerler / Benzer / Sürümler** — inceleme; silme yok
4. **İşlem planı** — dry-run önizleme
5. **Geri dönüşüm** — sandbox dry-run / onaylı taşıma
