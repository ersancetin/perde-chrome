# Perde Chrome Eklentisi

Yapay zeka sitelerine **yazdığın ve yapıştırdığın kişisel verileri, tarayıcıdan
çıkmadan** maskeler. Tespit motoru [perde-web](https://github.com/ersancetin/perde-web)
ile aynı. Hiçbir şey sunucuya gitmez, ağ isteği yok.

> **Durum:** çalışan prototip (v0.3.4). Chrome Web Store'a yüklenmedi, elle
> "paketlenmemiş öğe" olarak kurulur. Aşağıdaki **Bilinen sınırlar** bölümünü
> okumadan güvenme.

## İki koruma noktası

Verinin dışarı çıkabileceği iki an var. İkisi ayrı ayrı ayarlanır ve popup'ta
üstteki şerit hangisinin açık olduğunu tek bakışta söyler.

### 1. Gönderim koruması (en önemlisi)

<kbd>Enter</kbd>'a bastığında veya gönder düğmesine tıkladığında gönderim durur,
ne maskeleneceğini gösteren tek bir pencere açılır:

```
🔒 Perde  gönderim kontrolü                              ✕

 ❻   Adres, E-posta, IBAN +3
     Tümü maskelenecek      tümünü maskele · tümünü açık bırak

 ☑  Ada Yılmaz
    Kişi       ▬▬▬▬▭  %70
 ☑  11111111111
    TC Kimlik  ▬▬▬▭▭  %65
 ☑  örnek mahallesi, düzce
    Adres      ▬▬▬▬▭  %85
 ☑  TR00 0000 0000 0000 0000 0000 00
    IBAN       ▬▬▬▬▬ %100

 ▾ Gidecek metin
   Müvekkilim [KISI_1] (TC [TC_KIMLIK_1]), [ADRES_1] adresinde
   ikamet ediyor. IBAN [IBAN_1], tel [TELEFON_1]

 Ayarlar            Maskesiz gönder    Maskele ve gönder
```

Yukarıdaki veriler kurgusaldır.

Panel ekranın ortasında, hafif karartılmış bir arka planla açılır. Sohbet kutusu
her zaman ekranın en altında olduğu için panel eskiden alt kenara sıkışıyordu.

**Gidecek metin** bloğu son kontrolün: yapay zekâya tam olarak ne ulaşacağını
gösterir. Bir satırın işaretini kaldırdığın anda blok yeniden hesaplanır. O veri
üstü çizili görünür, kırmızı **açık gidecek** uyarısı alır ve gerçek hali
önizlemede belirir. Yani göndermeden önce hem "ne bulundu" hem "ne gidiyor"
listesini görüyorsun.

Onaylayınca maskeli hali gider.

**Neden gönderim anı?** Elle yazdığın veri yalnızca buradan geçer ve veri tam o
an gerçekten dışarı çıkar. Alternatifi, yazarken metni anında yeniden yazmaktı;
o yol imleci kaydırıyor ve ProseMirror/Lexical gibi editörlerin durumunu bozuyor.
Gönderim anında durdurmak hem daha güvenli (denetlenmeden hiçbir şey çıkamaz) hem
daha az müdahaleci (yazarken hiç karışılmaz).

Üç mod:

| Mod | Davranış |
|---|---|
| **Önce sor** *(varsayılan)* | Gönderim durur, panelde onaylarsın. En güvenli. |
| **Otomatik** | Sormadan maskeler ve gönderir. Hiç onay istemez. |
| **Kapalı** | Gönderime karışılmaz. |

**Otomatik mod**: hiç pencere görmezsin, mesaj maskeli gider, köşede kısa bir
bildirim çıkar.

Paneldeki **Ayarlar** düğmesi ayarları **panelin içinde** açar: gönderim,
yapıştırma, kapsam ve maskeleme stili. Sayfadan ayrılmak gerekmiyor ve stil
değişikliği "gidecek metin" önizlemesine anında yansıyor. Alttaki *Tüm ayarlar ve
deneme alanı* bağlantısı tam ayar sayfasını açar.

### 2. Yapıştırma koruması

`paste` olayı yakalanır, panodaki metin **sayfaya girmeden** analiz edilir.
Kişisel veri varsa yapıştırma durur ve aynı panel açılır. Modlar: **Önce sor**
(varsayılan) · **Sessiz** (sormadan maskeler, "geri al" çıkar) · **Kapalı**.

### Ayrıca

* **Yazarken rozet.** Elle yazdığın metni arka planda tarar (600 ms gecikmeyle)
  ve alanın yanında `⬤ 2 Kişi, IBAN` gibi bir rozet gösterir. Metne dokunmaz.
  Tıklayınca panel açılır.
* **Sağ tık menüsü.** Bir alana sağ tıklayıp *Perde: bu alanı maskele*, ya da
  seçili metne sağ tıklayıp *Perde: token'ları çöz*. Aynı işler
  <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd> ve
  <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>D</kbd> kısayollarıyla da yapılır.
* **Cevabı geri çözme.** Varsayılan stil geri çevrilebilir token üretir
  (`[KISI_1]`). Yapay zekânın cevabını seçip
  <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>D</kbd> dersen gerçek değerlere döner.
  Veri dışarı çıkmaz ama cevap okunur kalır.
* **"Dene" alanı.** Popup'ta metni yaz (ya da *Örnek metin doldur*). Mevcut
  ayarlarla neyin yakalandığını, maskeli halini ve daha geniş bir profilin ne
  ekleyeceğini gösterir. "Neden maskelemedi?" sorusunun cevabı burada.

## Kurulum

```bash
git clone https://github.com/ersancetin/perde-chrome
```

Chrome'da: `chrome://extensions` → **Geliştirici modu** aç → **Paketlenmemiş öğe
yükle** → bu klasörü seç. `engine/` ve `icons/` depoda hazır, build adımı
gerekmez.

## Ayarlar

| Ayar | Seçenekler | Varsayılan |
|---|---|---|
| **Gönderirken** | Önce sor · Otomatik · Kapalı | Önce sor |
| **Yapıştırınca** | Önce sor · Sessiz · Kapalı | Önce sor |
| **Kapsam** | Dar · Dengeli · Tümü | Dengeli |
| **Maskeleme stili** | `[KISI_1]` · `<Kişi>` · `****` | `[KISI_1]` |
| **Yazarken de uyar** | açık / kapalı | açık |
| **Site** | site site açılıp kapatılabilir | hepsi açık |

### Kapsam profilleri

Kapsamı **artan** sırada: `dar ⊂ dengeli ⊂ tumu`. Profil adı kapsamı dürüst
anlatır; bir gizlilik aracında isim, korumayı olduğundan geniş göstermemeli.

* **Dar** (40 tür). Yalnızca biçiminden tanınan kesin kimliklendiriciler: TC,
  IBAN, telefon, e-posta, kart, pasaport, plaka, IP. **İsim, yer adı ve kurum
  maskelenmez.**
* **Dengeli** (89 tür, *varsayılan*). Dar profildeki her şey, ayrıca kişi adı,
  kurum, **yer adı, adres**, doğum yeri, sağlık/KVKK verileri, dosya ve mahkeme
  bilgileri.
* **Tümü** (102 tür). Hepsi: URL, tarih, saat, tutar, meslek, yaş dahil. En
  kapsamlı ama en çok yanlış alarm veren seçenek.

Dengeli profilin dışarıda bıraktığı iki grup:
`URL`/`DOMAIN`/`DATE_TIME`/`TIME` (genel metinde sürekli tetiklenir, tek başına
kimseyi işaret etmez) ve zayıf niteleyiciler `AGE`/`GENDER`/`OCCUPATION`/
`MARITAL_STATUS`/`MONETARY_AMOUNT`/`LEGAL_CITATION`.

## Hangi sitelerde çalışır

`chatgpt.com`, `chat.openai.com`, `claude.ai`, `gemini.google.com`,
`aistudio.google.com`, `copilot.microsoft.com`, `perplexity.ai`, `grok.com`,
`chat.mistral.ai`, `chat.deepseek.com`, `huggingface.co/chat`.

Bilerek `<all_urls>` istenmiyor. Sebebi sadece mağaza incelemesi değil: bir
kullanıcının kendi bankasında veya UYAP'ta yazdığı veriyi maskelemek anlamsız,
çünkü veri zaten ait olduğu yere gidiyor. Eklentinin tezi şu: veriyi **üçüncü
taraf bir yapay zekâya** taşırken koru.

Başka site eklemek istersen izin çalışma anında istenir ve content script o
origin için dinamik kaydedilir (`chrome.storage.local` → `extraSites`).

## Gizlilik

* Bütün analiz content script içinde, yerelde çalışır. **Ağ isteği yok.**
* Token → gerçek değer haritası `chrome.storage.session` içinde tutulur:
  **yalnızca bellekte**, diske yazılmaz, tarayıcı kapanınca silinir, popup'tan
  temizlenebilir.
* Sayaç yalnızca *kaç veri maskelendi* toplamını tutar. İçerik saklanmaz.
* Şifre alanlarına (`input[type=password]`) hiç dokunulmaz.
* Panel **kapalı** shadow root içinde. Sayfa, panelde görünen kişisel veriyi
  okuyamaz; bir test bunu doğruluyor.
* Kalıcı depoda (`chrome.storage.local`) yalnızca ayarlar ve sayaç var. Bir test
  orada kişisel veri olmadığını denetliyor.
* **Tek istisna:** çözülmüş metin panelindeki *Kopyala* düğmesi gerçek değerleri
  panoya yazar. Bunu sen istiyorsun ve gereklidir, ama pano başka uygulamalara
  açıktır; ortak bilgisayarda dikkat.

## Bilinen sınırlar

* **Tespit eksik kalabilir.** Motor kural tabanlı. perde-web'in bağımsız holdout
  setinde maskeleme kapsama recall'ı %99.5, ama o set sentetik Türkçe hukuk
  belgelerinden oluşuyor. Serbest sohbet, İngilizce içerik ve alışılmadık
  biçimler daha zayıf. **Kaçan bir kimliklendirici yine sızar**, panel listesini
  kendin de gözden geçir.
* **Maskelemek anonimleştirmek değildir.** İsimler maskeli olsa bile olayın
  anlatısı kişiyi tanınabilir kılabilir. Bu araç KVKK uyumluluğu garanti etmez.
* **Olay yakalama `window` üzerinde ve capture fazında, content script
  `document_start` ile yükleniyor.** ChatGPT gibi editörler Enter'ı
  `window` + capture fazında yakalayıp `stopImmediatePropagation` çağırıyor;
  dinleyici `document` üzerinde olduğunda sıra hiç gelmiyor ve mesaj
  maskelenmeden gidiyor. Aynı hedef ve fazda sıralama kayıt sırasına göre
  olduğu için sayfanın kendi betiğinden önce kaydolmak gerekiyor.
* **Gönderim koruması Enter ve tanıdığı gönder düğmelerini kapsar.** Düğme
  eşleştirmesi `data-testid`, `aria-label` ve `type=submit` kalıplarına bakar;
  tanımadığı bir düğmeye karışmaz. Bir site arayüzünü değiştirirse o yol
  atlanabilir, bu yüzden Enter yolu birincil.
* **Gönderim yeniden tetiklenemezse mesaj gitmez, kaybolmaz.** Maskeli metin
  alanda hazır bekler ve "göndermek için Enter'a bas" bildirimi çıkar.
  Kullanıcının mesajını asla rehin almıyoruz: analiz `preventDefault`'tan önce
  çalışır, metin temizse veya motor hata verirse gönderim hiç kesilmez.
* **Zengin metin kaybolur.** Yapıştırma `text/plain` olarak yeniden yazıldığı
  için biçimlendirme düşer.
* **Metin yazma yöntemi kırılgan.** `document.execCommand('insertText')`
  kullanılıyor. Deprecated ama React/ProseMirror/Lexical'ın duyduğu input
  olaylarını doğru üreten tek güvenilir yol. Native setter ve `InputEvent`
  yedeği var, yine de bir editör güncellemesi bunu bozabilir.
* **Sürükle bırak yakalanmıyor.** Yalnızca `paste` denetlenir, `drop` denetlenmez.
* **Yalnızca üst çerçeve.** `all_frames: false`, iframe içindeki editörler
  kapsam dışı.
* **Dosya yükleme kapsam dışı.** Siteye dosya olarak eklenen belge denetlenmez;
  onun için [perde-web](https://github.com/ersancetin/perde-web) kullan.
* Sessiz moddaki **geri al**, alanın tamamını yeniden yazarak çalışır. Çok büyük
  metinlerde editörün geri alma geçmişini bozabilir.
* Panel konumu açıldığı anda sabitlenir. Sayfa kaydırılırsa panel yerinde kalır
  (bilerek: akan bir sohbette panelin kaybolmaması daha önemli). Yalnızca alana
  yapışık rozet kaydırmada kapanır.
* Panel açıkken arka plandaki karartma sayfa tıklamalarını engeller. Bu bilinçli:
  panel bir karar bekliyor ve o sırada sitenin gönder düğmesine kazara basılmasın.
  Karartmaya tıklamak ya da <kbd>Esc</kbd> paneli kapatır; metin alanda kalır.

## Mimari

```
manifest.json          MV3, sabit yapay zeka sitesi allowlist'i
src/policy.js          Saf karar mantığı: profiller, koruma modları, ayar göçü,
                       maskeleme (DOM'suz, birim testli)
src/ui.js              Panel, rozet, bildirim. Kapalı shadow DOM içinde yalıtılmış
src/content.js         Gönderim koruması, yapıştırma koruması, yazarken tarama
src/background.js      Service worker: token haritası, menü, kısayol, rozet
src/popup.html/.js     Ayarlar ve "Dene" alanı
engine/                perde-web'den kopyalanan motor (COMMIT'Lİ, bkz. VERSION)
icons/                 PNG ikonlar (commit'li)
tools/sync-engine.js   Motoru perde-web'den günceller
tools/make-icons.js    Favicon SVG'sinden PNG üretir
tools/e2e.js           Gerçek Chromium'da DOM testi (playwright gerektirir)
test.js                Birim testleri
```

Panel **kapalı** (`mode: 'closed'`) shadow root içinde. Content script'ler yalıtık
dünyada çalıştığı için sayfa `attachShadow`'u ele geçiremiyor; kapalı root,
sayfanın panelde görünen kişisel veriyi okumasını gerçekten engelliyor.

### Motor neden kopyalanıyor?

Bu depo bağımsız kurulabilmeli, o yüzden `engine/` commit'li. Bedeli: motor
iyileştirmeleri perde-web'de yapılır, buraya elle taşınır.

```bash
git clone https://github.com/ersancetin/perde-web ../perde-web
npm run sync-engine     # ya da PERDE_WEB=/yol/perde-web npm run sync-engine
npm test
```

`engine/VERSION` hangi perde-web commit'inden geldiğini kaydeder.

## Test

```bash
npm test
```

285 birim testi: profiller, koruma modları, ayar göçü, maskeleme stilleri, token
round-trip, manifest ve popup bütünlüğü, arayüz metinlerinde tire olmadığı.

DOM katmanı için gerçek tarayıcı testi (playwright gerektirir, `npm test`'in
parçası değil):

```bash
npm i -D playwright && npx playwright install chromium
npm run e2e                            # başsız: xvfb-run -a node tools/e2e.js
```

162 kontrol: gönderim korumasının altı yolu (temiz mesaj geçer, kirli mesaj
durur, maskeli gider, maskesiz gönder, Shift+Enter karışmaz, gönder düğmesi,
otomatik mod, kapalı mod), gidecek metin önizlemesinin canlılığı, yapıştırma
koruması, contenteditable, şifre alanı, üç maskeleme stili, site ve ana şalter,
yazarken rozet, token round-trip, sağ tık menüsünün iki komutu, panel içi
ayarlar, popup "Dene" alanı, ayar sayfasının kaydırılabilirliği, panelin ekranda
ortalanmış ve alt kenara sıkışmamış olması, **olayı tüketen editörde** (ChatGPT
davranışı) gönderimin yine kesilmesi.

Ayrı bir **sızıntı denetimi** bölümü var. 13 farklı kişisel veri türü içeren bir
metin gönderilir ve şunlar tek tek doğrulanır: giden metinde hiçbiri kalmamış,
önizleme bloğunda hiçbiri yok, sayfa paneli okuyamıyor, kalıcı depoda veri yok
(yalnızca ayar ve sayaç), token haritası oturum belleğinde, konsola hiçbir şey
basılmamış.

Eklentinin en kırılgan yeri burası ve bu testler geliştirme sırasında beş gerçek
hata yakaladı. Hiçbiri saf mantık testleriyle bulunamazdı; ayrıntılar
[CHANGELOG.md](CHANGELOG.md) içinde.

## Lisans

MIT, bkz. [LICENSE](LICENSE).
