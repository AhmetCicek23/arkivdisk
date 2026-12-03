# Güvenlik varsayılanları

- `dryRun: true` — yazma/silme motoru gerçek I/O yapmaz
- `safeMode: true` — yıkıcı işlemler için ek engel
- `autoDeleteDuplicates: false`
- `protectSystemFolders: true` — System Volume Information, $Recycle.Bin vb.
- Taşıma: önce kopyala + doğrula; kaynak silme ayrı onay (MVP’de otomatik değil)
- Testler yalnızca `testdata/` ve geçici klasörlerde

Gerçek kullanıcı verisinde format, kalıcı silme veya onaylı olmayan taşıma çalıştırılmaz.
