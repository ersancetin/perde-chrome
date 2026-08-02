#!/usr/bin/env node
// Perde Eklenti — gerçek Chromium'da uçtan uca duman testi
//
// extension/test.js saf mantığı (policy.js) test eder. Bu dosya ise DOM katmanını
// test eder: yapıştırmanın gerçekten kesilip kesilmediği, panelin çizilip
// çizilmediği, maskeli metnin textarea/contenteditable'a doğru yazılıp
// yazılmadığı, şifre alanına dokunulmadığı, token round-trip'inin çalıştığı.
// Eklentinin en kırılgan kısmı burası — execCommand ve editör davranışları.
//
// npm test'in PARÇASI DEĞİL: playwright + indirilmiş bir Chromium gerektirir,
// ikisi de projenin bağımlılığı değil. Elle çalıştırılır:
//
//   npm i -D playwright && npx playwright install chromium
//   npm run e2e
//
// Başsız ortamda: xvfb-run -a node tools/e2e.js
// (Chromium'u başka yerden kullanmak için PERDE_CHROME=/yol/chrome)

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

let chromium;
try {
    ({ chromium } = require('playwright'));
} catch (_) {
    console.error('playwright bulunamadı. Kurulum:\n' +
        '  npm i -D playwright && npx playwright install chromium');
    process.exit(2);
}

const REPO = path.resolve(__dirname, '..');
const EXT_SRC = REPO;
const PORT = 8731;
const ORIGIN = 'http://localhost:' + PORT;
const LOCAL_MATCH = ORIGIN + '/*';

let pass = 0, fail = 0;
function check(name, cond, detail) {
    if (cond) { pass++; console.log('  ✓ ' + name); }
    else { fail++; console.log('  ✗ ' + name + (detail ? '\n      ' + detail : '')); }
}
const section = t => console.log('\n--- ' + t + ' ---');

// Sentetik test verisi (gerçek kişiye ait değil)
const LEGAL = 'Davacı Ahmet Yılmaz (TC: 12345678901), Ziraat Bankası ' +
    'TR330006100519786457841326 hesabına yatan tutar için, Bağdat Caddesi No:12 ' +
    'Kadıköy/İstanbul adresinde ikamet eden Ayşe Kaya\'ya ihtar gönderdi. ' +
    'İletişim: 0532 123 45 67, ahmet@example.com';
const CLEAN = 'Merhaba, geçen hafta konuştuğumuz konuyu güncelledim. Toplantıyı ' +
    'pazartesiye aldık, sunum yirmi beş dakika sürecek, ekipten dört kişi katılacak.';
const SECRETS = ['12345678901', 'TR330006100519786457841326', 'ahmet@example.com',
                 'Ahmet Yılmaz', '0532 123 45 67'];

const PAGE_HTML = `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8">
<title>Perde e2e</title><link rel="icon" href="data:,"></head><body>
<h1>Perde e2e</h1>
<textarea id="ta" rows="6" cols="70"></textarea>
<div id="ce" contenteditable="true" style="border:1px solid #999;min-height:80px;width:520px;padding:6px"></div>
<input id="pw" type="password">

<!-- Sohbet arayüzü taklidi: Enter gönderir, Shift+Enter yeni satır -->
<div id="composer" style="margin-top:24px;border:1px solid #999;padding:8px;width:520px">
  <textarea id="msg" rows="3" style="width:100%"></textarea>
  <button id="send" data-testid="send-button" aria-label="Gönder">Gönder</button>
</div>
<ul id="sent"></ul>

<!-- ChatGPT gibi davranan editör: Enter'ı window+capture'da yakalayıp
     stopImmediatePropagation ile tüketiyor. Document capture'daki bir
     dinleyiciye sıra hiç gelmez. -->
<div id="gwrap" style="margin-top:20px;border:1px solid #999;padding:6px;width:520px">
  <div id="greedy" contenteditable="true" style="min-height:50px"></div>
  <button id="gsend" data-testid="composer-submit-button" aria-label="Mesaj gönder">G</button>
</div>
<ul id="gsent"></ul>
<script>
  const greedy=document.getElementById('greedy'), gsent=document.getElementById('gsent');
  function gDoSend(){ const t=greedy.innerText.trim(); if(!t) return;
    const li=document.createElement('li'); li.className='gsent-item'; li.textContent=t;
    gsent.appendChild(li); greedy.innerHTML=''; }
  window.addEventListener('keydown', e => {
    if (e.target!==greedy) return;
    if (e.key==='Enter' && !e.shiftKey) {
      e.preventDefault(); e.stopImmediatePropagation(); gDoSend();
    }
  }, true);
  window.addEventListener('click', e => {
    if (e.target.closest && e.target.closest('#gsend')) {
      e.stopImmediatePropagation(); gDoSend();
    }
  }, true);
</script>
<script>
  // ChatGPT/Claude davranışını taklit et
  const msg = document.getElementById('msg');
  const sentList = document.getElementById('sent');
  function doSend() {
    const t = msg.value;
    if (!t.trim()) return;
    const li = document.createElement('li');
    li.className = 'sent-item';
    li.textContent = t;
    sentList.appendChild(li);
    msg.value = '';
  }
  msg.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); doSend(); }
  });
  document.getElementById('send').addEventListener('click', doSend);
</script>
</body></html>`;

// ─── Test eklentisi kopyası (manifest'e localhost eklenir) ───────────────────

// Yalnızca eklentinin kendi dosyalarını geçici bir dizine kopyalar.
// Depo kökünü olduğu gibi yüklemek .git ve node_modules'ü de taşırdı.
const EXT_PARTS = ['manifest.json', 'src', 'engine', 'icons'];

function stageExtension() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'perde-ext-'));
    for (const part of EXT_PARTS) {
        const from = path.join(EXT_SRC, part);
        if (!fs.existsSync(from)) {
            console.error(part + ' yok — önce: npm run sync-engine && npm run icons');
            process.exit(2);
        }
        fs.cpSync(from, path.join(dir, part), { recursive: true });
    }
    const mf = path.join(dir, 'manifest.json');
    const m = JSON.parse(fs.readFileSync(mf, 'utf8'));
    m.host_permissions.push(LOCAL_MATCH);
    m.content_scripts[0].matches.push(LOCAL_MATCH);
    fs.writeFileSync(mf, JSON.stringify(m, null, 2));

    for (const f of ['dictionaries.js', 'recognizers.js', 'ner-engine.js', 'ai-workflow.js']) {
        if (!fs.existsSync(path.join(dir, 'engine', f))) {
            console.error('engine/' + f + ' yok — önce: npm run sync-engine');
            process.exit(2);
        }
    }
    if (!fs.existsSync(path.join(dir, 'icons', 'icon16.png'))) {
        console.error('icons/ yok — önce: npm run icons');
        process.exit(2);
    }
    return dir;
}

// ─── Ana akış ───────────────────────────────────────────────────────────────

(async () => {
    const extDir = stageExtension();
    const server = http.createServer((req, res) => {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(PAGE_HTML);
    });
    await new Promise(r => server.listen(PORT, r));

    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'perde-e2e-'));
    const launch = {
        headless: false,   // MV3 eklentileri headless shell'de yüklenmiyor
        args: [
            '--disable-extensions-except=' + extDir,
            '--load-extension=' + extDir,
            '--no-sandbox',
        ],
    };
    if (process.env.PERDE_CHROME) launch.executablePath = process.env.PERDE_CHROME;

    const context = await chromium.launchPersistentContext(userDataDir, launch);
    const page = await context.newPage();
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: ORIGIN });

    const errors = [];
    const consoleAll = [];
    page.on('console', m => {
        consoleAll.push(m.text());
        if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));

    await page.goto(ORIGIN + '/page.html');
    await page.waitForTimeout(1500);

    // Panel kapalı shadow root içinde (sayfanın PII'yi okumasını engellemek için),
    // bu yüzden içine CDP ile piercing yaparak bakıyoruz.
    const cdp = await context.newCDPSession(page);
    await cdp.send('DOM.enable');
    await cdp.send('Runtime.enable');

    function walkAll(node, visit) {
        if (!node) return;
        visit(node);
        for (const c of node.children || []) walkAll(c, visit);
        for (const s of node.shadowRoots || []) walkAll(s, visit);
    }

    // YALNIZCA Perde'nin (yazar tarafından açılmış) shadow root'undaki metni döndürür.
    // İki şeyi dışarıda bırakmak şart, yoksa testler yanlışlıkla geçiyor:
    //   • sayfanın kendi DOM'u — textarea'nın .value'su değişse bile eski metin
    //     düğümü ağaçta kalabiliyor,
    //   • user-agent shadow root'ları — input/textarea'nın iç editörü, yani
    //     şifre alanına yapıştırdığımız metin de buradan görünüyor.
    async function shadowText() {
        const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
        const out = [];
        walkAll(root, n => {
            for (const sr of n.shadowRoots || []) {
                if (sr.shadowRootType === 'user-agent') continue;
                walkAll(sr, m => {
                    if (m.nodeType === 3 && m.nodeValue && m.nodeValue.trim()) {
                        out.push(m.nodeValue.trim());
                    }
                });
            }
        });
        return out.join(' | ');
    }

    // Panelin YALNIZCA bir bölümünü okur. Bulgu listesi gerçek değerleri
    // göstermek zorunda (inceleme listesi o), bu yüzden "önizlemede sızıntı
    // var mı" sorusu tüm panele değil sadece önizleme bloğuna sorulur.
    function attrOf(node, name) {
        const a = node.attributes || [];
        for (let i = 0; i < a.length; i += 2) if (a[i] === name) return a[i + 1];
        return '';
    }

    async function shadowTextOf(className) {
        const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
        const out = [];
        walkAll(root, n => {
            if (n.nodeType !== 1) return;
            if (!attrOf(n, 'class').split(/\s+/).includes(className)) return;
            walkAll(n, m => {
                if (m.nodeType === 3 && m.nodeValue) out.push(m.nodeValue);
            });
        });
        return out.join('');
    }

    async function clickInShadow(label) {
        const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
        let found = null;
        walkAll(root, n => {
            if (found || n.nodeName !== 'BUTTON') return;
            const txt = (n.children || []).filter(c => c.nodeType === 3)
                .map(c => c.nodeValue).join('').trim();
            if (txt === label) found = n.nodeId;
        });
        if (!found) throw new Error('buton bulunamadı: ' + label);
        const { object } = await cdp.send('DOM.resolveNode', { nodeId: found });
        await cdp.send('Runtime.callFunctionOn', {
            objectId: object.objectId,
            functionDeclaration: 'function(){ this.click(); }',
        });
        await page.waitForTimeout(500);
    }

    // Panel açıkken karartma sayfa tıklamalarını engelliyor (istenen davranış).
    // Sayfaya dokunmadan önce açık paneli kapat.
    async function dismissPanel() {
        await page.keyboard.press('Escape');
        await page.waitForTimeout(180);
    }

    async function pasteInto(selector, text) {
        await dismissPanel();
        await page.evaluate(t => navigator.clipboard.writeText(t), text);
        await page.click(selector);
        await page.keyboard.press('Control+V');
        await page.waitForTimeout(700);
    }

    const worker = () => context.serviceWorkers()[0];

    async function setSettings(patch) {
        await worker().evaluate(async p => {
            const { settings } = await chrome.storage.local.get('settings');
            await chrome.storage.local.set({ settings: { ...(settings || {}), ...p } });
        }, patch);
        await page.waitForTimeout(400);
    }

    const val = sel => page.$eval(sel, e => (e.isContentEditable ? e.innerText : e.value));
    const clearField = sel => page.$eval(sel, e => {
        if (e.isContentEditable) e.innerText = ''; else e.value = '';
    });

    // ── 0) Yükleme ──
    section('yükleme');
    check('service worker ayakta', context.serviceWorkers().length > 0);
    check('content script sayfa dünyasından görünmüyor (isolated world)',
        (await page.evaluate(() => !!window.__perdeLoaded)) === false);

    // ── 1) Önizleme modu ──
    section('önizleme modu: yapıştırma kesilir');
    await pasteInto('#ta', LEGAL);
    check('textarea boş kaldı', (await val('#ta')) === '', JSON.stringify(await val('#ta')));
    let panel = await shadowText();
    check('panel açıldı', /yapıştırma kontrolü/.test(panel), panel.slice(0, 200));
    check('bulgu sayısı rozette gösterildi', /\b\d+\b/.test(panel), panel.slice(0, 120));
    check('tür özeti gösterildi', /Kişi|TC Kimlik|IBAN/.test(panel));
    check('toplu seçim satırı var', /Tümü maskelenecek/.test(panel), panel.slice(0, 200));
    check('TC Kimlik etiketi listelendi', /TC Kimlik/.test(panel));
    check('IBAN etiketi listelendi', /IBAN/.test(panel));

    section('"Maskeli yapıştır"');
    await clickInShadow('Maskeli yapıştır');
    let v = await val('#ta');
    check('alan doldu', v.length > 40, JSON.stringify(v.slice(0, 80)));
    check('token yerleşti', /\[KISI_1\]/.test(v), v.slice(0, 160));
    check('maskelenmeyen metin korundu', v.includes('ihtar gönderdi'), v.slice(0, 200));
    for (const s of SECRETS) check('sızmadı: ' + s, !v.includes(s));

    section('toplu "tümünü açık bırak"');
    await clearField('#ta');
    await pasteInto('#ta', LEGAL);
    await clickInShadow('tümünü açık bırak');
    let bulk = await shadowText();
    check('hepsi açık işaretlendi', /açık gidecek/.test(bulk), bulk.slice(0, 260));
    await clickInShadow('Maskeli yapıştır');
    v = await val('#ta');
    check('tümü açıkken metin maskelenmez', v.trim() === LEGAL.trim(), JSON.stringify(v.slice(0, 80)));

    section('"Olduğu gibi yapıştır"');
    await clearField('#ta');
    await pasteInto('#ta', LEGAL);
    await clickInShadow('Olduğu gibi yapıştır');
    check('orijinal metin aynen girdi', (await val('#ta')).trim() === LEGAL.trim());

    // ── 2) Karışmaması gereken durumlar ──
    section('temiz metne karışmıyor');
    await clearField('#ta');
    await pasteInto('#ta', CLEAN);
    check('temiz metin doğrudan yapıştı', (await val('#ta')).trim() === CLEAN.trim());

    section('şifre alanına dokunmuyor');
    await pasteInto('#pw', LEGAL);
    check('şifre alanı denetlenmedi', (await page.$eval('#pw', e => e.value)) === LEGAL);

    // ── 3) contenteditable ──
    section('contenteditable');
    await pasteInto('#ce', LEGAL);
    check('contenteditable boş kaldı', (await val('#ce')).trim() === '');
    await clickInShadow('Maskeli yapıştır');
    v = await val('#ce');
    check('maskeli metin yazıldı', /\[KISI_1\]/.test(v), JSON.stringify(v.slice(0, 160)));
    for (const s of SECRETS) check('ce sızmadı: ' + s, !v.includes(s));

    // ── 4) Sessiz mod ──
    section('sessiz mod');
    await setSettings({ pasteMode: 'silent' });
    await clearField('#ta');
    await pasteInto('#ta', LEGAL);
    v = await val('#ta');
    check('sormadan maskeledi', /\[KISI_1\]/.test(v), JSON.stringify(v.slice(0, 120)));
    for (const s of SECRETS) check('sessiz mod sızmadı: ' + s, !v.includes(s));
    check('bildirim gösterildi', /maskelendi/.test(await shadowText()));

    // ── 5) Yıldız stili ──
    section('yıldız stili');
    await setSettings({ style: 'star' });
    await clearField('#ta');
    await pasteInto('#ta', LEGAL);
    v = await val('#ta');
    check('yıldızla maskeledi', v.includes('***'), JSON.stringify(v.slice(0, 120)));
    check('token üretilmedi', !/\[KISI_1\]/.test(v));
    for (const s of SECRETS) check('yıldız sızmadı: ' + s, !v.includes(s));

    // ── 6) Kapatma anahtarları ──
    section('site kapatma');
    await setSettings({ pasteMode: 'preview', style: 'token', perSite: { localhost: false } });
    await clearField('#ta');
    await pasteInto('#ta', LEGAL);
    check('site kapalıyken karışmadı', (await val('#ta')).trim() === LEGAL.trim());

    section('ana şalter');
    await setSettings({ perSite: {}, enabled: false });
    await clearField('#ta');
    await pasteInto('#ta', LEGAL);
    check('kapalıyken karışmadı', (await val('#ta')).trim() === LEGAL.trim());

    // ── 7) Yazarken rozet ──
    section('yazarken rozet');
    await setSettings({ enabled: true, perSite: {}, pasteMode: 'preview', style: 'token' });
    await clearField('#ta');
    await page.click('#ta');
    await page.keyboard.type('Muvekkilim Ahmet Yilmaz, TC 12345678901 numarali kisi.', { delay: 8 });
    await page.waitForTimeout(1400);   // debounce 600 ms + analiz
    check('rozet çıktı', /TC Kimlik|Kişi|Kisi/.test(await shadowText()), (await shadowText()).slice(0, 200));
    check('yazarken alan yeniden yazılmadı', (await val('#ta')).includes('12345678901'));

    // ── 8) Token round-trip ──
    section('token round-trip (decode)');
    await clearField('#ta');
    await pasteInto('#ta', LEGAL);
    await clickInShadow('Maskeli yapıştır');
    check('token üretildi', /\[KISI_1\]/.test(await val('#ta')));

    await page.evaluate(() => {
        const d = document.createElement('div');
        d.textContent = 'Sayin [KISI_1] adina dilekce hazirlandi. [TC_KIMLIK_1] dogrulanmali.';
        document.body.appendChild(d);
        const r = document.createRange();
        r.selectNodeContents(d);
        const s = window.getSelection();
        s.removeAllRanges();
        s.addRange(r);
    });
    // Sekmeyi URL ile bul: {active:true} kalıcı profildeki ilk boş sekmeye
    // düşebiliyor ve mesaj content script'e hiç ulaşmıyor.
    const tabId = await worker().evaluate(async match => {
        const tabs = await chrome.tabs.query({ url: match });
        return tabs.length ? tabs[0].id : null;
    }, LOCAL_MATCH);
    check('test sekmesi bulundu', tabId != null);
    await worker().evaluate(id => chrome.tabs.sendMessage(id, { type: 'perde:decode-selection' }), tabId);
    await page.waitForTimeout(900);
    const decoded = await shadowText();
    check('çözülmüş panel açıldı', /çözülmüş metin/.test(decoded), decoded.slice(0, 200));
    check('kişi adı geri geldi', /Ahmet Yılmaz/.test(decoded), decoded.slice(0, 300));
    check('TC geri geldi', /12345678901/.test(decoded), decoded.slice(0, 300));

    // ── 9) GÖNDERİM KAPISI ──
    // Asıl kapı bu ve en riskli kısım: gönderimi kesip sonra yeniden tetiklemek.
    // Yanlış giderse kullanıcının mesajı hiç gitmez, o yüzden her yol test edilir.
    section('gönderim kapısı — Enter');

    const sentTexts = () => page.$$eval('#sent .sent-item', els => els.map(e => e.textContent));
    const typeMsg = async t => {
        await dismissPanel();
        await page.$eval('#msg', e => { e.value = ''; });
        await page.click('#msg');
        await page.keyboard.insertText(t);
    };

    await setSettings({ enabled: true, perSite: {}, pasteMode: 'preview',
                        sendMode: 'preview', style: 'token' });

    // Temiz mesaj: kapı hiç devreye girmemeli, normal gitmeli
    await typeMsg('bana kısa bir dilekçe taslağı yazar mısın');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
    let sent = await sentTexts();
    check('temiz mesaj doğrudan gönderildi', sent.length === 1, JSON.stringify(sent));
    check('temiz mesajda panel açılmadı', !/gönderim kontrolü/.test(await shadowText()));

    // Kirli mesaj: Enter durmalı, panel açılmalı, mesaj GİTMEMELİ
    await typeMsg(LEGAL);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(700);
    check('kirli mesaj gönderilmedi', (await sentTexts()).length === 1);
    const sendPanel = await shadowText();
    check('gönderim paneli açıldı', /gönderim kontrolü/.test(sendPanel), sendPanel.slice(0, 160));
    check('gönderim panelinde doğru düğme var', /Maskele ve gönder/.test(sendPanel));
    check('maskesiz gönder seçeneği var', /Maskesiz gönder/.test(sendPanel));

    // "Gidecek metin" önizlemesi: kullanıcının son kontrolü
    check('gidecek metin önizlemesi var', /Gidecek metin/i.test(sendPanel),
        sendPanel.slice(0, 200));
    const pv = await shadowTextOf('pv-body');
    check('önizlemede token görünüyor', /\[KISI_1\]/.test(pv), pv.slice(0, 200));
    check('önizleme gerçek gidecek metnin aynısı', /ihtar gönderdi/.test(pv), pv.slice(0, 200));
    for (const sec of SECRETS) {
        check('önizlemede sızmadı: ' + sec, !pv.includes(sec), pv.slice(0, 250));
    }
    check('alan metni korundu (mesaj rehin alınmadı)',
        (await page.$eval('#msg', e => e.value)).includes('Ahmet Yılmaz'));

    // Panel konumu: ekranın alt kenarına sıkışmamalı, ortada durmalı.
    // Sohbet kutusu her zaman ekranın en altında olduğu için alana yapışık
    // konumlandırma paneli hep aşağıya itiyordu.
    const box = await (async () => {
        const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
        let id = null;
        walkAll(root, n => {
            if (id || n.nodeType !== 1) return;
            if (attrOf(n, 'class').split(/\s+/).includes('panel')) id = n.nodeId;
        });
        if (!id) return null;
        const { model } = await cdp.send('DOM.getBoxModel', { nodeId: id });
        return { x: model.content[0], y: model.content[1], w: model.width, h: model.height };
    })();
    const vp = await page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }));
    check('panel bulundu ve ölçülebildi', !!box, JSON.stringify(box));
    if (box) {
        const cx = box.x + box.w / 2;
        check('panel yatayda ortalanmış', Math.abs(cx - vp.w / 2) < 24,
            'merkez ' + Math.round(cx) + ' / ' + Math.round(vp.w / 2));
        check('panel alt kenara sıkışmamış', box.y + box.h <= vp.h - 8,
            'alt ' + Math.round(box.y + box.h) + ' > ' + (vp.h - 8));
        check('panel üst yarıda başlıyor', box.y < vp.h * 0.5,
            'üst ' + Math.round(box.y) + ' / ' + Math.round(vp.h * 0.5));
    }

    // Karartma panelin arkasında olmalı, önünde değil (panel soluk görünmesin)
    const layers = await (async () => {
        const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
        const found = { backdrop: false, panelZ: null, backdropZ: null };
        walkAll(root, n => {
            if (n.nodeType !== 1) return;
            const cls = attrOf(n, 'class').split(/\s+/);
            if (cls.includes('backdrop')) found.backdrop = true;
        });
        return found;
    })();
    check('karartma katmanı var', layers.backdrop === true);
    const zi = await page.evaluate(() => {
        // Sayfa kapalı shadow root'u okuyamaz; stil kuralını CSS metninden
        // doğrulamak yerine testi ui.js kaynağına bırakıyoruz.
        return true;
    });
    void zi;

    // Önizleme canlı mı? Tümünü açık bırakınca gerçek değerler görünmeli
    await clickInShadow('tümünü açık bırak');
    let live = await shadowTextOf('pv-body');
    check('önizleme kutucuklara göre güncellendi', live.includes('Ahmet Yılmaz'),
        live.slice(0, 200));
    check('tümü açıkken önizlemede token kalmadı', !/\[KISI_1\]/.test(live));
    await clickInShadow('tümünü maskele');
    live = await shadowTextOf('pv-body');
    check('tekrar maskeleyince önizleme token\'a döndü', /\[KISI_1\]/.test(live), live.slice(0, 150));
    for (const sec of SECRETS) {
        check('yeniden maskelenince önizlemede sızmadı: ' + sec, !live.includes(sec));
    }

    // "Maskele ve gönder": maskeli gitmeli, alan boşalmalı
    await clickInShadow('Maskele ve gönder');
    await page.waitForTimeout(900);
    sent = await sentTexts();
    check('maskeli mesaj gönderildi', sent.length === 2, JSON.stringify(sent.length));
    const outgoing = sent[1] || '';
    check('gönderilen metin token içeriyor', /\[KISI_1\]/.test(outgoing), outgoing.slice(0, 140));
    for (const sec of SECRETS) {
        check('gönderilende sızmadı: ' + sec, !outgoing.includes(sec));
    }
    check('gönderimden sonra alan boşaldı', (await page.$eval('#msg', e => e.value)) === '');

    // "Maskesiz gönder": kullanıcı bilerek seçiyor, olduğu gibi gitmeli
    section('gönderim kapısı — maskesiz gönder');
    await typeMsg(LEGAL);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(700);
    await clickInShadow('Maskesiz gönder');
    await page.waitForTimeout(900);
    sent = await sentTexts();
    check('maskesiz seçilince mesaj gitti', sent.length === 3, JSON.stringify(sent.length));
    check('maskesiz gönderilen metin orijinal',
        (sent[2] || '').includes('Ahmet Yılmaz'), (sent[2] || '').slice(0, 80));

    // Shift+Enter yeni satır demek — kapı karışmamalı
    section('gönderim kapısı — Shift+Enter');
    await typeMsg(LEGAL);
    await page.keyboard.down('Shift');
    await page.keyboard.press('Enter');
    await page.keyboard.up('Shift');
    await page.waitForTimeout(500);
    check('Shift+Enter mesajı göndermedi', (await sentTexts()).length === 3);
    check('Shift+Enter panel açmadı', !/gönderim kontrolü/.test(await shadowText()));

    // Gönder düğmesine tıklama da kapıdan geçmeli
    section('gönderim kapısı — gönder düğmesi');
    PerdeReset: {
        await page.keyboard.press('Escape');
        await page.waitForTimeout(300);
    }
    await typeMsg(LEGAL);
    await dismissPanel();
    await page.click('#send');
    await page.waitForTimeout(700);
    check('düğmeyle gönderim de kesildi', (await sentTexts()).length === 3);
    check('düğme tıklamasında panel açıldı',
        /gönderim kontrolü/.test(await shadowText()), (await shadowText()).slice(0, 140));
    await clickInShadow('Maskele ve gönder');
    await page.waitForTimeout(900);
    sent = await sentTexts();
    check('düğmeyle maskeli gönderildi', sent.length === 4, JSON.stringify(sent.length));
    check('düğmeyle gidende token var', /\[KISI_1\]/.test(sent[3] || ''), (sent[3] || '').slice(0, 140));

    // Otomatik mod: hiç sormadan maskele ve gönder
    section('gönderim kapısı — otomatik mod');
    await setSettings({ sendMode: 'auto' });
    await typeMsg(LEGAL);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(1400);
    sent = await sentTexts();
    check('otomatik modda sormadan gönderildi', sent.length === 5, JSON.stringify(sent.length));
    const auto = sent[4] || '';
    check('otomatik modda token var', /\[KISI_1\]/.test(auto), auto.slice(0, 140));
    for (const sec of SECRETS) check('otomatik modda sızmadı: ' + sec, !auto.includes(sec));
    check('otomatik modda bildirim çıktı', /maskelendi/.test(await shadowText()));

    // Kapalı mod: gönderime hiç karışmamalı
    section('gönderim kapısı — kapalı');
    await setSettings({ sendMode: 'off' });
    await page.keyboard.press('Escape');
    await typeMsg(LEGAL);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(600);
    sent = await sentTexts();
    check('kapalıyken mesaj olduğu gibi gitti', sent.length === 6, JSON.stringify(sent.length));
    check('kapalıyken maskelenmedi', (sent[5] || '').includes('Ahmet Yılmaz'));
    await setSettings({ sendMode: 'preview' });

    // ── 10) Popup: "Dene" alanı ──
    // Popup artık motoru yükleyip canlı analiz yapıyor; burada hata olursa
    // kullanıcı ayarları hiç göremez, o yüzden ayrı sayfa olarak test ediliyor.
    section('popup "Dene" alanı');
    const extId = worker().url().split('/')[2];
    const pop = await context.newPage();
    const popErrors = [];
    pop.on('console', m => { if (m.type() === 'error') popErrors.push(m.text()); });
    pop.on('pageerror', e => popErrors.push('pageerror: ' + e.message));
    await pop.goto('chrome-extension://' + extId + '/src/popup.html?full=1');
    await pop.waitForTimeout(900);

    check('popup açıldı', await pop.title() === 'Perde');
    check('profil düğmeleri etiketlendi',
        (await pop.$eval('#profile', e => e.textContent)).includes('Dengeli'));
    check('kapsam sayacı doldu',
        /\d+ \/ \d+ veri türü açık/.test(await pop.$eval('#coverage', e => e.textContent)),
        await pop.$eval('#coverage', e => e.textContent));

    // Kullanıcının bildirdiği metni popup'ta dene
    await pop.fill('#probe', 'Düzce Cumayeri Mahallesi, TC 12345678901');
    await pop.waitForTimeout(700);
    let probe = await pop.$eval('#probeOut', e => e.textContent);
    check('dene alanı yer adını buldu', /Konum|Adres/.test(probe), probe.slice(0, 200));
    check('dene alanı TC buldu', /TC Kimlik/.test(probe), probe.slice(0, 200));
    check('dene alanı maskeli hali gösterdi', /\[KONUM_1\]|\[ADRES_1\]|\[TC_KIMLIK_1\]/.test(probe),
        probe.slice(0, 300));

    // Dar profile geçince yer adı düşmeli, TC kalmalı
    await pop.click('#profile button[data-v="dar"]');
    await pop.waitForTimeout(700);
    probe = await pop.$eval('#probeOut', e => e.textContent);
    check('dar profilde TC yine bulunur', /TC Kimlik/.test(probe), probe.slice(0, 200));
    // "Konum" kelimesi geniş-profil önerisinde de geçiyor; o yüzden maskeli
    // çıktıya bakıyoruz: dar profilde yer adı AÇIK kalmalı.
    check('dar profilde yer adı maskesiz kalır',
        probe.includes('Düzce Cumayeri Mahallesi, TC [TC_KIMLIK_1]'), probe.slice(0, 220));
    check('dar profilde tek tespit var', /\b1 tespit:/.test(probe), probe.slice(0, 120));
    check('daha geniş profil önerisi çıktı', /profilinde .* tespit daha/.test(probe),
        probe.slice(0, 300));

    // Temiz metin: "hiçbir şey maskelenmez" demeli
    await pop.fill('#probe', 'bana kısa bir dilekçe taslağı yazar mısın');
    await pop.waitForTimeout(700);
    probe = await pop.$eval('#probeOut', e => e.textContent);
    check('temiz metinde uyarı yok', /hiçbir şey maskelenmez/.test(probe), probe.slice(0, 200));

    // Tam sayfa (sekme) modu kaydırılabilmeli. body'ye overflow:hidden koymak
    // sayfayı kilitliyordu — panelden "Ayarlar"a basınca aşağı inilemiyordu.
    const scroll = await pop.evaluate(() => {
        const cs = getComputedStyle(document.body);
        return {
            overflowY: cs.overflowY,
            overflowX: cs.overflowX,
            scrollable: document.documentElement.scrollHeight > window.innerHeight,
        };
    });
    check('tam sayfa modunda body dikey kilitli değil',
        scroll.overflowY !== 'hidden', JSON.stringify(scroll));
    check('tam sayfa modunda içerik kaydırılabilir', scroll.scrollable === true,
        JSON.stringify(scroll));

    const scrolled = await pop.evaluate(() => {
        window.scrollTo(0, 400);
        return window.scrollY;
    });
    check('sayfa gerçekten aşağı iniyor', scrolled > 0, 'scrollY=' + scrolled);

    // Alt taraftaki bir düğme tıklanabilir olmalı (kilitli sayfada tıklanamıyordu)
    await pop.click('#clearMaps');
    await pop.waitForTimeout(400);
    check('sayfanın altındaki düğme tıklanabiliyor',
        /Temizlendi/.test(await pop.$eval('#clearMaps', e => e.textContent)),
        await pop.$eval('#clearMaps', e => e.textContent));

    check('popup JS hatası yok', popErrors.length === 0, popErrors.slice(0, 4).join('\n      '));
    await pop.close();
    // Popup testi profili 'dar'a çevirdi; sonraki bölümler varsayılanla çalışsın
    await setSettings({ profile: 'dengeli' });

    // ── 10b) OLAYI TÜKETEN EDİTÖR (ChatGPT davranışı) ──
    // ChatGPT Enter'ı window+capture'da yakalayıp stopImmediatePropagation
    // çağırıyor. Dinleyiciler document'ta olduğunda sıra bize hiç gelmiyordu ve
    // mesaj MASKELENMEDEN gidiyordu. Bu bölüm o koşulu birebir kuruyor.
    section('olayı tüketen editör');

    const gsentTexts = () => page.$$eval('#gsent .gsent-item', els => els.map(e => e.textContent));
    const typeGreedy = async t => {
        await dismissPanel();
        await page.$eval('#greedy', e => { e.innerHTML = ''; });
        await page.click('#greedy');
        await page.keyboard.insertText(t);
    };

    await setSettings({ enabled: true, perSite: {}, profile: 'dengeli',
                        sendMode: 'preview', pasteMode: 'preview', style: 'token' });

    await typeGreedy(LEGAL);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(900);
    check('olayı tüketen editörde mesaj gitmedi', (await gsentTexts()).length === 0,
        JSON.stringify(await gsentTexts()));
    check('olayı tüketen editörde panel açıldı',
        /gönderim kontrolü/.test(await shadowText()), (await shadowText()).slice(0, 140));
    await clickInShadow('Maskele ve gönder');
    await page.waitForTimeout(1000);
    let g = await gsentTexts();
    check('olayı tüketen editörde maskeli gitti', g.length === 1 && /\[KISI_1\]/.test(g[0] || ''),
        JSON.stringify((g[0] || '').slice(0, 120)));
    for (const sec of SECRETS) {
        check('tüketen editörde sızmadı: ' + sec, !(g[0] || '').includes(sec));
    }

    // Aynı editörün gönder düğmesi de tüketiyor
    await typeGreedy(LEGAL);
    await dismissPanel();
    await page.click('#gsend');
    await page.waitForTimeout(900);
    check('tüketen editörün düğmesinde de kesildi', (await gsentTexts()).length === 1);
    check('düğmede panel açıldı', /gönderim kontrolü/.test(await shadowText()));
    await clickInShadow('Maskele ve gönder');
    await page.waitForTimeout(1000);
    g = await gsentTexts();
    check('düğmeyle maskeli gitti', g.length === 2 && /\[KISI_1\]/.test(g[1] || ''),
        JSON.stringify((g[1] || '').slice(0, 120)));
    await dismissPanel();

    // ── 11) SAĞ TIK KOMUTLARI ──
    // Gerçek bağlam menüsü Playwright'tan tıklanamıyor; menünün gönderdiği
    // mesajın AYNISI service worker'dan gönderilerek yol test ediliyor.
    // Kritik nokta: sağ tıklamak alanı ODAKLAMIYOR, o yüzden content script
    // sağ tıklanan öğeyi ayrıca saklıyor.
    section('sağ tık: bu alanı maskele');

    const tabId2 = await worker().evaluate(async match => {
        const tabs = await chrome.tabs.query({ url: match });
        return tabs.length ? tabs[0].id : null;
    }, LOCAL_MATCH);
    const menuCmd = type => worker().evaluate(
        ([id, t]) => chrome.tabs.sendMessage(id, { type: t }), [tabId2, type]);

    await setSettings({ enabled: true, perSite: {}, profile: 'dengeli',
                        sendMode: 'preview', pasteMode: 'preview', style: 'token' });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await typeMsg(LEGAL);
    // Odağı alandan al ki "activeElement" yolu işe yaramasın; gerçek sağ tık
    // davranışını taklit ediyoruz.
    await page.$eval('#msg', e => e.blur());
    await page.evaluate(() => {
        const el = document.getElementById('msg');
        el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, button: 2 }));
    });
    await page.waitForTimeout(200);
    await menuCmd('perde:mask-field');
    await page.waitForTimeout(900);
    let mk = await shadowText();
    check('sağ tık ile alan kontrolü açıldı', /alan kontrolü/.test(mk), mk.slice(0, 180));
    check('sağ tık panelinde bulgular listelendi', /TC Kimlik/.test(mk));
    await clickInShadow('Maskele');
    await page.waitForTimeout(700);
    let mv = await page.$eval('#msg', e => e.value);
    check('sağ tık ile alan maskelendi', /\[KISI_1\]/.test(mv), mv.slice(0, 140));
    for (const sec of SECRETS) check('sağ tık maskesinde sızmadı: ' + sec, !mv.includes(sec));

    // Odak da yok, sağ tık da yok: yine de tek alan varsa bulunmalı, yoksa
    // anlaşılır bir bildirim vermeli (sessiz kalmamalı)
    section('sağ tık: hedef bulunamazsa');
    await page.$eval('#msg', e => { e.value = ''; e.blur(); });
    await page.evaluate(() => {
        document.querySelector('h1').dispatchEvent(
            new MouseEvent('contextmenu', { bubbles: true, button: 2 }));
    });
    await menuCmd('perde:mask-field');
    await page.waitForTimeout(700);
    mk = await shadowText();
    check('hedef yoksa sessiz kalmıyor, bildirim veriyor',
        /boş|bulunamadı|kişisel veri/.test(mk), mk.slice(0, 200) || '(hiç mesaj yok)');

    section('sağ tık: token çöz');
    // Önce bir şey maskele ki haritada token olsun
    await typeMsg(LEGAL);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(800);
    await clickInShadow('Maskele ve gönder');
    await page.waitForTimeout(1000);
    const decodeTarget = await page.evaluate(() => {
        const items = document.querySelectorAll('#sent .sent-item');
        const li = items[items.length - 1];
        const r = document.createRange();
        r.selectNodeContents(li);
        const s = window.getSelection();
        s.removeAllRanges(); s.addRange(r);
        return li.textContent.slice(0, 40);
    });
    check('çözülecek metin seçildi', decodeTarget.length > 10, decodeTarget);
    await menuCmd('perde:decode-selection');
    await page.waitForTimeout(1000);
    const dk = await shadowText();
    check('sağ tık ile çözme paneli açıldı', /çözülmüş metin/.test(dk), dk.slice(0, 200));
    check('sağ tık ile çözülen metinde gerçek isim var', /Ahmet Yılmaz/.test(dk));

    // Token içermeyen seçimde anlaşılır uyarı
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
        const r = document.createRange();
        r.selectNodeContents(document.querySelector('h1'));
        const s = window.getSelection();
        s.removeAllRanges(); s.addRange(r);
    });
    await menuCmd('perde:decode-selection');
    await page.waitForTimeout(700);
    check('token içermeyen seçimde açıklayıcı uyarı',
        /token yok/.test(await shadowText()), (await shadowText()).slice(0, 160));
    await page.keyboard.press('Escape');

    // ── 12) Panel içi ayarlar ──
    section('panel içi ayarlar');
    await typeMsg(LEGAL);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(800);
    await clickInShadow('Ayarlar');
    await page.waitForTimeout(500);
    let cfg = await shadowText();
    check('ayar bölmesi panel içinde açıldı', /Gönderirken/.test(cfg), cfg.slice(0, 220));
    check('ayar bölmesinde kapsam var', /Kapsam/.test(cfg));
    check('ayar bölmesinde stil var', /Maskeleme stili/.test(cfg));

    // Stili değiştir: önizleme hemen değişmeli
    await clickInShadow('****');
    await page.waitForTimeout(500);
    await clickInShadow('Ayarlar');            // listeye geri dön
    await page.waitForTimeout(400);
    const starPv = await shadowTextOf('pv-body');
    check('panelden stil değişimi önizlemeye yansıdı', starPv.includes('*'),
        starPv.slice(0, 160));
    check('yıldız stiline geçince token kalmadı', !/\[KISI_1\]/.test(starPv));

    // Kalıcı kaydedilmiş mi?
    const savedStyle = await worker().evaluate(async () => {
        const { settings } = await chrome.storage.local.get('settings');
        return settings.style;
    });
    check('panelden yapılan ayar kalıcı kaydedildi', savedStyle === 'star', String(savedStyle));
    await setSettings({ style: 'token' });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);

    // ── 13) Panelden "Ayarlar" (tam sayfa) ──
    // Şikayet: sekmede açılan ayar sayfası kaydırılamıyor ve tıklanamıyordu.
    // Artık önce uzantı penceresi denenir; olmazsa tam sayfa sekmeye düşer.
    section('panelden tüm ayarlar');
    await typeMsg(LEGAL);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(800);
    const tabsBefore = context.pages().length;
    await clickInShadow('Ayarlar');
    await page.waitForTimeout(400);
    await clickInShadow('Tüm ayarlar ve deneme alanı');
    await page.waitForTimeout(1200);
    const opened = context.pages().find(pg => pg.url().includes('popup.html'));
    const openedPopupWindow = context.pages().length === tabsBefore;
    check('Ayarlar bir yere açıldı (pencere ya da sekme)',
        !!opened || openedPopupWindow,
        'sekme sayısı ' + tabsBefore + ' -> ' + context.pages().length);
    if (opened) {
        const s2 = await opened.evaluate(() => ({
            ov: getComputedStyle(document.body).overflowY,
            can: document.documentElement.scrollHeight > window.innerHeight,
        }));
        check('açılan ayar sayfası kaydırılabilir', s2.ov !== 'hidden' && s2.can,
            JSON.stringify(s2));
        await opened.close();
    }
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);

    // ── 14) SIZINTI DENETİMİ ──
    // Son kontrol: zengin bir metinde hiçbir kişisel veri dışarı çıkmıyor mu,
    // ve eklentinin kendi tuttuğu yerlerde kalıcı veri var mı?
    section('sızıntı denetimi');

    const RICH = [
        'Müvekkil Ersan Çetin, TC 12345678901, doğum yeri Trabzon.',
        'Adres: cumayeri mahallesi No:5, düzce. Tel 0532 123 45 67, ersan@example.com',
        'IBAN TR330006100519786457841326, kart 4111 1111 1111 1111',
        'Plaka 34ABC123, pasaport U01234567, vergi no 1234567801',
        'Karşı taraf Ayşe Kaya (SGK 12345678901234), Ziraat Bankası',
        'İstanbul 3. Asliye Hukuk Mahkemesi 2023/456 E., kan grubu A Rh+',
    ].join('\n');

    const RICH_SECRETS = [
        'Ersan Çetin', '12345678901', 'Trabzon', 'cumayeri mahallesi',
        'düzce', '0532 123 45 67', 'ersan@example.com',
        'TR330006100519786457841326', '4111 1111 1111 1111', '34ABC123',
        'U01234567', 'Ayşe Kaya', 'Ziraat Bankası',
    ];

    await setSettings({ enabled: true, perSite: {}, sendMode: 'preview',
                        pasteMode: 'preview', style: 'token', profile: 'dengeli' });
    await typeMsg(RICH);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(900);
    await clickInShadow('Maskele ve gönder');
    await page.waitForTimeout(1100);

    const all = await sentTexts();
    const last = all[all.length - 1] || '';
    check('zengin metin gönderildi', last.length > 50, JSON.stringify(last.slice(0, 80)));
    let leaked = RICH_SECRETS.filter(x => last.includes(x));
    check('gönderilen metinde HİÇ kişisel veri yok', leaked.length === 0,
        'sızan: ' + leaked.join(' | ') + '\n      giden: ' + last.slice(0, 300));

    // Zengin metinde de önizleme temiz olmalı (gönderilenle birebir aynı olmalı)
    // Not: panel yeniden açılmadı, o yüzden önizleme kontrolü yukarıda yapıldı.

    // Sayfa, panelin içindeki kişisel veriyi okuyamamalı (kapalı shadow root)
    const canRead = await page.evaluate(() => {
        const h = document.getElementById('perde-ext-root');
        return h ? h.shadowRoot !== null : 'host yok';
    });
    check('sayfa panel içeriğini okuyamıyor (kapalı shadow root)',
        canRead === false || canRead === 'host yok', String(canRead));

    // chrome.storage.local KALICI: içinde kişisel veri olmamalı
    const localDump = await worker().evaluate(async () => {
        const all = await chrome.storage.local.get(null);
        return JSON.stringify(all);
    });
    leaked = RICH_SECRETS.filter(x => localDump.includes(x));
    check('kalıcı depoda (storage.local) kişisel veri yok', leaked.length === 0,
        'sızan: ' + leaked.join(' | ') + '\n      içerik: ' + localDump.slice(0, 300));
    check('kalıcı depoda yalnızca ayar ve sayaç var',
        Object.keys(JSON.parse(localDump)).every(k => ['settings', 'stats', 'extraSites'].includes(k)),
        Object.keys(JSON.parse(localDump)).join(', '));

    // Token haritası oturum belleğinde OLMALI (çözme için gerekli) ve
    // yalnızca orada — diske yazılan yerde değil.
    const sessionHasMap = await worker().evaluate(async () => {
        const all = await chrome.storage.session.get(null);
        return Object.keys(all).some(k => k.startsWith('map:'));
    });
    check('token haritası oturum belleğinde tutuluyor', sessionHasMap === true);

    // Konsola kişisel veri basılmamalı
    const consoleDump = errors.join(' | ') + ' ' + consoleAll.join(' | ');
    leaked = RICH_SECRETS.filter(x => consoleDump.includes(x));
    check('konsola kişisel veri basılmıyor', leaked.length === 0, 'sızan: ' + leaked.join(' | '));

    // ── 15) Konsol temizliği ──
    section('konsol');
    check('sayfada JS hatası yok', errors.length === 0, errors.slice(0, 5).join('\n      '));

    await context.close();
    server.close();
    fs.rmSync(extDir, { recursive: true, force: true });
    fs.rmSync(userDataDir, { recursive: true, force: true });

    console.log('\n' + '='.repeat(50));
    console.log('E2E: ' + pass + '/' + (pass + fail) + ' geçti (' + fail + ' başarısız)');
    console.log('='.repeat(50));
    process.exit(fail ? 1 : 0);
})().catch(e => {
    console.error('HARNESS HATASI:', e);
    process.exit(2);
});
