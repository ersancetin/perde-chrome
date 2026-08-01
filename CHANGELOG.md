# Changelog

## [0.3.2] — 2026-08-01

### Düzeltildi: sağ tık menüsündeki iki komut çalışmıyordu
"Bu alanı maskele" hiç çalışmıyordu. Sebep: **Chrome'da bir alana sağ tıklamak onu
odaklamıyor.** Komut geldiğinde `document.activeElement` genelde `<body>` oluyor,
dolayısıyla hedef alan bulunamıyor ve panel açılmıyordu. Artık sağ tıklanan öğe
ayrı bir `contextmenu` dinleyicisiyle saklanıyor; hedef sırayla sağ tıklanan öğe,
odaktaki öğe, sayfadaki tek yazma alanı olarak aranıyor.

"Token'ları çöz" tarafında yol çalışıyordu ama geri bildirim yanıltıcıydı: seçimde
hiç token yoksa "bu sitede kayıtlı token yok" diyordu. Artık üç durum ayrı ayrı
söyleniyor (seçim yok / seçimde token yok / haritada kayıt yok) ve bildirimler
gözden kaçmayacak kadar uzun kalıyor. Hedef bulunamadığında da artık sessiz
kalmıyor.

Her iki yol da tarayıcı testine eklendi: gerçek bağlam menüsü Playwright'tan
tıklanamadığı için menünün gönderdiği mesajın aynısı gönderiliyor ve odak
bilerek alandan alınıyor, yani hatanın oluştuğu koşul birebir taklit ediliyor.

### Değişti: ayarlar artık panelin içinde
`chrome.action.openPopup()` içerik betiğinden gelen bir mesajda kullanıcı
etkileşimi taşımadığı için güvenilmez şekilde başarısız oluyordu; kullanıcı
"Ayarlar"a basıyor ve hiçbir şey açılmıyordu. Bunu zorlamak yerine ayarları
panelin içine aldık: gönderim, yapıştırma, kapsam ve maskeleme stili tek tıkla
değiştirilebiliyor, sayfadan ayrılmak gerekmiyor ve stil değişikliği "gidecek
metin" önizlemesine anında yansıyor. Değişiklik kalıcı kaydediliyor. Tam ayar
sayfası bir bağlantıyla hâlâ erişilebilir.

### Değişti: arayüz metinlerinde tire kullanılmıyor
Kullanıcı isteği. Panel, popup, bildirimler ve araç ipuçlarındaki bütün uzun
tireler kaldırıldı; cümleler nokta, iki nokta veya parantezle yeniden yazıldı.
Bir birim testi bunu kalıcı kılıyor: kullanıcıya görünen dizelerde `—`, `–` veya
boşluklu `-` bulursa testi düşürüyor (kod yorumları ve CSS hesapları hariç).

"Asıl kapı" ifadesi de kaldırıldı. Anlaşılmayan bir jargondu; yerine "en önemli"
etiketi kullanılıyor ve arayüzde "kapı" metaforu yerine "koruma" deniyor.

### Düzeltildi: iki küçük arayüz hatası
- Panel içi ayarlar açıkken toplu seçim satırı gizlenmiyordu: `hidden` özniteliği
  sınıftaki `display: flex` kuralını yenemiyor. Açık bir `[hidden]` kuralı eklendi.
- Gölge DOM'daki etiketlerde `text-transform: uppercase` kaldırıldı. Türkçe büyük
  harf dönüşümü sayfanın `lang` özniteliğine bağlı olduğu için bazı sitelerde
  "MASKELEME STİLİ" yerine "MASKELEME STILI" çıkıyordu. Etiketler artık istenen
  biçimde doğrudan yazılıyor.

Birim testleri 253 → **266**, tarayıcı testi 127 → **146**.

## [0.3.1] — 2026-08-01

### Eklendi — panelde "gidecek metin" önizlemesi
Panel bulguları listeliyordu ama **sonucu** göstermiyordu: kullanıcı "ne bulundu"
görüyor, "ne gidiyor" görmüyordu. Artık listenin altında katlanabilir bir blok
var ve tam olarak gönderilecek/yapıştırılacak metni gösteriyor. Bir satırın
işaretini kaldırdığın anda yeniden hesaplanıyor, yani maskeyi kaldırmanın sonucu
anında görünüyor. Bağlama göre başlık değişiyor: *Gidecek metin* / *Yapıştırılacak
metin* / *Alana yazılacak metin*.

### Düzeltildi — ayar sayfası kaydırılamıyor ve tıklanamıyordu
Panelden **Ayarlar**'a basınca açılan tam sayfa görünümde `body.full` kuralı
`overflow: hidden` içeriyordu (yuvarlak köşeleri kırpmak için). Bu sayfayı
kilitliyordu: aşağı inilemiyor, alttaki düğmelere tıklanamıyordu. Köşe
yuvarlaması artık başlık ve altlığa ayrı ayrı uygulanıyor.

Ayrıca **Ayarlar** artık öncelikle araç çubuğundaki uzantı penceresini açıyor
(`chrome.action.openPopup`, Chrome 127+) — kullanıcı zaten o arayüzü tanıyor ve
sekme değiştirmek gerekmiyor. Desteklenmediği yerde tam sayfa sekmeye düşüyor.
İki koruma testi eklendi: `body.full` kuralında `overflow:hidden` olmadığı birim
testiyle, sayfanın gerçekten kaydırıldığı ve alttaki düğmenin tıklanabildiği
tarayıcı testiyle kilitlendi.

### Eklendi — sızıntı denetimi (kalıcı test)
"İçinde kişisel veri bırakma" kontrolü artık tek seferlik bir gözden geçirme
değil, testin parçası. 13 farklı veri türü (isim, TC, doğum yeri, adres, telefon,
e-posta, IBAN, kart, plaka, pasaport, vergi no, SGK, kurum) içeren bir metin
gönderilip şunlar doğrulanıyor:
- giden metinde bunların **hiçbiri** kalmıyor,
- "gidecek metin" önizlemesinde hiçbiri yok (bulgu listesi gerçek değerleri
  göstermek zorunda — inceleme listesi o — ama önizleme temiz),
- sayfa paneli okuyamıyor (kapalı shadow root, isolated world),
- kalıcı depoda (`storage.local`) kişisel veri yok; yalnızca `settings`, `stats`,
  `extraSites` anahtarları var,
- token haritası yalnızca oturum belleğinde,
- konsola hiçbir kişisel veri basılmıyor.

Birim testleri 243 → **252**, tarayıcı testi 98 → **127**.

## [0.3.0] — 2026-08-01

perde-web deposundan ayrı, bağımsız depo olarak ilk sürüm. Bu sürümün ana
konusu **gönderim kapısı**: verinin dışarı çıktığı asıl anı yakalamak.

### Eklendi — gönderim kapısı (asıl kapı)

<kbd>Enter</kbd> ve tanıdığı gönder düğmeleri artık denetleniyor. Kirli bir
mesaj göndermeye çalışıldığında gönderim durur ve tek bir panelde ne
maskeleneceği gösterilir; onaylayınca maskeli gider. Üç mod: **önce sor**
(varsayılan, en güvenli), **otomatik** (hiç sormaz — maskeler ve gönderir),
**kapalı**.

Neden yazma anında değil de gönderim anında: elle yazılan veri yalnızca
gönderimden geçer ve veri tam o an dışarı çıkar. Yazarken metni yeniden yazmak
imleci kaydırır ve ProseMirror/Lexical durumunu bozar. Gönderim kapısı hem daha
güvenli (hiçbir şey kapıdan geçmeden çıkamaz) hem daha az müdahaleci.

Kullanıcının mesajını rehin almamak için tasarlandı:
- Analiz `preventDefault`'tan **önce** ve senkron çalışır — metin temizse veya
  motor hata verirse gönderim hiç kesilmez.
- Gönderimi yeniden tetiklemek üç kademeli: gerçek gönder düğmesini bul ve
  tıkla → `form.requestSubmit()` → sentetik `Enter`. Hiçbiri tutmazsa maskeli
  metin alanda bekler ve "göndermek için Enter'a bas" bildirimi çıkar.
- `Shift+Enter` (yeni satır), `Alt+Enter` ve IME/ölü tuş bileşimi (`isComposing`,
  `keyCode 229`) hiç yakalanmaz — Türkçe klavyede yazımı bozmaz.
- Kendi programatik gönderimimiz tek seferlik bir bayrakla atlanır, sonsuz
  döngü olmaz.

### Değişti — ayarlar iki ayrı kapı oldu

Tek `mode` alanı `pasteMode` (yapıştırma) ve `sendMode` (gönderim) olarak
ayrıldı; her ikisinin de **kapalı** seçeneği var. Popup'ta üstte bir **koruma
şeridi** hangi kapıların açık olduğunu tek bakışta söylüyor ve ikisi de
kapalıysa bunu açıkça yazıyor ("hiçbir şey denetlenmiyor"). Gönderim kapısı
listede önce ve "asıl kapı" etiketli.

Eski `mode` ayarı `pasteMode`'a taşınır. Gönderim kapısı yeni olduğu için eski
kurulumlarda tanımsız gelir ve **en güvenli değerle açılır** — sessizce kapalı
kalmaz; bir test bunu garanti ediyor.

### Değişti — panel gönderim diline uyarlandı

Panel üç bağlamı ayırt ediyor: yapıştırma / **gönderim** / alan kontrolü.
Gönderim modunda düğmeler "Maskele ve gönder" ve "Maskesiz gönder"; ikincisi
kırmızı çerçeveli, çünkü veri gerçekten dışarı çıkıyor ve kazara tıklanacak bir
düğme gibi görünmemeli. Uyarı metni de gönderimde "yapay zekâya ulaşır" diyor.

### Test

Birim testleri **243** (kapı modları, ayar göçü, koruma özeti, profiller,
maskeleme stilleri, token round-trip, manifest bütünlüğü). Gerçek Chromium
testi **98 kontrol** — gönderim kapısının altı yolu ayrı ayrı doğrulanıyor.

### Devralınan geçmiş

Bu eklenti perde-web deposunda `extension/` altında geliştirildi; oradaki
CHANGELOG v0.1.0 ve v0.2.0 kayıtlarını içeriyor. Geliştirme sırasında gerçek
tarayıcı testinin yakaladığı, saf mantık testleriyle bulunamayacak hatalar:
- her kaydırma açık paneli siliyordu (YZ siteleri cevap akarken sürekli
  kaydırıyor — panel okunmadan kaybolurdu),
- bekleyen yazma-taraması zamanlayıcısı o arada açılmış paneli yok ediyordu,
- `minLength` varsayılanı 12'ydi ve motorun yakaladığı çıplak telefon (11
  karakter) ile kısa e-postayı (6) hiç bakmadan geçiyordu.

Ayrıca varsayılan profil yer adlarını maskelemiyordu ve adı "Güvenli"ydi —
bir gizlilik aracında en dar ayar en güven verici adı taşımamalı. Profiller
`dar ⊂ dengeli ⊂ tumu` olarak yeniden adlandırıldı, varsayılan `dengeli`.
