'use strict';
/**
 * src/ → bundle.enc
 * Zip'i saf Node ile üretir (python3 gerekmez), AES-256-GCM ile şifreler ve
 * yazmadan önce çözüp birebir aynı olduğunu doğrular.
 */
require('dotenv').config({ quiet: true });   // yerelde .env'den DISCORD_TOKEN
const fs = require('node:fs');
const { createZip } = require('./scripts/bundle-zip');
const { encrypt, decrypt } = require('./scripts/bundle-crypto');

try {
  const zip = createZip('src');
  const packed = encrypt(zip);
  if (!decrypt(packed).equals(zip)) throw new Error('roundtrip failed');
  fs.writeFileSync('bundle.enc', packed, { mode: 0o600 });
  console.log(`bundle.enc AES-256-GCM hazır (${zip.length} bayt zip / ${packed.length} bayt paket)`);
} catch (e) {
  console.error('Şifreleme hatası:', e.message);
  process.exit(1);
}
