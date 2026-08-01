# Perde — Chrome eklentisi

Yapay zeka sitelerine **yazdığın ve yapıştırdığın kişisel verileri, tarayıcıdan
çıkmadan** maskeler. Tespit motoru [perde-web](https://github.com/ersancetin/perde-web)
ile aynı; hiçbir şey sunucuya gitmez, ağ isteği yok.

> **Durum:** çalışan prototip (v0.3.2). Chrome Web Store'a yüklenmedi, elle
> "paketlenmemiş öğe" olarak kurulur. Aşağıdaki **Bilinen sınırlar** bölümünü
> okumadan güvenme.

## İki koruma kapısı

Verinin dışarı çıkabileceği iki an var. İkisi ayrı ayrı ayarlanır ve popup'ta
üstteki şerit hangisinin açık olduğunu tek bakışta söyler.

### 1. Gönderim kapısı — asıl kapı

<kbd>Enter</kbd>'a bastığında veya gönder düğmesine tıkladığında gönderim durur,
ne maskeleneceğini gösteren tek bir pencere açılır:

```
Perde — gönderim kontrolü
❻  Adres, E-posta, IBAN +3
    Tümü maskelenecek        tümünü maskele · tümünü açık bırak

☑ Ersan Çetin                  Kişi      ▬▬▬▬▭  %70
☑ 12345678901                  TC Kimlik ▬▬▬▭▭  %65
☑ cumayeri mahallesi, düzce    Adres     ▬▬▬▬▭  %85
☑ TR3300061005197864578413 26  IBAN      ▬▬▬▬▬ %100

▾ GİDECEK METİN
  Müvekkilim [KISI_1] (TC [TC_KIMLIK_1]), [ADRES_1] adresinde
  ikamet ediyor. IBAN [IBAN_1], tel [TELEFON_1]

[Ayarlar]           [Maskesiz gönder]  [Maskele ve gönder]
```

**Gidecek metin** bloğu son kontrolün: yapay zekâya tam olarak ne ulaşacağını
gösterir. Bir satırın işaretini kaldırdığın anda blok yeniden hesaplanır — o veri
üstü çizili görünür, kırmızı **açık gidecek** uyarısı alır ve gerçek hali
önizlemede belirir. Yani göndermeden önce hem "ne bulundu" hem "ne gidiyor"
listesini görüyorsun.

Onaylayınca maskeli hali gider.

**Neden gönderim anı:** elle yazdığın veri yalnızca buradan geçer ve veri tam o
an gerçekten dışarı çıkar. Alternatif — yazarken metni anında yeniden yazmak —
imleci kaydırır ve ProseMirror/Lexical gibi editörlerin durumunu bozar. Gönderim
kapısı hem daha güvenli (hiçbir şey kapıdan geçmeden çıkamaz) hem daha az
müdahaleci (yazarken hiç karışılmaz).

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

### 2. Yapıştırma kapısı

`paste` olayı yakalanır, panodaki metin **sayfaya girmeden** analiz edilir.
Kişisel veri varsa yapıştırma durur ve aynı panel açılır. Modlar: **Önce sor**
(varsayılan) · **Sessiz** (sormadan maskeler, "geri al" çıkar) · **Kapalı**.

### Ayrıca

- **Yazarken rozet.** Elle yazdığın metni arka planda tarar (600 ms gecikmeyle)
  ve alanın yanında `⬤ 2 Kişi, IBAN` gibi bir rozet gösterir. Metne dokunmaz;
  tıklayınca panel açılır.
- **Sağ tık menüsü.** Bir alana sağ tıklayıp *Perde: bu alanı maskele*, ya da
  seçili metne sağ tıklayıp *Perde: token'ları çöz*. Aynı işler
  <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd> ve
  <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>D</kbd> kısayollarıyla da yapılır.
- **Cevabı geri çözme.** Varsayılan stil geri çevrilebilir token üretir
  (`[KISI_1]`). Yapay zekânın cevabını seçip
  <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>D</kbd> dersen gerçek değerlere döner.
  Veri dışarı çıkmaz ama cevap okunur kalır.
- **"Dene" alanı.** Popup'ta metni yaz (ya da *Örnek metin doldur*) — mevcut
  ayarlarla neyin yakalandığını, maskeli halini ve daha geniş bir profilin ne
  ekleyeceğini gösterir. "Neden maskelemedi?" sorusunun cevabı burada.

## Kurulum

```bash
git clone https://github.com/ersancetin/perde-chrome
cd perde-chrome
npm run icons          # ikonlar depoda var; yalnızca yeniden üretmek istersen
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
anlatır — bir gizlilik aracında isim, korumayı olduğundan geniş göstermemeli.

- **Dar** (40 tür) — yalnızca biçiminden tanınan kesin kimliklendiriciler: TC,
  IBAN, telefon, e-posta, kart, pasaport, plaka, IP. **İsim, yer adı ve kurum
  maskelenmez.**
- **Dengeli** (89 tür, *varsayılan*) — Dar + kişi adı, kurum, **yer adı, adres**,
  doğum yeri, sağlık/KVKK verileri, dosya ve mahkeme bilgileri.
- **Tümü** (102 tür) — hepsi: URL, tarih, saat, tutar, meslek, yaş dahil. En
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
kullanıcının kendi bankasında veya UYAP'ta yazdığı veriyi maskelemek anlamsız
(veri zaten ait olduğu yere gidiyor). Eklentinin tezi "veriyi **üçüncü taraf bir
yapay zekâya** taşırken koru".

Başka site eklemek istersen izin çalışma anında istenir ve content script o
origin için dinamik kaydedilir (`chrome.storage.local` → `extraSites`).

## Gizlilik

- Bütün analiz content script içinde, yerelde çalışır. **Ağ isteği yok.**
- Token → gerçek değer haritası `chrome.storage.session` içinde: **yalnızca
  bellekte**, diske yazılmaz, tarayıcı kapanınca silinir, popup'tan
  temizlenebilir.
- Sayaç yalnızca *kaç veri maskelendi* toplamını tutar; içerik saklanmaz.
- Şifre alanlarına (`input[type=password]`) hiç dokunulmaz.
- Panel **kapalı** shadow root içinde; sayfa panelde görünen kişisel veriyi
  okuyamaz. Bir test bunu doğruluyor.
- Kalıcı depoda (`chrome.storage.local`) yalnızca ayarlar ve sayaç var — bir test
  orada kişisel veri olmadığını denetliyor.
- **Tek istisna:** çözülmüş metin panelindeki *Kopyala* düğmesi gerçek değerleri
  panoya yazar. Bunu sen istiyorsun ve gereklidir, ama pano başka uygulamalara
  açıktır — ortak bilgisayarda dikkat.

## Bilinen sınırlar

- **Tespit eksik kalabilir.** Motor kural tabanlı. perde-web'in bağımsız
  holdout setinde maskeleme-kapsama recall'ı %99.5 ama o set sentetik Türkçe
  hukuk belgelerinden oluşuyor; serbest sohbet, İngilizce içerik ve alışılmadık
  biçimler daha zayıf. **Kaçan bir kimliklendirici yine sızar** — panel listesini
  kendin de gözden geçir.
- **Maskelemek anonimleştirmek değildir.** İsimler maskeli olsa bile olayın
  anlatısı kişiyi tanınabilir kılabilir. Bu araç KVKK uyumluluğu garanti etmez.
- **Gönderim kapısı Enter ve tanıdığı gönder düğmelerini kapsar.** Düğme
  eşleştirmesi `data-testid` / `aria-label` / `type=submit` kalıplarına bakar;
  tanımadığı bir düğmeye karışmaz. Bir site arayüzünü değiştirirse o yol
  atlanabilir — bu yüzden Enter yolu birincil.
- **Gönderim yeniden tetiklenemezse mesaj gitmez, kaybolmaz.** Maskeli metin
  alanda hazır bekler ve "göndermek için Enter'a bas" bildirimi çıkar. Kullanıcının
  mesajını asla rehin almıyoruz: analiz `preventDefault`'tan önce çalışır, metin
  temizse veya motor hata verirse gönderim hiç kesilmez.
- **Zengin metin kaybolur.** Yapıştırma `text/plain` olarak yeniden yazıldığı
  için biçimlendirme düşer.
- **Metin yazma yöntemi kırılgan.** `document.execCommand('insertText')`
  kullanılıyor; deprecated ama React/ProseMirror/Lexical'ın duyduğu input
  olaylarını doğru üreten tek güvenilir yol. Native setter + `InputEvent` yedeği
  var, yine de bir editör güncellemesi bunu bozabilir.
- **Sürükle-bırak yakalanmıyor.** Yalnızca `paste`; `drop` denetlenmiyor.
- **Yalnızca üst çerçeve.** `all_frames: false` — iframe içindeki editörler
  kapsam dışı.
- **Dosya yükleme kapsam dışı.** Siteye dosya olarak eklenen belge denetlenmez;
  onun için [perde-web](https://github.com/ersancetin/perde-web) kullan.

## Mimari

```
manifest.json          MV3; sabit YZ sitesi allowlist'i
src/policy.js          Saf karar mantığı — profiller, kapı modları, ayar göçü,
                       maskeleme (DOM'suz, birim testli)
src/ui.js              Panel/rozet/bildirim — kapalı shadow DOM içinde yalıtılmış
src/content.js         Gönderim kapısı, yapıştırma kapısı, yazarken tarama
src/background.js      Service worker: token haritası, menü, kısayol, rozet
src/popup.html/.js     Ayarlar + "Dene" alanı
engine/                perde-web'den kopyalanan motor (COMMIT'Lİ, bkz. VERSION)
icons/                 PNG ikonlar (commit'li)
tools/sync-engine.js   Motoru perde-web'den günceller
tools/make-icons.js    Favicon SVG'sinden PNG üretir
tools/e2e.js           Gerçek Chromium'da DOM testi (playwright gerektirir)
test.js                Birim testleri
```

Panel **kapalı** (`mode: 'closed'`) shadow root içinde. Content script'ler yalıtık
dünyada çalıştığı için sayfa `attachShadow`'u ele geçiremiyor; kapalı root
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
npm test        # 266 birim testi (profiller, koruma modları, ayar göçü, maskeleme
                # stilleri, token round-trip, manifest/popup bütünlüğü, arayüz
                # metinlerinde tire olmadığı)
```

DOM katmanı için gerçek tarayıcı testi (playwright gerektirir, `npm test`'in
parçası değil):

```bash
npm i -D playwright && npx playwright install chromium
npm run e2e                            # başsız: xvfb-run -a node tools/e2e.js
```

146 kontrol: gönderim korumasının altı yolu (temiz mesaj geçer, kirli mesaj durur,
maskeli gider, maskesiz gönder, Shift+Enter karışmaz, gönder düğmesi, otomatik
mod, kapalı mod), gidecek-metin önizlemesinin canlılığı, yapıştırma kapısı,
contenteditable, şifre alanı, üç maskeleme stili, site/ana şalter, yazarken rozet,
token round-trip, sağ tık menüsünün iki komutu, panel içi ayarlar, popup "Dene"
alanı ve ayar sayfasının kaydırılabilirliği.

Ayrı bir **sızıntı denetimi** bölümü var: 13 farklı kişisel veri türü içeren bir
metin gönderilir ve şunlar tek tek doğrulanır — giden metinde hiçbiri kalmamış,
önizleme bloğunda hiçbiri yok, sayfa paneli okuyamıyor, kalıcı depoda veri yok
(yalnızca ayar + sayaç), token haritası oturum belleğinde, konsola hiçbir şey
basılmamış.

Eklentinin en kırılgan yeri burası ve bu testler geliştirme sırasında beş gerçek
hata yakaladı — hiçbiri saf mantık testleriyle bulunamazdı (bkz. CHANGELOG).

## Lisans

MIT — bkz. [LICENSE](LICENSE).
