# Disk Yönetimi ve Akıllı Arşivleme Uygulaması

## Cursor için proje tanımı ve ana geliştirme promptu

> **Proje amacı:** Birden fazla taşınabilir diskte bulunan dosyaları
> güvenli biçimde analiz etmek, mükerrerleri tespit etmek, dosyaları
> içeriklerine göre sınıflandırmak ve kullanıcının seçtiği tek bir hedef
> diskte düzenli bir arşiv hâline getirmek.

Bu belge, proje kararlarını ve Cursor'ın uygulaması gereken teknik/ürün
gereksinimlerini içerir. Proje ilk etapta kişisel kullanım için
geliştirilecek; ancak başlangıçtan itibaren tam özellikli, güvenilir,
sürdürülebilir ve ileride dağıtılabilecek kalitede tasarlanacaktır.

------------------------------------------------------------------------

# 1. Ürün vizyonu

Uygulama, kullanıcının birden fazla taşınabilir diskini tarayıp bunları
tek bir hedef disk üzerinde düzenli bir dosya arşivine dönüştürmesine
yardımcı olan modern bir Windows masaüstü uygulamasıdır.

Uygulama yalnızca dosya kopyalayan bir araç olmamalıdır. Şunları tek bir
deneyimde sunmalıdır:

-   Birden fazla kaynak diski ve bir hedef diski yönetme.
-   Kaynak disklerdeki dosyaları indeksleme ve analiz etme.
-   Aynı dosyaları yalnızca isimlerine göre değil, içeriklerine göre de
    bulma.
-   Farklı isimlerle bulunan birebir aynı dosyaları tespit etme.
-   Benzer fotoğrafları ve farklı sürüm olabilecek belgeleri belirleme.
-   Fotoğraf, video, ses ve belge dosyalarını içerik ve metadata
    bilgilerine göre sınıflandırma.
-   Kullanıcının tercihleriyle otomatik klasör yapısı oluşturma.
-   İşlem öncesinde ayrıntılı bir ön izleme ve onay sunma.
-   Dosyaları güvenli biçimde kopyalama veya taşıma.
-   İşlem kesilirse kaldığı yerden devam edebilme.
-   Mükerrer, bozuk, okunamayan ve şüpheli dosyaları ayrı yönetme.
-   İşlem geçmişi, geri alma ve geri dönüşüm kutusu sağlama.

**Temel ilke:** Kullanıcı onayı olmadan hiçbir dosya silinmemeli,
üzerine yazılmamalı veya geri döndürülemez biçimde değiştirilmemelidir.

------------------------------------------------------------------------

# 2. Kullanıcının verdiği 30 karar

Aşağıdaki kararlar proje gereksinimidir. Geliştirme sırasında bunları
göz ardı etme veya sessizce değiştirme.

  ------------------------------------------------------------------------------
                            No Konu                  Karar
  ---------------------------- --------------------- ---------------------------
                             1 Temel amaç            Hem diskleri
                                                     birleştirme/sanal tek alan
                                                     deneyimi hem de dosyaları
                                                     fiziksel olarak tek hedef
                                                     diskte düzenleme

                             2 Disk sayısı           Birden fazla disk; mimari
                                                     sınırsız sayıda diske
                                                     genişleyebilir olmalı

                             3 Kaynak/hedef          Kullanıcı diskleri kendisi
                                                     kaynak veya hedef olarak
                                                     seçebilmeli

                             4 Kaynak dosyalar       Kullanıcı kopyalama veya
                                                     taşıma davranışını
                                                     seçebilmeli

                             5 Bağlantı kesilmesi    Disk bağlantısı kesilirse
                                                     güvenli durdurma ve yeniden
                                                     bağlandığında devam etme

                             6 Mükerrer tespiti      Dosya adı, boyut ve
                                                     SHA-256/içerik
                                                     karşılaştırması birlikte
                                                     kullanılmalı

                             7 Farklı isimli aynı    Evet, tespit edilmeli
                               dosyalar              

                             8 Otomatik klasörleme   Evet

                             9 Gerçek içerik analizi Evet; yalnızca uzantıya
                                                     güvenilmemeli

                            10 Fotoğraf              Tarih, kamera, ekran
                               sınıflandırması       görüntüsü/fotoğraf/grafik
                                                     ve görsel içeriği gibi
                                                     sınıflandırma seçenekleri
                                                     kullanıcıya sorulmalı

                            11 Video düzenleme       Tarih, format ve içerik
                                                     bilgileri dikkate alınmalı

                            12 Belge analizi         PDF ve Word gibi belgelerin
                                                     içerikleri analiz edilerek
                                                     kategorilendirilebilmeli

                            13 Mükerrer işlem        Silmeden önce kullanıcıdan
                                                     onay alınmalı

                            14 Sürüm tespiti         Farklı sürüm olabilecek
                                                     dosyalar tespit edilmeli

                            15 Benzer fotoğraflar    Perceptual Hash benzeri
                                                     yöntemlerle benzer
                                                     görseller bulunmalı

                            16 Geri dönüşüm          Uygulama içinde geri
                                                     dönüşüm kutusu bulunmalı

                            17 Bozuk dosyalar        Ayrı bir klasörde
                                                     tutulmalı; ayrıca
                                                     raporlanmalı

                            18 Tasarım               Apple tarzı minimalist
                                                     arayüz

                            19 Platform              Windows masaüstü

                            20 Dil                   Türkçe

                            21 Ana ekran             Disk kapasitesi, doluluk,
                                                     dosya sayısı, mükerrerler,
                                                     kazanılabilecek alan ve
                                                     tarama durumu dâhil tüm
                                                     önemli özetler

                            22 Etkileşim             Diskleri sürükleyip
                                                     bırakarak eşleştirme ve
                                                     işlem başlatma

                            23 Çevrimdışı çalışma    Kullanıcı çevrimdışı/yerel
                                                     çalışma seçeneğini kendisi
                                                     belirleyebilmeli

                            24 Yapay zekâ            İsteğe bağlı yapay zekâ
                                                     desteği; temel işlevler AI
                                                     olmadan da çalışmalı

                            25 Performans            Hız ve veri güvenliği
                                                     dengelenmeli

                            26 Kesintiden devam      Uygulama kapanırsa,
                                                     bilgisayar kapanırsa veya
                                                     disk çıkarılırsa işlem
                                                     kaldığı yerden devam
                                                     edebilmeli

                            27 Ön izleme             Her dosyanın hedefi ve
                                                     yapılacak işlem önceden
                                                     gösterilmeli

                            28 Otomasyon             Disk bağlandığında tarama
                                                     yapılmalı; düzenleme ancak
                                                     kullanıcı onayıyla
                                                     başlamalı

                            29 Dosya sistemi         NTFS, exFAT, FAT32 vb.
                                                     tanınmalı; sistem/gizli
                                                     dosyalar için kullanıcıya
                                                     ne yapılacağı sorulmalı

                            30 Ürün seviyesi         Şimdilik kişisel kullanım;
                                                     ancak eksik prototip değil,
                                                     tam sürüm kalitesinde bir
                                                     uygulama
  ------------------------------------------------------------------------------

------------------------------------------------------------------------

# 3. Cursor için ana geliştirme talimatı

Aşağıdaki talimatları proje boyunca esas al:

Sen kıdemli bir masaüstü uygulama geliştiricisi, yazılım mimarı, UX/UI
tasarımcısı ve veri güvenliği uzmanı gibi çalışacaksın.

Bu projeyi yalnızca çalışan bir demo olarak değil, gerçek disklerde
güvenle kullanılabilecek, tam özellikli bir Windows masaüstü uygulaması
olarak geliştir.

## Çalışma kuralları

1.  Önce mevcut proje klasörünü incele. Mevcut dosyaları, kullanılan
    teknolojileri ve proje yapısını anlamadan dosya silme veya büyük
    çaplı değişiklik yapma.
2.  Proje boşsa uygun ve sürdürülebilir bir teknoloji mimarisi belirle;
    kararını kısa bir teknik dokümanda açıkla.
3.  Uygulamayı küçük, test edilebilir modüllere ayır.
4.  Sadece arayüz maketi üretme. Tüm temel butonlar ve akışlar gerçek
    işlevlere bağlı olsun.
5.  Önemli işlemler için hata yönetimi, günlükleme ve test yaz.
6.  Büyük disklerde belleği tüketen, bütün dosya listesini RAM'e
    yükleyen yaklaşımlardan kaçın. Akış tabanlı ve sayfalı işlem kullan.
7.  Uzun işlemlerde arayüz donmamalı. Arka plan görevleri, iptal,
    duraklatma ve ilerleme durumu desteklenmeli.
8.  Kullanıcıya Türkçe, anlaşılır ve eyleme dönük hata mesajları göster.
9.  Kritik işlemlerde varsayılan olarak güvenli seçeneği tercih et.
10. Geliştirme sonunda gerçek dosyalar üzerinde kontrollü test
    senaryoları oluştur. Testleri gerçek kullanıcı verisi üzerinde
    izinsiz çalıştırma.

------------------------------------------------------------------------

# 4. Önerilen teknoloji yaklaşımı

Teknoloji seçimini mevcut proje yapısına göre doğrula. Proje henüz
başlamadıysa aşağıdaki yaklaşımı değerlendir:

-   **Masaüstü kabuğu:** Tauri veya Electron. Güvenlik, disk erişimi,
    dosya sistemi entegrasyonu ve paketleme bakımından karşılaştır;
    gerekçesiz şekilde karmaşık teknoloji seçme.
-   **Arayüz:** Modern, bileşen tabanlı bir frontend.
-   **Arka plan/dosya motoru:** Büyük dosyalarda verimli, güvenilir
    dosya sistemi işlemlerine uygun bir katman.
-   **Yerel veri tabanı:** SQLite; diskler, tarama oturumları, dosya
    indeksleri, mükerrer grupları, işlem planları ve geçmiş için.
-   **Hash:** SHA-256 veya eşdeğer güvenilir kriptografik hash.
-   **Benzer görsel analizi:** Perceptual Hash (pHash/dHash) ve eşik
    tabanlı benzerlik.
-   **Metadata:** EXIF, medya metadata'sı ve belge metadata'sı için
    uygun yerel kütüphaneler.
-   **AI:** Opsiyonel sağlayıcı adaptörü. AI kapalıyken de uygulamanın
    temel özellikleri eksiksiz çalışmalı.

Teknoloji kararlarını vermeden önce şu gereksinimleri değerlendir: -
Windows üzerinde taşınabilir diskleri ve sürücü harflerini algılama. -
Dosya izinleri ve kilitli dosyalar. - Uzun yol (long path) desteği. -
Unicode ve Türkçe karakterler. - NTFS, exFAT ve FAT32 davranışları. -
Büyük dosya ve çok sayıda küçük dosya performansı. - Uygulamanın kurulum
ve güncelleme yöntemi.

------------------------------------------------------------------------

# 5. Ana uygulama modülleri

## 5.1. Dashboard

Ana ekranda şunlar yer almalı:

-   Bağlı diskler.
-   Her diskin adı, sürücü harfi/yolu, dosya sistemi ve toplam
    kapasitesi.
-   Kullanılan ve boş alan.
-   Dosya ve klasör sayısı.
-   Son tarama zamanı.
-   Taranmayı bekleyen diskler.
-   Bulunan mükerrer dosya sayısı.
-   Mükerrerlerden kazanılabilecek tahmini alan.
-   Benzer fotoğraf grupları.
-   Bozuk veya okunamayan dosya sayısı.
-   Devam eden, bekleyen veya duraklatılmış işler.
-   Son işlemler ve uyarılar.

Disk dolulukları anlaşılır görselleştirmelerle sunulmalı. Renkler sade
ve erişilebilir olmalı.

## 5.2. Disk yönetimi

-   Bağlı diskleri otomatik algıla.
-   Disk takıldığında kullanıcıya bildirim göster ve ayarına göre tarama
    başlat.
-   Diskin bağlantısı kesildiğinde ilgili işlemleri güvenli biçimde
    durdur.
-   Aynı diskin tekrar bağlanmasını mümkün olduğunca güvenilir biçimde
    tanı.
-   Sadece sürücü harfine güvenme; disk kimliği, birim etiketi ve diğer
    uygun tanımlayıcıları değerlendir.
-   Kullanıcı birden fazla kaynak disk ve bir hedef disk seçebilsin.
-   Kaynak ve hedef diskler sürükle-bırak ile eşleştirilebilsin.
-   Hedef diskte yeterli alan olup olmadığını işlem öncesinde hesapla.
-   Kaynak ve hedef aynı fiziksel diskse kullanıcıyı bilgilendir.
-   Disk dosya sistemi ve yazma izinlerini kontrol et.

## 5.3. Tarama ve indeksleme motoru

Her disk için tarama oturumu oluştur.

Dosya başına mümkün olduğunca şu bilgileri kaydet:

-   Dosya adı ve uzantısı.
-   Tam yol.
-   Boyut.
-   Oluşturulma ve değiştirilme tarihleri.
-   Dosya türü ve tespit edilen gerçek format.
-   SHA-256 hash.
-   Metadata bilgileri.
-   Tarama durumu.
-   Dosyanın bulunduğu disk kimliği.
-   Gizli/sistem/erişim kısıtlı durumu.
-   Analiz ve sınıflandırma sonucu.

Tarama özellikleri: - İlerleme yüzdesi ve tahmini kalan iş. -
Duraklat/devam et/iptal et. - Hata veren dosyaları atlayıp raporlama. -
Bağlantısı kesilen diskte taramayı güvenli durdurma. - Aynı dosyayı
gereksiz yere tekrar analiz etmemek için indeks ve değişiklik
kontrolü. - Büyük dosyaları RAM'e tamamen yüklemeden parçalı okuma. -
Tarama sırasında arayüzün akıcı kalması.

## 5.4. Mükerrer dosya tespiti

Mükerrer bulma işlemini aşamalı yap:

1.  Dosya boyutuna göre aday grupları oluştur.
2.  Aynı boyutlu adayları hash ile doğrula.
3.  Gerekli durumlarda içerik karşılaştırması yap.
4.  Dosya adının farklı olması aynı içerik tespitini engellemesin.

Sonuç ekranında: - Dosya grubu. - Her kopyanın bulunduğu disk ve yolu. -
Boyut. - Hash bilgisi. - Kaç kopya bulunduğu. - Kullanıcı seçimine göre
korunacak kopya. - Silinmesi veya taşınması planlanan kopyalar. -
Tahmini kazanılacak alan.

**Silme politikası:** - Otomatik ve geri döndürülemez silme varsayılan
olarak kapalı olmalı. - Kullanıcı her mükerrer grup için karar
verebilmeli. - Kullanıcı isterse güvenli bir varsayılan tercih
belirleyebilmeli; ancak ilk kullanımda açık onay alınmalı. - Silme
yerine uygulamanın geri dönüşüm alanına taşıma seçeneği sunulmalı. -
Dosya içeriği doğrulanmadan iki dosya aynı kabul edilmemeli.

## 5.5. Benzer fotoğraflar

Birebir aynı fotoğraflar ile benzer fotoğraflar ayrı kategoriler olmalı.

-   pHash/dHash gibi yöntemlerle benzerlik grupları oluştur.
-   Benzerlik eşiğini kullanıcıya ayarlat.
-   Küçük ön izlemeler göster.
-   Görselleri yan yana karşılaştır.
-   Çözünürlük, boyut, tarih ve metadata bilgilerini göster.
-   Hangi fotoğrafın korunacağını kullanıcı seçsin.
-   Benzer fotoğrafı hiçbir zaman otomatik olarak birebir mükerrer kabul
    edip silme.

## 5.6. Akıllı dosya sınıflandırma

Dosyaları yalnızca uzantılarına göre sınıflandırma. Mümkün olduğunda
gerçek dosya türünü, metadata bilgisini ve içeriği analiz et.

Önerilen ana kategoriler: - Fotoğraflar - Videolar - Ses ve müzik - PDF
belgeleri - Word ve metin belgeleri - E-tablolar - Sunumlar - Arşiv
dosyaları - Yazılım ve kurulum dosyaları - Kod ve geliştirme dosyaları -
Tasarım ve proje dosyaları - Diğer dosyalar - Bozuk veya okunamayan
dosyalar

Klasör yapısı kullanıcı tarafından özelleştirilebilmeli. Uygulama önce
öneri sunmalı; kullanıcı önerileri değiştirebilmeli.

### Fotoğraflar

Kullanıcıya hangi sınıflandırma yöntemlerinin kullanılacağını sor: -
Çekim tarihine göre. - Yıla/aya göre. - Kamera veya cihaz modeline
göre. - Ekran görüntüsü, fotoğraf ve grafik ayrımı. - Görsel içeriğine
göre kategorilendirme. - Kullanıcının belirlediği özel kategoriler.

### Videolar

-   Çekim/oluşturulma tarihine göre.
-   Yıl/ay klasörlerine göre.
-   Formatına göre.
-   Çözünürlüğüne göre.
-   İçerik analizine göre.
-   Kullanıcının özel tercihine göre.

### Belgeler

-   PDF, DOCX, TXT, XLSX, PPTX vb. türleri ayırt et.
-   Desteklenen dosyalarda metin içeriğini analiz et.
-   Fatura, sözleşme, ders notu, resmi evrak, rapor, kişisel belge gibi
    kategoriler önerebil.
-   Belge içeriğini kullanıcı onayı olmadan internete veya harici AI
    servisine gönderme.
-   Şifreli, bozuk veya okunamayan belgeleri ayrı raporla.

## 5.7. Sürüm ve benzer dosya analizi

Örneğin `Proje.docx`, `Proje_v2.docx`, `Proje_son.docx` gibi dosyaları
olası sürüm grubu olarak tespit et.

-   İsim benzerliği tek başına kesin kanıt değildir.
-   İçerik, tarih, boyut ve mümkünse belge metadata'sı birlikte
    değerlendirilmelidir.
-   Kullanıcıya karşılaştırma imkânı ver.
-   Hiçbir sürümü otomatik silme.
-   Son değiştirilme tarihi en yeni olan dosyanın mutlaka doğru sürüm
    olduğunu varsayma.

## 5.8. Bozuk ve okunamayan dosyalar

-   Erişim hatası, bozuk içerik, desteklenmeyen format ve şifreli
    dosyaları birbirinden ayır.
-   Dosyanın orijinalini değiştirme.
-   Kullanıcı onayıyla hedef diskte `Sorunlu_Dosyalar` benzeri ayrı bir
    klasöre kopyalama/taşıma seçeneği sun.
-   Her dosya için hata nedeni ve kaynak yolu içeren rapor oluştur.
-   Okunamayan dosyayı kesin olarak bozuk diye etiketleme; erişim hatası
    olabileceğini belirt.

## 5.9. İşlem planı ve ön izleme

Dosya kopyalama veya taşıma başlamadan önce eksiksiz bir işlem planı
oluştur.

Ön izleme ekranında: - Kaynak disk ve dosya yolu. - Hedef disk ve hedef
klasör. - Yapılacak işlem: kopyala, taşı, atla, mükerrer olarak işaretle
veya sorunlu dosyalara ayır. - Çakışan dosyalar. - Aynı isimli ama
farklı içerikli dosyalar. - Tahmini toplam veri miktarı. - Hedefte
gerekli boş alan. - Beklenen işlem süresi için yaklaşık tahmin. -
Kullanıcının onaylaması gereken riskli işlemler.

Kullanıcı planı değiştirebilmeli. Onaylanmamış plan çalıştırılmamalı.

## 5.10. Kopyalama ve taşıma motoru

-   Kopyalama ve taşıma ayrı işlemler olmalı.
-   Varsayılan olarak kaynak dosyaları koru.
-   Taşıma işleminde önce hedefe kopyala, hedef kopyayı doğrula,
    ardından kaynak silme adımını kullanıcı onayıyla gerçekleştir.
-   Hedefteki dosyayı yazmadan önce çakışma kontrolü yap.
-   Aynı isimli farklı içerik varsa üzerine yazma; kullanıcıya yeniden
    adlandırma, atlama veya başka klasöre koyma seçenekleri sun.
-   Büyük dosyalarda parçalı kopyalama ve ilerleme bilgisi kullan.
-   İşlem sırasında disk çıkarılırsa güvenli durdur.
-   Kopyalama sonrası boyut ve mümkünse hash doğrulaması yap.
-   Başarısız işlemleri kaydet ve tekrar denenebilir kıl.
-   İşlem iptal edildiğinde yarım kalan dosyaları güvenli biçimde ele
    al.

## 5.11. Geri dönüşüm kutusu ve geri alma

-   Uygulamanın yönettiği silme/taşıma işlemleri için ayrı bir geri
    dönüşüm alanı oluştur.
-   Kullanıcı dosyayı geri yükleyebilsin.
-   Orijinal dosya yolu ve işlem geçmişi saklansın.
-   Geri yükleme öncesi hedefte çakışma kontrolü yapılsın.
-   Geri dönüşüm alanının kapladığı alan gösterilsin.
-   Kalıcı silme ayrı, açık ve dikkat gerektiren bir işlem olsun.
-   Uygulamanın geri dönüşüm alanının gerçek Windows Geri Dönüşüm Kutusu
    ile aynı şey olmadığı açıkça belirtilsin.

## 5.12. Sanal birleştirme görünümü

Kullanıcının ilk hedeflerinden biri birden fazla diski tek bir disk gibi
yönetebilmek.

Bunu gerçek diskleri fiziksel olarak birleştirdiğini iddia etmeden
tasarla: - Kaynak disklerin içeriklerini tek bir birleşik kütüphane
görünümünde göster. - Diskler çevrimdışıyken dosyanın hangi diskte
bulunduğunu belirt. - Dosya erişimi için kaynak diskin bağlı olması
gerektiğini açıkça göster. - Kullanıcı isterse bu sanal görünümden hedef
diske fiziksel birleştirme işlemi başlatabilsin. - Gerçek Windows sürücü
harfi veya sistem seviyesinde sanal disk oluşturma ayrı, ileri seviye
bir özellik olarak değerlendirilmeli. İlk sürümde güvenli birleşik
kütüphane görünümü yeterlidir.

------------------------------------------------------------------------

# 6. Yapay zekâ ve çevrimdışı çalışma

AI özellikleri isteğe bağlı olmalı. Kullanıcı ayarlardan AI kullanımını
açıp kapatabilmeli.

AI kapalıyken: - Hash tabanlı mükerrer bulma. - Dosya türü tespiti. -
Metadata okuma. - Kural tabanlı klasörleme. - Benzer fotoğraf analizi. -
İşlem planı ve dosya taşıma. - Geri alma ve geçmiş.

Bunların tamamı çalışmaya devam etmeli.

AI açıkken: - Belge içeriklerinden kategori önerme. - Fotoğraf/video
içeriğine göre etiket önerme. - Dosya isimleri ve içerikleri üzerinden
klasör önerileri. - Kullanıcıya doğal dille arama ve düzenleme
önerileri.

Gizlilik: - Yerel AI seçeneği değerlendir. - Bulut AI kullanılacaksa her
sağlayıcı için açık kullanıcı onayı al. - Hangi dosya içeriğinin
gönderileceğini işlem öncesi göster. - Hassas dosyaları varsayılan
olarak harici servise gönderme. - API anahtarlarını güvenli sakla. - AI
sonucunu kesin gerçek gibi sunma; öneri olarak göster. - AI'nin dosya
silme veya taşıma kararını tek başına uygulamasına izin verme.

------------------------------------------------------------------------

# 7. Sistem dosyaları, gizli dosyalar ve izinler

Bu bölüm kritik önemdedir.

-   Sistem dosyalarını, gizli dosyaları ve erişim kısıtlı dosyaları
    tanı.
-   Bunları sessizce atlama veya taşıma.
-   Kullanıcıya ayrı bir açıklama ve tercih ekranı göster.
-   Varsayılan öneri, sistem ve uygulama dosyalarını değiştirmemek
    olmalı.
-   Kullanıcı açıkça izin vermedikçe sistem dosyalarını taşıma veya
    silme.
-   Erişim izni olmayan dosyalar için izinleri aşmaya çalışma.
-   Diskin kök dizinindeki `System Volume Information`, geri dönüşüm ve
    benzeri sistem klasörlerine özel koruma uygula.
-   Gizli dosya ile sistem dosyasını aynı kategori kabul etme.
-   Dosya izinlerini ve sahiplik bilgilerini mümkün olduğunca koru;
    korunamıyorsa kullanıcıyı önceden uyar.

------------------------------------------------------------------------

# 8. Tasarım ve kullanıcı deneyimi

Tasarım yönü Apple tarzı minimalist olmalı.

## Görsel ilkeler

-   Sade, ferah, kaliteli ve modern görünüm.
-   Gereksiz kart, çizgi, ikon ve bilgi kalabalığından kaçın.
-   Açık ve koyu tema desteği değerlendir; varsayılan görünüm tutarlı
    olsun.
-   Tipografi ve boşluk kullanımı güçlü olsun.
-   İnce animasyonlar ve akıcı geçişler kullan.
-   Animasyonlar performansı düşürmemeli.
-   Dosya listeleri yoğun veri gösterirken okunabilir kalmalı.
-   Renkleri yalnızca anlamlı durumları ayırt etmek için kullan.
-   Türkçe karakterler ve metin taşmaları tüm ekranlarda test edilmeli.

## Önerilen ekranlar

1.  Dashboard
2.  Disklerim
3.  Birleşik Dosya Kütüphanesi
4.  Tarama Merkezi
5.  Mükerrer Dosyalar
6.  Benzer Fotoğraflar
7.  Akıllı Kategoriler
8.  Sürüm Analizi
9.  İşlem Planı / Ön İzleme
10. Aktif İşlemler
11. Sorunlu Dosyalar
12. Geri Dönüşüm Kutusu
13. İşlem Geçmişi
14. Ayarlar

Kullanıcı her ekranda nerede olduğunu anlamalı. Kritik işlemler için
açık onay pencereleri bulunmalı.

------------------------------------------------------------------------

# 9. Veritabanı ve veri modeli

SQLite üzerinde en azından aşağıdaki kavramları temsil eden tabloları
tasarla:

-   `drives`: Disk kimliği, etiket, yol, dosya sistemi, kapasite, son
    görülme.
-   `scan_sessions`: Tarama oturumları, durum, başlangıç/bitiş ve
    ilerleme.
-   `files`: Dosya metadata'sı, kaynak disk, yol, boyut, tarihler ve
    tür.
-   `file_hashes`: Hash algoritması ve hash değerleri.
-   `duplicate_groups`: Birebir aynı dosya grupları.
-   `similarity_groups`: Benzer görsel grupları.
-   `file_versions`: Olası sürüm ilişkileri.
-   `categories`: Kategoriler ve klasörleme kuralları.
-   `operation_plans`: Kullanıcının onayladığı işlem planları.
-   `operation_items`: Plan içindeki dosya bazlı eylemler.
-   `operation_history`: Tamamlanan ve başarısız işlemler.
-   `recycle_items`: Geri alınabilir öğeler.
-   `app_settings`: Kullanıcı tercihleri.
-   `ai_settings`: AI sağlayıcısı ve gizlilik tercihleri.

Şema sürümlendirilmeli ve veritabanı güncellemeleri güvenli migration
sistemiyle yapılmalı.

------------------------------------------------------------------------

# 10. Kesinti, devam ettirme ve güvenilirlik

Bu uygulamanın en önemli teknik gereksinimlerinden biri veri kaybını
önlemektir.

-   Her tarama ve dosya işlemi kalıcı bir iş kaydı oluşturmalı.
-   Uygulama yeniden açıldığında yarım kalan işler tespit edilmeli.
-   Diskler yeniden bağlandığında kimlikleri doğrulanmalı.
-   İşlem durumları açıkça tutulmalı: bekliyor, çalışıyor, duraklatıldı,
    tamamlandı, hata, iptal edildi.
-   Bir dosyanın hedefe tamamen yazılıp yazılmadığı doğrulanmalı.
-   Yarım kopyalanmış dosya tamamlanmış gibi gösterilmemeli.
-   Uygulama kapanmadan önce iş durumunu kaydetmeli.
-   Ani güç kesintisi senaryosu düşünülmeli.
-   Tek bir dosyadaki hata tüm işi gereksiz yere durdurmamalı; güvenli
    biçimde atlanıp raporlanabilmeli.
-   İşlem yeniden başlatıldığında aynı dosyayı yanlışlıkla ikinci kez
    çoğaltmamalı.

------------------------------------------------------------------------

# 11. Güvenlik ve veri kaybını önleme kuralları

Bunlar pazarlık konusu olmayan kurallardır:

1.  Kullanıcı onayı olmadan kaynak dosyaları silme.
2.  Hash doğrulaması veya yeterli içerik karşılaştırması olmadan
    dosyaları birebir aynı kabul etme.
3.  Aynı isimli dosyaların üzerine otomatik yazma.
4.  İşlem öncesi hedef disk alanını kontrol et.
5.  Kaynak ve hedef yollarını doğrula.
6.  Sistem klasörlerini koru.
7.  Hatalı veya yarım dosyaları tamamlanmış gibi gösterme.
8.  Taşıma işleminde hedef kopya doğrulanmadan kaynağı silme.
9.  İşlem planını kullanıcı onayından sonra sabitle ve çalıştır.
10. Kritik işlemlerin geçmişini tut.
11. Geri alınabilir işlemleri mümkün olduğunca geri alınabilir tasarla.
12. Uygulama içindeki hiçbir otomasyon, kullanıcının açıkça seçmediği
    bir silme işlemini başlatmamalı.

------------------------------------------------------------------------

# 12. Test planı

Gerçek disklerde kullanılmadan önce geçici test klasörleri ve test
diskleriyle aşağıdaki senaryoları doğrula:

-   Aynı isimli ve aynı içerikli dosyalar.
-   Farklı isimli ama aynı içerikli dosyalar.
-   Aynı isimli ama farklı içerikli dosyalar.
-   Farklı boyutlarda dosyalar.
-   Çok büyük dosyalar.
-   Çok sayıda küçük dosya.
-   Türkçe karakter içeren dosya ve klasör adları.
-   Uzun dosya yolları.
-   Bozuk dosyalar.
-   Erişim izni olmayan dosyalar.
-   Gizli ve sistem dosyaları.
-   NTFS, exFAT ve FAT32.
-   Hedef diskte yetersiz alan.
-   Kopyalama sırasında diskin çıkarılması.
-   Tarama sırasında uygulamanın kapanması.
-   Kopyalama sırasında bilgisayarın kapanması.
-   İşlemi duraklatma ve devam ettirme.
-   Aynı dosyanın tekrar taranması.
-   Geri dönüşüm kutusundan geri yükleme.
-   Farklı sürüm belgeler.
-   Benzer fotoğraflar.
-   Metadata içermeyen medya dosyaları.
-   AI kapalıyken tüm temel özelliklerin çalışması.

Testler hiçbir zaman kullanıcının gerçek dosyalarını silmemeli veya
değiştirmemeli.

------------------------------------------------------------------------

# 13. Geliştirme aşamaları

Projeyi tek seferde kontrolsüz biçimde yazma. Aşağıdaki aşamalarla
ilerle:

## Aşama 1 --- Analiz ve mimari

-   Proje yapısını incele.
-   Teknoloji kararlarını ver.
-   Modül ve klasör mimarisini oluştur.
-   Veri modelini tasarla.
-   Güvenlik risklerini belirle.
-   `PROJECT_PLAN.md` ve `ARCHITECTURE.md` oluştur.

## Aşama 2 --- Temel masaüstü uygulaması

-   Uygulama kabuğu.
-   Türkçe arayüz.
-   Dashboard.
-   Disk algılama ve disk yönetimi.
-   Ayarlar ve tema altyapısı.

## Aşama 3 --- Tarama ve indeksleme

-   Disk tarama.
-   Metadata okuma.
-   SQLite indeksleme.
-   İlerleme, duraklatma, iptal ve devam ettirme.
-   Hata raporlama.

## Aşama 4 --- Analiz

-   SHA-256 mükerrer tespiti.
-   Benzer fotoğraf tespiti.
-   Sürüm analizi.
-   Belge ve medya sınıflandırması.
-   Bozuk/erişilemeyen dosya raporu.

## Aşama 5 --- Planlama ve dosya işlemleri

-   Klasörleme kuralları.
-   Hedef seçimi.
-   Ön izleme.
-   Çakışma yönetimi.
-   Kopyalama/taşıma motoru.
-   Doğrulama.

## Aşama 6 --- Geri alma ve dayanıklılık

-   Geri dönüşüm alanı.
-   İşlem geçmişi.
-   Kesintiden devam.
-   Disk bağlantı yönetimi.
-   Hata kurtarma.

## Aşama 7 --- İsteğe bağlı AI

-   AI ayarları.
-   Yerel/harici sağlayıcı adaptörü.
-   Gizlilik izinleri.
-   Öneri tabanlı sınıflandırma.

## Aşama 8 --- Test, paketleme ve son kalite

-   Otomatik testler.
-   Büyük dosya ve performans testleri.
-   Güvenlik testleri.
-   Windows kurulum paketi.
-   Temiz kurulum testi.
-   Kullanıcı dokümantasyonu.

Her aşama sonunda: - Yapılanları özetle. - Çalışan özellikleri belirt. -
Test sonuçlarını bildir. - Bilinen sorunları listele. - Sonraki aşamaya
geçmeden önce kritik hataları gider.

------------------------------------------------------------------------

# 14. Tamamlanma kriterleri

Uygulama aşağıdaki koşullar sağlanmadan tamamlandı kabul edilmemeli:

-   Birden fazla taşınabilir diski algılayabiliyor.
-   Kullanıcı kaynak ve hedef diskleri seçebiliyor.
-   Disklerin birleşik kütüphane görünümü çalışıyor.
-   Dosyalar indekslenebiliyor.
-   Aynı içerikli dosyalar güvenilir biçimde bulunabiliyor.
-   Farklı isimli mükerrerler tespit edilebiliyor.
-   Benzer fotoğraflar ayrı şekilde gösterilebiliyor.
-   Belgeler ve medya dosyaları sınıflandırılabiliyor.
-   Kullanıcı klasörleme tercihlerini belirleyebiliyor.
-   İşlem ön izlemesi doğru sonuç veriyor.
-   Kopyalama/taşıma güvenli çalışıyor.
-   Hedef dosyalar doğrulanıyor.
-   Disk bağlantısı kesildiğinde veri kaybı yaşanmıyor.
-   Uygulama yeniden açıldığında işlere devam edilebiliyor.
-   Geri dönüşüm ve geri yükleme çalışıyor.
-   Bozuk/erişilemeyen dosyalar raporlanıyor.
-   Sistem dosyaları için kullanıcı onayı alınıyor.
-   AI kapalıyken temel özelliklerin tamamı çalışıyor.
-   Arayüz Türkçe ve tutarlı.
-   Windows için kurulabilir bir sürüm üretilebiliyor.

------------------------------------------------------------------------

# 15. Cursor'ın ilk yapacağı iş

**Hemen tüm uygulamayı kodlamaya başlama.**

Önce: 1. Çalışma klasörünü ve mevcut dosyaları incele. 2. Bu dokümandaki
gereksinimleri analiz et. 3. Uygun teknoloji yığınını seç ve nedenlerini
açıkla. 4. Modüler mimariyi ve veritabanı şemasını tasarla. 5. Veri
kaybı risklerini ve bunlara karşı alınacak önlemleri yaz. 6.
Aşamalandırılmış bir geliştirme planı hazırla. 7. Belirsiz veya teknik
olarak riskli konuları açıkça belirt; varsayımları dokümante et.

Ardından ilk aşamayı uygula. Her aşamayı test ederek ilerle. Bir özellik
yalnızca ekranda varmış gibi görünmemeli; gerçek işlevi tamamlanmış ve
test edilmiş olmalı.

**Son ürün hedefi:** Windows üzerinde çalışan, Türkçe, minimalist,
güvenilir, çoklu taşınabilir diskleri tek bir düzenli arşivde
birleştirmeye yardımcı olan, veri kaybını önlemeyi önceliklendiren tam
özellikli bir masaüstü uygulaması.
