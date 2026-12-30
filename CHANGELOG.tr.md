# Sürüm Notları — Zikirci (Dhikrer)

Uygulamadaki tüm önemli değişiklikler burada belgelenir. Biçim büyük ölçüde
[Keep a Changelog](https://keepachangelog.com/) yapısını izler; sürümler semver
**MAJOR.MINOR.PATCH** kuralına uyar (bkz. [`CLAUDE.md`](CLAUDE.md)). English: [`CHANGELOG.md`](CHANGELOG.md).

Her sürümde ayrıca bir **Mağaza sürüm notu** vardır — düz metin, ≤500 karakter — Google Play
"Yenilikler" alanına ve App Store "Yenilikler" bölümüne doğrudan yapıştırılabilir.

---

## [2.0.4] — yayınlanmadı · versionCode 20

(2.0.3 / 19 yalnızca Play dahili testine gitti.)

- **Yeni telefonda uygulama kendi dilinle açılır.** İlk açılışta telefonun dili seçilir (uygulamanın 6
  dilinden biri değilse İngilizce); örnek zikirler ve hatırlatıcılar da o dildedir. Şimdiye kadar hep
  Türkçe açılıyordu. Mevcut kullanıcılarda bir şey değişmez.
- **Yeni: Ayarlar'dan Zikirci'yi paylaş.** Android'de ayrıca tek dokunuşla Google Play puanlama
  penceresi; en fazla 120 günde bir ve yalnız bir hedef tamamlandığında çıkar.
- **Android ve Wear OS derlemeleri R8 ile küçültüldü** (optimizasyon %71, karartma %73, küçültme %71;
  Wear OS %96/98/97). Google Play Şubat 2027'den itibaren en az %25 istiyor.
- **Yeni: Ayarlar'da Saat bölümü** (Android): eşleşen saat, bağlı olup olmadığı, son eşitleme ve
  eksik bir şey varsa ne yapılacağı.
- **Huawei Watch GT artık Google Play sürümüyle de eşitleniyor.** Bugüne kadar bağlantı yalnızca
  AppGallery sürümünde vardı ve saat yalnızca o sürümün imzasını kabul ediyordu ("Telefona ulaşılamadı").
- **Huawei eşitleme düzeltmeleri:** mesajlar Wear Engine'in 1 KB sınırının altında kalıyor, telefon
  her açılışta saati yeniden arıyor, telefonda uygulamayı açmak yetiyorsa saat bunu söylüyor. Saat, Google
  Play'in yeni imza anahtarını da kabul ediyor.
- **Düzeltme:** Ayarlar'daki sayaç önizlemesi kaydırırken artık kartının dışına taşmıyor.

**Mağaza sürüm notu:** Ayarlar'da yeni Saat bölümü: eşleşen saatini, bağlı olup olmadığını ve son eşitlemeyi gör. Google Play'den yüklenen Zikirci artık Huawei Watch GT saatlerle de eşitlenebiliyor, eşitleme daha güvenilir.

## [2.0.2] — 2026-12-28 · versionCode 18

- **Wear OS: 10 temanın hepsinde siyah zemin** (Google Play Wear kalite kuralı WO-V13). Her tema
  kendi vurgu rengini ve düğme biçimini koruyor; beş açık temada yazılar artık siyah üzerinde açık renk.
  Telefon, Apple Watch, Huawei ve Xiaomi uygulamalarının görünümü değişmedi.

**Mağaza sürüm notu:** Saat uygulaması: tüm temalar artık siyah zemin üzerinde, temanın kendi vurgu rengiyle; daha rahat okunur, pili daha az yorar. Büyük yazı boyutunda metinler tam okunur, açılışta uygulama simgesi görünür.

## [2.0.1] — 2026-12-24 · versionCode 17

- **Wear OS: büyük sistem yazı boyutunda hiçbir metin kesilmiyor** (Google Play 2.0.0'ı bu yüzden
  reddetti, Wear kalite kuralı WO-V1). Pencereler ve listeler kayıyor, etiketler alt satıra geçiyor,
  sayaç yazısı dairesine sığacak kadar küçülüyor, hedef ekranında iki sütunlu büyük düğmeler var.
- **Wear OS: açılışta siyah zemin üzerinde uygulama simgesi** (WO-V15, ikinci ret sebebi).
- **Wear OS:** saat artık kayan metnin üstüne binmiyor, listelerde kaydırma çubuğu görünüyor.

**Mağaza sürüm notu:** Saat uygulaması: büyük yazı boyutunda tüm metinler tam okunur, hedef ayarlama düğmeleri büyüdü, listelere kaydırma çubuğu ve açılışa uygulama simgesi eklendi. Küçük düzeltmeler.

## [2.0.0] — 2026-12-22 · versionCode 16

- **Yeni: sesli kontrol.** Sesle say (kendi kayıtlarınla ya da konuşma tanımayla), zikri doğal
  seslerle seslendir, sesli komut ver ("sayacı sıfırla", "hedefi 33 yap") ya da **"Hey Zikirci"**
  diyerek başla; el çırpma / parmak şıklatmayı kısayol olarak kullan. Tek ses düğmesi: dokununca
  varsayılan, basılı tutunca menü. Konuşma tanıma dışında her şey çevrimdışı çalışır.
- **Yeni: güncelleme hatırlatıcısı** — mağazada yeni sürüm olduğunda uygulama günde bir kez haber verir.

- **Yeni: Zikirci bileğinde.** **Wear OS** (Pixel Watch, Samsung Galaxy Watch, Xiaomi Watch 2, …),
  **Apple Watch**, **Huawei Watch GT** ve **Xiaomi Vela** saatlerde say. Saat yanında telefon olmadan
  sayar; Wear OS ve Apple Watch telefonla iki yönlü eşitlenir (Huawei GT eşitlemesi Huawei'nin Wear
  Engine onayını bekliyor).
- **Telefonun 10 teması saatte** — varsayılan "telefonla aynı", istersen saatte seç.
- **Ekrana uyan halka** — yuvarlak saatlerde daire, Apple Watch'ta köşeleri yuvarlak dikdörtgen;
  çizgi ya da 33 taneli tesbih olarak.
- **"Yeniden başlansın mı?"** — hedefe ulaşınca ya da sayaca basılı tutunca.
- **Ayarların sonunda uygulama logosu, adı ve sürümü.**

| Wear OS | Apple Watch | Huawei GT | Xiaomi Vela |
| --- | --- | --- | --- |
| <img src="docs/assets/watch/framed/wearos-counter-ruby.png" width="140" alt="Wear OS counter, Ruby theme"> | <img src="docs/assets/watch/framed/applewatch-counter.png" width="140" alt="Apple Watch counter"> | <img src="docs/assets/watch/framed/huawei-beads.png" width="140" alt="Huawei GT prayer-bead ring"> | <img src="docs/assets/watch/framed/xiaomi-beads.png" width="140" alt="Xiaomi Vela prayer-bead ring"> |
| <img src="docs/assets/watch/framed/wearos-beads.png" width="140" alt="Wear OS prayer beads"> | <img src="docs/assets/watch/framed/applewatch-beads.png" width="140" alt="Apple Watch prayer beads"> | <img src="docs/assets/watch/framed/huawei-stats.png" width="140" alt="Huawei GT statistics"> | <img src="docs/assets/watch/framed/xiaomi-stats.png" width="140" alt="Xiaomi Vela statistics"> |
| <img src="docs/assets/watch/framed/wearos-restart.png" width="140" alt="Wear OS start again"> | <img src="docs/assets/watch/framed/applewatch-restart.png" width="140" alt="Apple Watch start again"> | <img src="docs/assets/watch/framed/huawei-restart.png" width="140" alt="Huawei GT start again"> | <img src="docs/assets/watch/framed/xiaomi-restart.png" width="140" alt="Xiaomi Vela start again"> |
| <img src="docs/assets/watch/framed/wearos-about.png" width="140" alt="Wear OS settings: logo and version"> | <img src="docs/assets/watch/framed/applewatch-about.png" width="140" alt="Apple Watch settings: logo and version"> | <img src="docs/assets/watch/framed/huawei-settings.png" width="140" alt="Huawei GT settings"> | <img src="docs/assets/watch/framed/xiaomi-settings.png" width="140" alt="Xiaomi Vela settings"> |

Ayrıntılar: [`docs/watch.md`](docs/watch.md).

**Mağaza sürüm notu:** Büyük güncelleme! Sesli kontrol: sesle sayma, doğal seslerle seslendirme, sesli komutlar ve "Hey Zikirci", el çırpma kısayolları. Yeni saat uygulamaları: Apple Watch, Wear OS (Pixel, Galaxy Watch…) ve Huawei Watch GT'de bileğinden say; telefonun 10 teması, tesbih halkası, hedefte "Yeniden başlansın mı?", telefonla iki yönlü eşitleme.

---

## [1.3.2] — 2026-09-02 · versionCode 15

- **Düzeltildi: iPhone'da "Mağazada Puanla" düğmesi çalışmıyordu** — App Store bağlantısı hâlâ
  yer tutucuydu (`idTODO_APP_STORE_ID`), bu yüzden iOS'ta *Mağazada Puanla*'ya dokunmak bozuk bir
  sayfa açıyordu. Artık Dhikrer'in gerçek App Store sayfasına gidiyor. Android etkilenmemişti.

**Mağaza sürüm notu:** Hata düzeltmesi: iPhone'da "Mağazada Puanla" düğmesi artık bozuk bir bağlantı
yerine uygulamanın gerçek App Store sayfasını açıyor.

---

## [1.3.1] — 2026-08-14 · versionCode 14

- **Düzeltildi: uygulama kapalıyken widget hedefi aşıyordu** — uygulama tamamen kapatıldıktan
  sonra ana ekran widget'ına dokunmak sayacı hedefin ötesine taşıyabiliyordu (ör. 33 → 45).
  Yerel dokunuşlar (widget ve ekran kapalıyken ses tuşları) artık tıpkı uygulamanın kendisi gibi
  tam hedefte duruyor.
- **Eklendi: yerel dokunuşlar için dikkat çeken "hedef tamamlandı" bildirimi** — hedefe widget'tan
  veya kilit ekranından ulaşıldığında artık normal bir dokunuştan belirgin biçimde farklı, daha
  güçlü bir titreşim deseni ve bir bildirim sesi çalıyor; böylece bitirdiğini fark ediyorsun.

**Mağaza sürüm notu:** Hata düzeltmesi: uygulama kapalıyken ana ekran widget'ı artık hedefi
aşmıyor — yerel dokunuşlar tıpkı uygulamadaki gibi tam hedefte duruyor. Hedefi widget'tan veya
kilit ekranından tamamlamak artık belirgin, daha güçlü bir titreşim ve ses veriyor; böylece
bitirdiğini net şekilde fark ediyorsun.

---

## [1.3.0] — 2026-08-12 · versionCode 13

- **Eklendi: kalıcı veri güvencesi** — zikir listen, ayarların ve istatistiklerin artık kalıcı
  cihaz depolamasına da yedekleniyor ve yerel veri herhangi bir nedenle kaybolursa (WebView
  temizliği, yeniden kurulum, cihaz değişimi) otomatik geri yükleniyor. Uygulama güncellemeleri
  verini zaten koruyordu; bu, daha fazla durumu kapsayan ikinci bir katman ekler.
- **Eklendi: özelleştirme ekranında hedef düzenleme** — zikir özelleştirme penceresinde artık
  Hedef değerini doğrudan değiştirebilirsin (önceden yalnızca ad + titreşim vardı).
- **İyileştirildi: daha temiz titreşim seçenekleri** — Titreşim Şekli ve Şiddeti yalnızca
  Titreşim açıkken görünüyor.
- **Eklendi: Yardım ve puanlama butonları** — Ayarlar'a Yardım & Destek ve Play Store'da Puan
  Ver butonları eklendi. Yardım & Destek, e-posta uygulamasını dile göre konu ve uygulama
  sürümü önceden dolu olarak açar; adresi (dhikrer@fxerkan.com) doğrudan gösterir.
- **Eklendi: "Her 100" bildirim noktası** — her yüzde bir tekrarlayan bildirim (100, 200 … 900);
  bu nokta artık açıkça "Her 100" olarak etiketleniyor.
- **İyileştirildi: yerelleştirilmiş footer markası** — Ayarlar footer'ı uygulama adını geçerli
  dilde (Dhikrer / Zikirci …), "-er" vurgusuyla gösteriyor.
- **Düzeltildi: tablette Tesbih (beads) yerleşimi** — yatay modda kısayol tuşları artık sayacın
  üstüne binmiyor.
- **Güncellendi:** Google Play'in hedef API düzeyi şartını karşılamak için artık Android 16
  (API 36) hedefleniyor (compile + target SDK 35 → 36).

> **Mağaza sürüm notu (TR):**
> Zikirlerin, ayarların ve istatistiklerin artık daha güvende — cihazda yedekleniyor ve kaybolursa
> otomatik geri yükleniyor. Özelleştirme ekranında zikir hedefini artık değiştirebilirsin; titreşim
> şekli/şiddeti yalnızca titreşim açıkken görünür. Ayrıca Android 16 hedeflenecek şekilde güncellendi.

## [1.2.3] — 2026-08-11 · versionCode 11

Yalnızca mağaza sunumu — uygulama davranışında değişiklik yok.

- Yeni Google Play hero görsel seti eklendi: ses tuşu + el, reklamsız, özelleştirme, kolay
  kullanım, istatistik ve diller (bkz. `store/store-screenshots/hero-*-v1.png`).
- Liste metninde uygulama adı vurgusu ve tazelenmiş mağaza kopyası.
- Liste görsellerini üretmek için yeni çerçeveleme/hero araçları.

> **Mağaza sürüm notu (TR):**
> Play Store için yeni görseller ve liste metni. Uygulamanın çalışma biçiminde değişiklik yok —
> aynı hızlı, reklamsız ve gizliliğe saygılı zikirmatik.

## [1.2.2] — 2026-08-09 · versionCode 10

- **Düzeltildi:** ses tuşuyla sayım artık ekran kapalıyken de daha güvenilir çalışıyor.
- **Düzeltildi:** her sayımda tık/dokunma sesi doğru şekilde çalıyor.
- **İyileştirildi:** arka plan ayak izi azaltıldı (boştayken daha az pil/bellek kullanımı).

> **Mağaza sürüm notu (TR):**
> Hata düzeltmeleri: ekran kapalıyken daha güvenilir ses tuşu sayımı, doğru tık sesi ve daha
> düşük arka plan tüketimiyle daha iyi pil ömrü.

## [1.2.1] — 2026-08-08 · versionCode 9

- **Eklendi: Kilit modu** — yalnızca sayaç dokunuşlara ve ses tuşlarına yanıt verir; telefon
  cebindeyken yanlışlıkla sayımı önler.
  (Ekran görüntüsü: `store/store-screenshots/04-kilit-kehribar-v1.png`.)
- **İyileştirildi: daha net istatistik grafikleri** — günlük/haftalık eğilimler ve dağılım
  daha okunaklı.
  (Ekran görüntüsü: `store/store-screenshots/07-istatistik-okyanus-v1.png`.)

> **Mağaza sürüm notu (TR):**
> Yeni Kilit modu cebinizdeyken sayımı doğru tutar — yalnızca sayaç yanıt verir. Ayrıca daha
> net ve okunaklı istatistik grafikleri.

## [1.1.0] — versionCode 7

Google Play'e hazırlık ve platform uyumluluğu sürümü.

- **Eklendi:** Play dağıtımı için Android App Bundle (`.aab`) üretimi.
- **Güncellendi:** targetSdk / compileSdk **35** (Android 15) — Play'in güncel hedef API şartı.
- **Eklendi:** edge-to-edge düzen — sistem çubuğu boşlukları (insets) web arayüzüne aktarılıyor;
  içerik güvenli alanda kalıyor, çubuk ikon rengi temaya göre değişiyor.
- **Değişti:** kesin alarm izni kaldırıldı; hatırlatıcılar artık Doze uyumlu inexact alarmlar.
- **Değişti:** ekran kapalı ses tuşu sayımı için foreground service tipi `specialUse`
  (önceden `mediaPlayback`) — aynı davranış, Play politikasına uygun.
- **Değişti:** imza sırları gitignore'lu `android/keystore.properties` dosyasına taşındı.
- 64-bit / tüm ABI'ler, release debuggable değil, cleartext trafik yok.

> **Mağaza sürüm notu (TR):**
> Google Play'e hazır sürüm: Android 15 edge-to-edge desteği, pil dostu hatırlatıcılar ve
> politikaya uygun arka plan sayımı. Özellikler aynı, platform davranışı daha iyi.

## [1.0.0] – [1.0.5] — temel sürüm serisi (eski 2 parçalı `1.0`–`1.5`)

İlk yayınlar uygulamanın tamamını oluşturdu:

- **Sayaç** 0–999, "bin" göstergesiyle; yukarı **veya** aşağı sayım; kaldığın yerden devam.
- **Her yerde say:** büyük dokunma butonu, fiziksel **ses tuşları (ekran kapalı)** ve yeniden
  boyutlanabilen **ana ekran widget'ı**.
- **Üç sayaç tasarımı:** Klasik halka, Birleşik dev buton ve 33 / 66 / 99 ayraç boncuklu
  Tesbih halkası.
  (Ekran görüntüleri: `store/store-screenshots/01-sayac-klasik-gece-v1.png`,
  `02-tespih-zumrut-v1.png`, `03-birlesik-gul-v1.png`.)
- **Kilometre taşları:** 33, 66, 99, 100, 999, 1000'de titreşim + ses — her biri ayrı ayrı açılıp
  kapatılabilir.
- **Zikirlerim:** sınırsız zikir kaydet, zikir başına ses & titreşim, sabitle, sırala, kaydırarak sil.
  (Ekran görüntüsü: `store/store-screenshots/06-zikirler-gece-v1.png`.)
- **Hatırlatıcılar:** seçtiğin saatlerde günlük bildirimler.
- **İstatistik:** git tarzı yoğunluk ısı haritası, seriler, günlük/haftalık/aylık eğilimler ve
  dağılım halkası — hepsi cihazda, gerçek sayım geçmişinden.
- **10 tema** (koyu & açık), **6 dil** (TR, EN, AR — RTL dahil, ID, HI, ZH), tam buton
  özelleştirmesi (boyut/şekil/renk/konum) ve animasyon efektleri (halka / dalga / dolum / şekil-morph).
  (Ekran görüntüsü: `store/store-screenshots/10-arapca-rtl-gece-v1.png`.)
- **Önce gizlilik:** reklam yok, hesap yok, telemetri yok, yalnızca çevrimdışı — her şey cihazda kalır.

> **Mağaza sürüm notu (TR):**
> Zikirci — hızlı, reklamsız ve gizli bir zikirmatik. Dokunarak, ses tuşuyla veya ana ekran
> widget'ıyla say; Klasik / Birleşik / Tesbih tasarımları, kilometre taşları, hatırlatıcılar,
> cihazda istatistik, 10 tema, RTL dahil 6 dil.

---

## Planlanan (yol haritası)

Henüz yayınlanmadı — changelog yönü yansıtsın diye burada tutuluyor:

- 🎧 Bluetooth kulaklık entegrasyonu — Bluetooth kulaklık tuşlarıyla say/kontrol et.
- 🔊 Zikir seslendirme — aktif zikrin sesli okunması.
- 📊 İstatistik widget'ı — günlük sayım, seri ve ilerleme için ana ekran widget'ı.
- 📤 Zikir paylaşma — zikirleri ve ilerlemeyi başkalarıyla paylaş.

[1.2.3]: #123--2026-08-11--versioncode-11
[1.2.2]: #122--2026-08-09--versioncode-10
[1.2.1]: #121--2026-08-08--versioncode-9
[1.1.0]: #110--versioncode-7
