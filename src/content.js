// Perde Eklenti — sayfa içi denetleyici
//
// İki iş yapar:
//   1) Yapıştırma yakalama — clipboard metnini yapıştırma DOM'a girmeden analiz eder,
//      kişisel veri varsa yapıştırmayı durdurur ve maskeli halini koyar.
//   2) Yazarken ipucu  — kullanıcı elle yazarken alanı arka planda tarar, bulgu
//      varsa alanın yanında küçük bir rozet gösterir (metne dokunmaz).
//
// Neden yazarken otomatik yeniden yazmıyoruz: kullanıcı yazarken alanın içeriğini
// değiştirmek imleci kaydırır ve React/ProseMirror gibi editörlerin state'ini bozar.
// Bu yüzden yazarken yalnızca ETİKETLERİZ; maskeleme tek tıkla/kısayolla olur.

(() => {
    'use strict';

    if (window.__perdeLoaded) return;
    window.__perdeLoaded = true;

    const ALL_ENTITIES = Object.keys(ENTITY_LABELS);
    const TYPING_DEBOUNCE_MS = 600;
    const MAX_TYPING_LEN = 20000;   // bu boyutun üstünde yazarken taramayı bırak (CPU)
    const MAX_PASTE_LEN = 400000;

    let settings = { ...EXT_DEFAULT_SETTINGS };
    let enabledEntities = extResolveEntities(settings, ALL_ENTITIES);
    let active = true;                  // bu site açık mı
    let typingTimer = null;
    let lastBadgeSig = '';
    let panelOpen = false;

    // ─── Ayarlar ──────────────────────────────────────────────────────────────

    function applySettings(s) {
        // extMigrateSettings: eski profil adlarını ("guvenli") güncel adlara taşır.
        // Service worker kaydı da güncelliyor ama content script daha önce
        // okuyabilir, o yüzden burada da çeviriyoruz.
        settings = extMigrateSettings({ ...EXT_DEFAULT_SETTINGS, ...(s || {}) });
        enabledEntities = extResolveEntities(settings, ALL_ENTITIES);
        active = extSiteEnabled(settings, location.hostname);
        if (!active) hideUI();
    }

    chrome.storage.local.get('settings', res => applySettings(res && res.settings));
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && changes.settings) applySettings(changes.settings.newValue);
    });

    // ─── Hedef alan yardımcıları ──────────────────────────────────────────────

    const TEXT_INPUT_TYPES = new Set(['text', 'search', 'email', 'tel', 'url', 'number', '']);

    function isPlainField(el) {
        if (el instanceof HTMLTextAreaElement) return true;
        if (el instanceof HTMLInputElement) {
            const t = (el.type || '').toLowerCase();
            return TEXT_INPUT_TYPES.has(t);
        }
        return false;
    }

    function isPasswordField(el) {
        return el instanceof HTMLInputElement && (el.type || '').toLowerCase() === 'password';
    }

    // Olayın hedefinden yukarı çıkarak düzenlenebilir alanı bulur.
    function editableFrom(node) {
        let el = node;
        while (el && el !== document.documentElement) {
            if (el.nodeType === 1) {
                if (isPasswordField(el)) return null;              // şifre alanına asla karışma
                if (isPlainField(el)) return el;
                if (el.isContentEditable) {
                    // En dıştaki contenteditable kökünü al (ProseMirror iç düğümleri değil)
                    let root = el;
                    let p = el.parentElement;
                    while (p && p.isContentEditable) { root = p; p = p.parentElement; }
                    return root;
                }
            }
            el = el.parentNode && el.parentNode.host ? el.parentNode.host : el.parentNode;
        }
        return null;
    }

    function fieldText(el) {
        if (isPlainField(el)) return el.value;
        return el.innerText || '';
    }

    // Metni imleç konumuna yazar. execCommand deprecated ama React/ProseMirror'ın
    // duyduğu input olaylarını doğru üreten tek güvenilir yol; başarısız olursa
    // native setter + InputEvent'e düşüyoruz.
    function insertText(el, text) {
        el.focus();
        try {
            if (document.execCommand('insertText', false, text)) return true;
        } catch (_) { /* devam */ }

        if (isPlainField(el)) {
            const start = el.selectionStart != null ? el.selectionStart : el.value.length;
            const end = el.selectionEnd != null ? el.selectionEnd : start;
            const proto = el instanceof HTMLTextAreaElement
                ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
            const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
            setter.call(el, el.value.slice(0, start) + text + el.value.slice(end));
            const caret = start + text.length;
            try { el.setSelectionRange(caret, caret); } catch (_) { /* number input */ }
            el.dispatchEvent(new InputEvent('input', {
                bubbles: true, inputType: 'insertText', data: text,
            }));
            return true;
        }

        // contenteditable son çare: seçimi metin düğümüyle değiştir
        const sel = window.getSelection();
        if (sel && sel.rangeCount) {
            const range = sel.getRangeAt(0);
            range.deleteContents();
            range.insertNode(document.createTextNode(text));
            sel.collapseToEnd();
            el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
            return true;
        }
        return false;
    }

    function selectAll(el) {
        el.focus();
        if (isPlainField(el)) { el.select(); return; }
        const range = document.createRange();
        range.selectNodeContents(el);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
    }

    function replaceAllText(el, text) {
        selectAll(el);
        return insertText(el, text);
    }

    // ─── Analiz ───────────────────────────────────────────────────────────────

    function analyze(text) {
        try {
            return analyzeText(text, enabledEntities, settings.threshold) || [];
        } catch (err) {
            // Motor patlarsa kullanıcının işini engellemeyelim; sessizce geç.
            console.warn('[Perde] analiz hatası:', err);
            return [];
        }
    }

    function maskOf(text, findings, keptIndices) {
        return extMaskText(text, findings, {
            style: settings.style,
            keptIndices,
            friendlyLabels: FRIENDLY_LABELS,
            entityLabels: ENTITY_LABELS,
        });
    }

    // Token haritasını service worker'a yollar (chrome.storage.session — diske yazılmaz).
    function storeMap(map) {
        if (!map || !map.size) return;
        try {
            chrome.runtime.sendMessage({
                type: 'perde:store-map',
                host: location.hostname,
                entries: [...map.entries()],
            });
        } catch (_) { /* SW uyanmamış olabilir; kritik değil */ }
    }

    function bumpStat(n) {
        try { chrome.runtime.sendMessage({ type: 'perde:stat', masked: n }); } catch (_) {}
    }

    function hideUI() { PerdeUI.hide(); panelOpen = false; lastBadgeSig = ''; }

    // Yalnızca alana yapışık rozeti kaldırır; açık panel/bildirim korunur.
    function clearBadge() { PerdeUI.hideAnchoredHint(); lastBadgeSig = ''; }

    function openSettings() {
        hideUI();
        try { chrome.runtime.sendMessage({ type: 'perde:open-options' }); } catch (_) {}
    }

    // Panel içindeki ayar değişikliğini kalıcı yaz. storage.onChanged geri
    // döneceği için applySettings tekrar çalışır; sorun değil, aynı değer.
    function saveSetting(key, value) {
        settings = { ...settings, [key]: value };
        enabledEntities = extResolveEntities(settings, ALL_ENTITIES);
        try {
            chrome.storage.local.get('settings', res => {
                const merged = { ...(res && res.settings), [key]: value };
                chrome.storage.local.set({ settings: merged });
            });
        } catch (_) { /* kalıcı yazamazsak en azından bu panel için geçerli */ }
    }

    // ─── 1) Yapıştırma yakalama ───────────────────────────────────────────────

    // DİKKAT: dinleyiciler DOCUMENT'ta değil WINDOW'da ve capture fazında.
    // ChatGPT (ve benzeri editörler) Enter'ı window+capture'da yakalayıp
    // stopImmediatePropagation çağırıyor. Document capture, window capture'dan
    // SONRA çalıştığı için bizim dinleyiciye sıra hiç gelmiyordu: mesaj
    // maskelenmeden gidiyordu. Ayrıca manifest'te run_at "document_start":
    // aynı hedef ve fazda sıralama KAYIT sırasına göre olduğu için sayfanın
    // kendi betiğinden önce kaydolmamız gerekiyor.
    window.addEventListener('paste', onPaste, true);

    function onPaste(e) {
        if (!active || panelOpen) return;
        if (settings.pasteMode === 'off') return;
        const target = editableFrom(e.target);
        if (!target) return;

        const cd = e.clipboardData;
        if (!cd) return;
        const text = cd.getData('text/plain');
        if (!text || text.length > MAX_PASTE_LEN) return;

        // Analiz preventDefault'tan ÖNCE: motor hata verirse yapıştırma normal aksın.
        const findings = analyze(text);
        if (!extShouldIntercept(text, findings, settings)) return;

        // Buradan sonra yapıştırmayı biz yönetiyoruz.
        e.preventDefault();
        e.stopImmediatePropagation();

        const { items, groups } = extSummarize(findings, FRIENDLY_LABELS);

        if (settings.pasteMode === 'silent') {
            const { text: masked, map } = maskOf(text, findings, new Set());
            insertText(target, masked);
            storeMap(map);
            bumpStat(items.length);
            // Geri alma: alanın yapıştırma SONRASI hali, içindeki maskeli parça
            // orijinaliyle değiştirilip bütün olarak yeniden yazılır.
            const afterPaste = fieldText(target);
            PerdeUI.showToast(
                items.length + ' veri maskelendi: ' + extGroupText(groups, 2),
                'geri al',
                () => replaceAllText(target, afterPaste.split(masked).join(text)),
            );
            return;
        }

        panelOpen = true;
        PerdeUI.showPanel({
            anchorEl: target,
            mode: 'paste',
            items,
            groups,
            summaryText: extGroupText(groups),
            styleName: settings.style,
            // Panelde gösterilecek "gidecek metin": kutucuklar değiştikçe
            // yeniden hesaplanır, kullanıcı tam olarak neyin çıkacağını görür.
            previewFn: (kept) => maskOf(text, findings, kept).text,
            // Panel içi ayarlar buradan okur/yazar; sayfadan ayrılmak gerekmiyor.
            settings,
            onSetting: saveSetting,
            onConfirm: (kept) => {
                panelOpen = false; PerdeUI.hide();
                const { text: masked, map } = maskOf(text, findings, kept);
                insertText(target, masked);
                storeMap(map);
                bumpStat(items.length - kept.size);
            },
            onCancel: () => {
                panelOpen = false; PerdeUI.hide();
                insertText(target, text);   // olduğu gibi yapıştır
            },
            onClose: () => { panelOpen = false; },
            onSettings: () => { panelOpen = false; openSettings(); },
        });
    }

    // ─── 2) Gönderim kapısı (Enter / gönder düğmesi) ──────────────────────────
    //
    // Asıl kapı bu: elle yazılan veri yalnızca buradan geçer ve veri tam bu anda
    // dışarı çıkar. Yazarken metni yeniden yazmak yerine burada durduruyoruz —
    // imleç kaymaz, editör durumu bozulmaz, ama hiçbir şey denetlenmeden gitmez.

    // Kendi programatik gönderimimizi tekrar yakalamamak için tek seferlik bayrak
    let sendBypass = false;

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('click', onClickCapture, true);

    function onKeyDown(e) {
        if (e.key !== 'Enter') return;
        // Shift+Enter yeni satır demek, gönderim değil. Alt+Enter de gönderim değil.
        if (e.shiftKey || e.altKey) return;
        // IME/ölü tuş bileşimi sürerken Enter'ı yakalamak Türkçe klavyede yazımı bozar
        if (e.isComposing || e.keyCode === 229) return;
        if (sendBypass) { sendBypass = false; return; }
        const target = editableFrom(e.target);
        if (!target) return;
        guardSend(e, target, () => resendWithKey(target));
    }

    // Gönder düğmesine tıklama. Site arayüzleri farklı olduğu için kalıp
    // eşleştirmesi yapıyoruz; tanımadığımız düğmeye hiç karışmıyoruz.
    const SEND_HINT = /(^|[\s_-])(send|gönder|submit)([\s_-]|$)/i;

    function looksLikeSend(el) {
        const attrs = [
            el.getAttribute('data-testid'), el.getAttribute('aria-label'),
            el.getAttribute('title'), el.getAttribute('id'), el.getAttribute('name'),
        ].filter(Boolean).join(' ');
        if (SEND_HINT.test(attrs)) return true;
        return el.tagName === 'BUTTON' && el.type === 'submit';
    }

    function onClickCapture(e) {
        if (sendBypass) { sendBypass = false; return; }
        const el = e.target && e.target.closest
            ? e.target.closest('button, [role="button"], input[type="submit"]') : null;
        if (!el || el.disabled || !looksLikeSend(el)) return;
        const target = composerNear(el);
        if (!target) return;
        guardSend(e, target, () => resendWithClick(el));
    }

    // Düğmenin ait olduğu yazma alanını bulur: aynı form/kapsayıcı içinde
    // en yakın düzenlenebilir alan, yoksa o an odakta olan.
    function composerNear(btn) {
        let node = btn;
        for (let i = 0; i < 6 && node; i++) {
            const field = node.querySelector && node.querySelector(
                'textarea, input[type="text"], input[type="search"], [contenteditable="true"]');
            if (field && !isPasswordField(field)) return editableFrom(field);
            node = node.parentElement;
        }
        return editableFrom(document.activeElement);
    }

    // Ortak akış: alanı tara, temizse gönderime dokunma; kirliyse durdur.
    // resume() = kullanıcı onayladıktan sonra gönderimi gerçekten tetikleyen iş.
    //
    // Analiz preventDefault'tan ÖNCE ve senkron: motor hata verirse ya da metin
    // temizse gönderim hiç kesilmez. Kullanıcının mesajını asla rehin almıyoruz.
    function guardSend(e, target, resume) {
        if (!active || panelOpen || settings.sendMode === 'off') return;

        const text = fieldText(target);
        const findings = analyze(text);
        if (!extShouldIntercept(text, findings, settings)) return;   // temiz: yolundan çekil

        // Buradan sonra gönderimi biz yönetiyoruz
        e.preventDefault();
        e.stopImmediatePropagation();

        const { items, groups } = extSummarize(findings, FRIENDLY_LABELS);

        if (settings.sendMode === 'auto') {
            const { text: masked, map } = maskOf(text, findings, new Set());
            replaceAllText(target, masked);
            storeMap(map);
            bumpStat(items.length);
            // Metnin editöre yerleşmesini bekle, sonra gönder
            setTimeout(() => {
                const sent = resume();
                PerdeUI.showToast(
                    items.length + ' veri maskelendi' + (sent ? ' ve gönderildi' : ''),
                    null, null, sent ? 3500 : 6000,
                );
                if (!sent) {
                    PerdeUI.showToast(
                        items.length + ' veri maskelendi. Göndermek için tekrar Enter\'a bas',
                        null, null, 6000);
                }
            }, 60);
            return;
        }

        panelOpen = true;
        PerdeUI.showPanel({
            anchorEl: target,
            mode: 'send',
            items,
            groups,
            summaryText: extGroupText(groups),
            styleName: settings.style,
            // Panelde gösterilecek "gidecek metin": kutucuklar değiştikçe
            // yeniden hesaplanır, kullanıcı tam olarak neyin çıkacağını görür.
            previewFn: (kept) => maskOf(text, findings, kept).text,
            // Panel içi ayarlar buradan okur/yazar; sayfadan ayrılmak gerekmiyor.
            settings,
            onSetting: saveSetting,
            onConfirm: (kept) => {
                panelOpen = false; PerdeUI.hide(); lastBadgeSig = '';
                const { text: masked, map } = maskOf(text, findings, kept);
                replaceAllText(target, masked);
                storeMap(map);
                bumpStat(items.length - kept.size);
                setTimeout(() => {
                    if (!resume()) {
                        PerdeUI.showToast('Maskelendi. Göndermek için Enter\'a bas',
                            null, null, 5000);
                    }
                }, 60);
            },
            // "Maskesiz gönder": kullanıcı bilerek seçiyor, olduğu gibi gönderilir
            onCancel: () => {
                panelOpen = false; PerdeUI.hide();
                setTimeout(() => resume(), 0);
            },
            onClose: () => { panelOpen = false; },
            onSettings: () => { panelOpen = false; openSettings(); },
        });
    }

    // Gönderimi yeniden tetikle. Başarısız olursa false döner ve kullanıcıya
    // "Enter'a bas" denir — maskeli metin alanda hazır bekler, veri kaybolmaz.
    function resendWithClick(btn) {
        if (!btn.isConnected || btn.disabled) return false;
        sendBypass = true;
        btn.click();
        return true;
    }

    function resendWithKey(target) {
        // Önce gerçek gönder düğmesini aramak, sentetik tuş olayından güvenilir:
        // bazı editörler isTrusted olmayan tuşu yok sayıyor.
        const btn = findSendButton(target);
        if (btn) return resendWithClick(btn);

        const form = target.closest && target.closest('form');
        if (form && typeof form.requestSubmit === 'function') {
            sendBypass = true;
            form.requestSubmit();
            return true;
        }

        sendBypass = true;
        target.focus();
        const ok = !target.dispatchEvent(new KeyboardEvent('keydown', {
            key: 'Enter', code: 'Enter', keyCode: 13, which: 13,
            bubbles: true, cancelable: true, composed: true,
        }));
        // preventDefault edildiyse site tuşu işledi (gönderdi) sayıyoruz
        return ok;
    }

    // Hedefe ait gönder düğmesini bul. Yukarı doğru çıkarken her seviyede
    // adayları toplayıp GÖRSEL OLARAK EN YAKIN olanı seçiyoruz: sayfada birden
    // fazla yazma alanı varsa gövde seviyesinde tüm düğmeler görünür oluyor ve
    // ilk bulunanı almak başka bir kutunun düğmesine basmak demek.
    function findSendButton(target) {
        const tr = target.getBoundingClientRect ? target.getBoundingClientRect() : null;
        let node = target;
        for (let i = 0; i < 6 && node; i++) {
            const btns = node.querySelectorAll
                ? node.querySelectorAll('button, [role="button"], input[type="submit"]') : [];
            let best = null, bestDist = Infinity;
            for (const b of btns) {
                if (b.disabled || !looksLikeSend(b) || b.offsetParent === null) continue;
                if (!tr) return b;
                const br = b.getBoundingClientRect();
                const dist = Math.hypot(
                    (br.left + br.width / 2) - (tr.left + tr.width / 2),
                    (br.top + br.height / 2) - (tr.top + tr.height / 2));
                if (dist < bestDist) { bestDist = dist; best = b; }
            }
            if (best) return best;
            node = node.parentElement;
        }
        return null;
    }

    // ─── 3) Yazarken ipucu ────────────────────────────────────────────────────

    window.addEventListener('input', onInput, true);

    function onInput(e) {
        if (!active || !settings.typingHints || panelOpen) return;
        const target = editableFrom(e.target);
        if (!target) return;
        clearTimeout(typingTimer);
        typingTimer = setTimeout(() => scanField(target), TYPING_DEBOUNCE_MS);
    }

    function scanField(target) {
        if (!active || panelOpen || !target.isConnected) return;
        // Bekleyen bir tarama zamanlayıcısı, bu arada açılmış bir paneli/bildirimi
        // silmemeli: yalnızca rozet gösteriliyorsa (ya da hiçbir şey yoksa) devam et.
        const showing = PerdeUI.currentKind();
        if (showing && showing !== 'badge') return;

        const text = fieldText(target);
        if (!text || text.length < settings.minLength || text.length > MAX_TYPING_LEN) {
            clearBadge();
            return;
        }
        const findings = analyze(text);
        if (!findings.length) {
            clearBadge();
            return;
        }
        const { items, groups } = extSummarize(findings, FRIENDLY_LABELS);
        const sig = items.length + '|' + items.map(i => i.entity + ':' + i.start).join(',');
        if (sig === lastBadgeSig && PerdeUI.isOpen()) return;
        lastBadgeSig = sig;

        PerdeUI.showBadge(target, extGroupText(groups, 2), () => {
            openFieldPanel(target, text, findings, items, groups);
        });
    }

    function openFieldPanel(target, text, findings, items, groups) {
        panelOpen = true;
        PerdeUI.showPanel({
            anchorEl: target,
            mode: 'field',
            items,
            groups,
            summaryText: extGroupText(groups),
            styleName: settings.style,
            // Panelde gösterilecek "gidecek metin": kutucuklar değiştikçe
            // yeniden hesaplanır, kullanıcı tam olarak neyin çıkacağını görür.
            previewFn: (kept) => maskOf(text, findings, kept).text,
            // Panel içi ayarlar buradan okur/yazar; sayfadan ayrılmak gerekmiyor.
            settings,
            onSetting: saveSetting,
            onConfirm: (kept) => {
                panelOpen = false; PerdeUI.hide(); lastBadgeSig = '';
                const { text: masked, map } = maskOf(text, findings, kept);
                replaceAllText(target, masked);
                storeMap(map);
                bumpStat(items.length - kept.size);
            },
            onCancel: () => { panelOpen = false; PerdeUI.hide(); lastBadgeSig = ''; },
            onClose: () => { panelOpen = false; lastBadgeSig = ''; },
            onSettings: () => { panelOpen = false; openSettings(); },
        });
    }

    // ─── Kısayollar / menü komutları ──────────────────────────────────────────
    //
    // DİKKAT: Chrome'da bir alana SAĞ tıklamak onu odaklamıyor. Bu yüzden sağ tık
    // menüsünden gelen komutta document.activeElement genelde <body> oluyordu ve
    // "bu alanı maskele" hiç çalışmıyordu. Sağ tıklanan öğeyi ayrıca saklıyoruz.
    let lastContextTarget = null;
    window.addEventListener('contextmenu', e => { lastContextTarget = e.target; }, true);

    chrome.runtime.onMessage.addListener((msg, _sender, respond) => {
        if (!msg) return;
        if (msg.type === 'perde:mask-field') { maskFocusedField(); }
        else if (msg.type === 'perde:decode-selection') { decodeSelection(); }
        else if (msg.type === 'perde:ping') { respond({ ok: true, active }); return true; }
    });

    function maskFocusedField() {
        // Sırayla: sağ tıklanan öğe, odaktaki öğe, sayfadaki tek yazma alanı.
        const target = editableFrom(lastContextTarget)
            || editableFrom(document.activeElement)
            || soleEditable();
        if (!target) {
            PerdeUI.showToast('Maskelenecek alan bulunamadı. Alanın içine tıklayıp tekrar dene.',
                null, null, 4000);
            return;
        }
        const text = fieldText(target);
        if (!text.trim()) {
            PerdeUI.showToast('Bu alan boş.', null, null, 3000);
            return;
        }
        const findings = analyze(text);
        if (!findings.length) {
            PerdeUI.showToast('Bu alanda kişisel veri bulunamadı.', null, null, 3000);
            return;
        }
        const { items, groups } = extSummarize(findings, FRIENDLY_LABELS);
        openFieldPanel(target, text, findings, items, groups);
    }

    // Sayfada tek bir dolu yazma alanı varsa hedefi tahmin etmek güvenli.
    function soleEditable() {
        const all = [...document.querySelectorAll(
            'textarea, input[type="text"], input[type="search"], [contenteditable="true"]')]
            .filter(el => !isPasswordField(el) && el.offsetParent !== null)
            .map(el => editableFrom(el))
            .filter(Boolean);
        const uniq = [...new Set(all)];
        return uniq.length === 1 ? uniq[0] : null;
    }

    function decodeSelection() {
        const sel = String(window.getSelection() || '');
        if (!sel.trim()) {
            PerdeUI.showToast('Önce çözmek istediğin metni seç, sonra tekrar dene.',
                null, null, 4000);
            return;
        }
        // Seçimde bizim şeklimizde hiç token yoksa bunu ayrıca söyle: kullanıcı
        // yanlış yeri seçmiş olabilir, "kayıtlı token yok" demek yanıltıcı olur.
        if (!/\[[A-Z][A-Z0-9_]*_\d+\]/.test(sel)) {
            PerdeUI.showToast('Seçili metinde [KISI_1] gibi bir token yok.', null, null, 4000);
            return;
        }
        chrome.runtime.sendMessage({ type: 'perde:get-map', host: location.hostname }, res => {
            const entries = (res && res.entries) || [];
            if (!entries.length) {
                PerdeUI.showToast(
                    'Bu sitede kayıtlı token yok. Tarayıcı kapandıysa harita silinir.',
                    null, null, 4500);
                return;
            }
            const result = deAnonymize(sel, new Map(entries));
            PerdeUI.showDecoded(result, txt => {
                navigator.clipboard.writeText(txt).catch(() => {});
            });
        });
    }

    // ─── Paneli kapatma davranışı ─────────────────────────────────────────────

    window.addEventListener('keydown', e => {
        if (e.key === 'Escape' && PerdeUI.isOpen()) { hideUI(); }
    }, true);

    // Yalnızca rozet kapanır. Panel/bildirim/çözülmüş metin kaydırmada AÇIK kalır:
    // YZ siteleri cevap akarken sayfayı sürekli kaydırıyor, aksi halde bu paneller
    // kullanıcı okumadan kaybolurdu.
    window.addEventListener('scroll', clearBadge, true);
    window.addEventListener('resize', clearBadge);
})();
