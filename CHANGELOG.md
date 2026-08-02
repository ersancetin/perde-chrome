# Changelog

## [0.3.4] 2026-08-01

### Düzeltildi: olayı tüketen editörlerde gönderim koruması hiç devreye girmiyordu

Bu sürümün tek konusu bu ve ciddi bir sızıntı yoluydu.

ChatGPT gibi editörler Enter'ı `window` üzerinde **capture** fazında yakalayıp
`stopImmediatePropagation()` çağırıyor. Dinleyicilerimiz `document` üzerindeydi;
document capture, window capture'dan **sonra** çalıştığı için sıra bize hiç
gelmiyordu. Sonuç: gönderim kesilmiyor, panel açılmıyor ve mesaj **maskelenmeden**
gidiyordu.

İki değişiklik gerekti:

* Bütün dinleyiciler (`keydown`, `click`, `paste`, `input`, `contextmenu`) artık
  `document` yerine `window` üzerinde ve capture fazında.
* Content script `document_idle` yerine `document_start` ile yükleniyor. Aynı hedef
  ve fazdaki sıralama **kayıt sırasına** göre olduğu için sayfanın kendi betiğinden
  önce kaydolmak şart.

Bu koşulu birebir kuran bir test sayfası eklendi: `window` + capture'da Enter'ı
tüketen bir contenteditable ve gönder düğmesi. Düzeltmeden önce bu sayfada mesaj
maskelenmeden gidiyordu, şimdi kesiliyor. Birim testleri de dinleyicilerin
`window` üzerinde olduğunu ve `run_at` değerinin `document_start` kaldığını
denetliyor.

### Düzeltildi: gönder düğmesi başka bir yazma alanına ait olabiliyordu

`findSendButton` yukarı doğru çıkarken her seviyede ilk uygun düğmeyi alıyordu.
Sayfada birden fazla yazma alanı varsa gövde seviyesinde tüm düğmeler görünür
oluyor ve başka bir kutunun gönder düğmesine basılabiliyordu. Artık her seviyede
adaylar toplanıp **görsel olarak en yakın** olan seçiliyor.

Birim testleri 275'ten **285**'e, tarayıcı testi 151'den **162**'ye çıktı.

## [0.3.3] 2026-08-01

### Değişti: panel ekranın ortasında açılıyor

Panel hedef alanın yakınına konumlanıyordu. Mantıklı görünüyordu ama sohbet
kutusu her zaman ekranın en altında olduğu için panel sürekli alt kenara
sıkışıyordu ve okumak zorlaşıyordu. Karar panelleri (yapıştırma, gönderim, alan
kontrolü) artık ekranın ortasında, dikeyde biraz üstte açılıyor. Alana yapışık
rozet eskisi gibi alanın yanında kalıyor, çünkü orada olması gerekiyor.

Arkasına hafif bir karartma eklendi. İki işi var: panelin bir karar penceresi
olduğunu görünür kılmak ve panel açıkken sitenin gönder düğmesine kazara
basılmasını engellemek. Karartmaya tıklamak paneli kapatır, metin alanda kalır.

Karartma katmanı ilk denemede panelin **üstüne** boyanıyordu ve paneli soluk
gösteriyordu: konumlanmış bir öğe, DOM sırası ne olursa olsun statik olanın
üzerine çizilir. Panele `position: relative` ve `z-index` verilerek düzeltildi.

Dört yeni tarayıcı testi panelin gerçek koordinatlarını CDP ile ölçüyor: yatayda
ortalanmış mı, alt kenara sıkışmış mı, üst yarıda başlıyor mu, karartma katmanı
var mı. Birim testleri de kaynaktaki yığın sırası kuralını denetliyor.

Birim testleri 269'dan **275**'e, tarayıcı testi 146'dan **151**'e çıktı.

## [0.3.2] 2026-08-01

### Düzeltildi: sağ tık menüsündeki iki komut çalışmıyordu
"Bu alanı maskele" hiç çalışmıyordu. Sebep şu: **Chrome'da bir alana sağ tıklamak onu
odaklamıyor.** Komut geldiğinde `document.activeElement` genelde `<body>` oluyor,
dolayısıyla hedef alan bulunamıyor ve panel açılmıyordu. Artık sağ tıklanan öğe
ayrı bir `contextmenu` dinleyicisiyle saklanıyor; hedef sırayla sağ tıklanan öğe,
odaktaki öğe, sayfadaki tek yazma alanı olarak aranıyor.

"Token'ları çöz" tarafında yol çalışıyordu ama geri bildirim yanıltıcıydı: seçimde
hiç token yoksa "bu sitede kayıtlı token yok" diyordu. Artık üç durum ayrı ayrı
söyleniyor (seçim yok / seçimde token yok / haritada kayıt yok) ve bildirimler
gözden kaçmayacak kadar uzun kalıyor. Hedef bulunamadığında da artık sessiz
kalmıyor.

Her iki yol da tarayıcı testine eklendi. Gerçek bağlam menüsü Playwright'tan
tıklanamadığı için menünün gönderdiği mesajın aynısı gönderiliyor ve odak bilerek
alandan alınıyor; yani hatanın oluştuğu koşul birebir taklit ediliyor.

### Değişti: ayarlar artık panelin içinde
`chrome.action.openPopup()` içerik betiğinden gelen bir mesajda kullanıcı
etkileşimi taşımadığı için güvenilmez şekilde başarısız oluyordu. Kullanıcı
"Ayarlar"a basıyor ve hiçbir şey açılmıyordu. Bunu zorlamak yerine ayarlar
panelin içine alındı: gönderim, yapıştırma, kapsam ve maskeleme stili tek tıkla
değiştirilebiliyor, sayfadan ayrılmak gerekmiyor ve stil değişikliği "gidecek
metin" önizlemesine anında yansıyor. Değişiklik kalıcı kaydediliyor. Tam ayar
sayfası bir bağlantıyla hâlâ erişilebilir.

### Değişti: arayüzde ve belgelerde tire kullanılmıyor
Kullanıcı isteği. Panel, popup, bildirimler, araç ipuçları, README ve bu dosyadaki
bütün uzun tireler kaldırıldı; cümleler nokta, iki nokta veya parantezle yeniden
yazıldı. Bir birim testi bunu kalıcı kılıyor: kullanıcıya görünen dizelerde ya da
belgelerde uzun tire veya boşluklu kısa tire bulursa testi düşürüyor (kod
yorumları ve CSS hesapları hariç).

"Asıl kapı" ifadesi de kaldırıldı; anlaşılmayan bir jargondu. Yerine "en önemlisi"
deniyor ve "kapı" metaforu yerine baştan sona "koruma" kullanılıyor.

### Düzeltildi: iki küçük arayüz hatası
* Panel içi ayarlar açıkken toplu seçim satırı gizlenmiyordu. `hidden` özniteliği
  sınıftaki `display: flex` kuralını yenemiyor; açık bir `[hidden]` kuralı eklendi.
* Gölge DOM'daki etiketlerde `text-transform: uppercase` kaldırıldı. Türkçe büyük
  harf dönüşümü sayfanın `lang` özniteliğine bağlı olduğu için bazı sitelerde
  "MASKELEME STİLİ" yerine "MASKELEME STILI" çıkıyordu. Etiketler artık istenen
  biçimde doğrudan yazılıyor.

Birim testleri 253'ten **266**'ya, tarayıcı testi 127'den **146**'ya çıktı.

## [0.3.1] 2026-08-01

### Eklendi: panelde "gidecek metin" önizlemesi
Panel bulguları listeliyordu ama **sonucu** göstermiyordu. Kullanıcı "ne bulundu"
görüyor, "ne gidiyor" görmüyordu. Artık listenin altında katlanabilir bir blok
var ve tam olarak gönderilecek/yapıştırılacak metni gösteriyor. Bir satırın
işaretini kaldırdığın anda yeniden hesaplanıyor, yani maskeyi kaldırmanın sonucu
anında görünüyor. Bağlama göre başlık değişiyor: *Gidecek metin*,
*Yapıştırılacak metin*, *Alana yazılacak metin*.

### Düzeltildi: ayar sayfası kaydırılamıyor ve tıklanamıyordu
Panelden **Ayarlar**'a basınca açılan tam sayfa görünümde `body.full` kuralı
`overflow: hidden` içeriyordu (yuvarlak köşeleri kırpmak için). Bu sayfayı
kilitliyordu: aşağı inilemiyor, alttaki düğmelere tıklanamıyordu. Köşe
yuvarlaması artık başlık ve altlığa ayrı ayrı uygulanıyor.

İki koruma eklendi: `body.full` kuralında `overflow:hidden` olmadığı birim
testiyle, sayfanın gerçekten kaydırıldığı ve alttaki düğmenin tıklanabildiği
tarayıcı testiyle kilitlendi.

### Eklendi: sızıntı denetimi (kalıcı test)
"İçinde kişisel veri bırakma" kontrolü artık tek seferlik bir gözden geçirme
değil, testin parçası. 13 farklı veri türü (isim, TC, doğum yeri, adres, telefon,
e-posta, IBAN, kart, plaka, pasaport, vergi no, SGK, kurum) içeren bir metin
gönderilip şunlar doğrulanıyor:
* giden metinde bunların **hiçbiri** kalmıyor,
* "gidecek metin" önizlemesinde hiçbiri yok (bulgu listesi gerçek değerleri
  göstermek zorunda, inceleme listesi o; ama önizleme temiz),
* sayfa paneli okuyamıyor (kapalı shadow root, yalıtık dünya),
* kalıcı depoda (`storage.local`) kişisel veri yok; yalnızca `settings`, `stats`
  ve `extraSites` anahtarları var,
* token haritası yalnızca oturum belleğinde,
* konsola hiçbir kişisel veri basılmıyor.

## [0.3.0] 2026-08-01

perde-web deposundan ayrı, bağımsız depo olarak ilk sürüm. Bu sürümün ana
konusu **gönderim koruması**: verinin dışarı çıktığı asıl anı yakalamak.

### Eklendi: gönderim koruması

<kbd>Enter</kbd> ve tanıdığı gönder düğmeleri artık denetleniyor. Kirli bir
mesaj göndermeye çalışıldığında gönderim durur ve tek bir panelde ne
maskeleneceği gösterilir; onaylayınca maskeli gider. Üç mod: **önce sor** (varsayılan, en
güvenli), **otomatik** (hiç sormaz, maskeler ve gönderir), **kapalı**.

Neden yazma anında değil de gönderim anında? Elle yazılan veri yalnızca
gönderimden geçer ve veri tam o an dışarı çıkar. Yazarken metni yeniden yazmak
imleci kaydırır ve ProseMirror/Lexical durumunu bozar. Gönderim anında durdurmak
hem daha güvenli (denetlenmeden hiçbir şey çıkamaz) hem daha az müdahaleci.

Kullanıcının mesajını rehin almamak için tasarlandı:
* Analiz `preventDefault`'tan **önce** ve senkron çalışır. Metin temizse veya
  motor hata verirse gönderim hiç kesilmez.
* Gönderimi yeniden tetiklemek üç kademeli: gerçek gönder düğmesini bul ve tıkla,
  sonra `form.requestSubmit()`, sonra sentetik `Enter`. Hiçbiri tutmazsa maskeli
  metin alanda bekler ve "göndermek için Enter'a bas" bildirimi çıkar.
* `Shift+Enter` (yeni satır), `Alt+Enter` ve IME veya ölü tuş bileşimi
  (`isComposing`, `keyCode 229`) hiç yakalanmaz. Türkçe klavyede yazımı bozmaz.
* Kendi programatik gönderimimiz tek seferlik bir bayrakla atlanır, sonsuz döngü
  olmaz.

### Değişti: ayarlar iki ayrı korumaya bölündü

Tek `mode` alanı `pasteMode` (yapıştırma) ve `sendMode` (gönderim) olarak
ayrıldı; her ikisinin de **kapalı** seçeneği var. Popup'ta üstte bir **koruma
şeridi** hangilerinin açık olduğunu tek bakışta söylüyor ve ikisi de kapalıysa
bunu açıkça yazıyor ("hiçbir şey denetlenmiyor"). Gönderim koruması listede önce.

Eski `mode` ayarı `pasteMode`'a taşınır. Gönderim koruması yeni olduğu için eski
kurulumlarda tanımsız gelir ve **en güvenli değerle açılır**; sessizce kapalı
kalmaz, bir test bunu garanti ediyor.

### Değişti: panel gönderim diline uyarlandı

Panel üç bağlamı ayırt ediyor: yapıştırma / **gönderim** / alan kontrolü.
Gönderim modunda düğmeler "Maskele ve gönder" ve "Maskesiz gönder"; ikincisi
kırmızı çerçeveli, çünkü veri gerçekten dışarı çıkıyor ve kazara tıklanacak bir
düğme gibi görünmemeli. Uyarı metni de gönderimde "yapay zekâya ulaşır" diyor.

### Test

Birim testleri **243** (koruma modları, ayar göçü, koruma özeti, profiller,
maskeleme stilleri, token round-trip, manifest bütünlüğü). Gerçek Chromium testi
**98 kontrol**; gönderim korumasının altı yolu ayrı ayrı doğrulanıyor.

### Devralınan geçmiş

Bu eklenti perde-web deposunda `extension/` altında geliştirildi; oradaki
CHANGELOG v0.1.0 ve v0.2.0 kayıtlarını içeriyor. Geliştirme sırasında gerçek
tarayıcı testinin yakaladığı, saf mantık testleriyle bulunamayacak hatalar:

* her kaydırma açık paneli siliyordu (yapay zeka siteleri cevap akarken sürekli
  kaydırıyor, panel okunmadan kaybolurdu),
* bekleyen yazma taraması zamanlayıcısı o arada açılmış paneli yok ediyordu,
* `minLength` varsayılanı 12'ydi ve motorun yakaladığı çıplak telefonu (11
  karakter) ile kısa e-postayı (6 karakter) hiç bakmadan geçiyordu.

Ayrıca varsayılan profil yer adlarını maskelemiyordu ve adı "Güvenli"ydi. Bir
gizlilik aracında en dar ayar en güven verici adı taşımamalı; profiller
`dar ⊂ dengeli ⊂ tumu` olarak yeniden adlandırıldı, varsayılan `dengeli` oldu.
