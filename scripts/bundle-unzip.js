'use strict';
/**
 * VYBot — bundle.enc → src/ (v3 + legacy)
 * ---------------------------------------------------------------------------
 * Başlık "VYB3" ile başlıyorsa v3 yolu çalışır: anahtar sırası
 * VYBOT_BUNDLE_KEY → DISCORD_BUNDLE_KEY → repo kökünde .bundle-key.
 * v3'te anahtar yoksa/yanlışsa legacy'e sessizce düşülmez, açıklayıcı hata
 * verilir. Paket eski "VYBOTENC2" formatındaysa legacy akış (scrypt yerine
 * mevcut HKDF + DISCORD_TOKEN; bkz. scripts/bundle-zip.js → decryptLegacy)
 * ile açılır — geriye dönük uyumluluk korunur.
 *
 * CLI: node scripts/bundle-unzip.js [bundle.enc] [hedefDizin]
 *   - argümansız: decrypt.js davranışının aynısı (geçici dizinde doğrula,
 *     src/index.js varsa repo kökündeki src/ ile değiştir).
 *   - hedefDizin verilirse: doğrulama beklemeden o dizine açar (test için).
 * Modül olarak da kullanılabilir: require('./bundle-unzip').decrypt(buf).
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  extractZip, decryptAny, decryptV3, decryptLegacy, encryptV3, normalizeBundleKey,
} = require('./bundle-zip');

function decrypt(buf) {
  return decryptAny(buf);
}

function main() {
  const root = path.resolve(__dirname, '..');
  try { require('dotenv').config({ path: path.join(root, '.env'), quiet: true }); } catch { /* dotenv opsiyonel */ }

  const input = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'bundle.enc');
  const zip = decryptAny(fs.readFileSync(input));

  if (process.argv[3]) {
    const dest = path.resolve(process.argv[3]);
    const written = extractZip(zip, dest);
    console.log(`${written.length} dosya açıldı -> ${dest}`);
    return;
  }

  let tmp = '';
  try {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vybot-open-'));
    extractZip(zip, tmp);
    if (!fs.existsSync(path.join(tmp, 'src/index.js'))) throw new Error('index missing');
    fs.rmSync(path.join(root, 'src'), { recursive: true, force: true });
    fs.renameSync(path.join(tmp, 'src'), path.join(root, 'src'));
    console.log('Kaynak doğrulandı ve açıldı');
  } finally {
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (require.main === module) {
  try {
    main();
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}

module.exports = {
  decrypt,
  decryptBundle: decryptAny,
  decryptAny,
  decryptV3,
  decryptLegacy,
  encryptV3,
  encryptBundle: encryptV3,
  encrypt: encryptV3,
  normalizeBundleKey,
};
