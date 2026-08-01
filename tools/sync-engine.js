#!/usr/bin/env node
// Motor dosyalarını perde-web deposundan bu depoya kopyalar.
//
// Bu depo BAĞIMSIZ: engine/ klasörü commit'lidir, çünkü üstünde bir parent repo
// yok ve eklentinin kurulabilmesi için dosyaların hazır olması gerekir. Bedeli
// de bu: motor iyileştirmeleri perde-web'de yapılır, buraya elle taşınır.
// engine/VERSION hangi commit'ten geldiğini kaydeder.
//
// Kullanım:
//   git clone https://github.com/ersancetin/perde-web ../perde-web
//   npm run sync-engine                      # ../perde-web varsayılan
//   PERDE_WEB=/yol/perde-web npm run sync-engine

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const HERE = path.resolve(__dirname, '..');
const SRC = process.env.PERDE_WEB || path.resolve(HERE, '..', 'perde-web');
const OUT = path.join(HERE, 'engine');

const FILES = ['dictionaries.js', 'recognizers.js', 'ner-engine.js', 'ai-workflow.js'];

if (!fs.existsSync(SRC)) {
    console.error('perde-web bulunamadı: ' + SRC + '\n' +
        'Klonla:  git clone https://github.com/ersancetin/perde-web ' + SRC + '\n' +
        'ya da :  PERDE_WEB=/yol/perde-web npm run sync-engine');
    process.exit(1);
}

let sha = 'bilinmiyor';
try {
    sha = execFileSync('git', ['-C', SRC, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
} catch (_) { /* git yoksa sorun değil */ }

fs.mkdirSync(OUT, { recursive: true });
const banner = '// ÜRETİLMİŞ DOSYA — elle düzenlemeyin.\n' +
               '// Kaynak: ersancetin/perde-web/%s\n' +
               '// Bu depoda "npm run sync-engine" ile güncellenir.\n';

for (const f of FILES) {
    const src = path.join(SRC, f);
    if (!fs.existsSync(src)) {
        console.error('HATA: kaynakta yok: ' + f);
        process.exit(1);
    }
    const body = fs.readFileSync(src, 'utf8');
    fs.writeFileSync(path.join(OUT, f), banner.replace('%s', f) + body);
    console.log('  ' + f.padEnd(20) + (body.length / 1024).toFixed(0).padStart(4) + ' KB');
}

fs.writeFileSync(path.join(OUT, 'VERSION'),
    'Motor dosyaları ersancetin/perde-web deposundan kopyalanmıştır.\n' +
    'Kaynak commit: ' + sha + '\n' +
    'Güncellemek için: npm run sync-engine\n');

console.log('\nengine/ güncellendi (perde-web @ ' + sha.slice(0, 12) + ').');
console.log('Testleri koş: npm test');
