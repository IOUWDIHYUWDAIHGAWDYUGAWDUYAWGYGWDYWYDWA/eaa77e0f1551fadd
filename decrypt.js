'use strict';
/**
 * bundle.enc → src/
 * Paketi çözer, zip'i saf Node ile geçici dizine açar, yol güvenliğini denetler
 * ve ancak src/index.js doğrulandıktan sonra mevcut src/ dizinini değiştirir.
 */
require('dotenv').config({ quiet: true });   // yerelde .env'den DISCORD_TOKEN
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { extractZip } = require('./scripts/bundle-zip');
const { decrypt } = require('./scripts/bundle-crypto');

let tmp = '';
try {
  const zip = decrypt(fs.readFileSync('bundle.enc'));
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vybot-open-'));
  extractZip(zip, tmp);
  if (!fs.existsSync(path.join(tmp, 'src/index.js'))) throw new Error('index missing');
  fs.rmSync('src', { recursive: true, force: true });
  fs.renameSync(path.join(tmp, 'src'), 'src');
  console.log('Kaynak doğrulandı ve açıldı');
} catch (e) {
  console.error(e.message);
  process.exit(1);
} finally {
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
}
