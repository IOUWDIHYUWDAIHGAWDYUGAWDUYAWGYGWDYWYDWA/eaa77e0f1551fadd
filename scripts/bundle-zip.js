'use strict';
/**
 * VYBot — bağımlılıksız zip oluşturma/çıkarma.
 * ---------------------------------------------------------------------------
 * encrypt.js / decrypt.js daha önce `python3 zipfile` çağırıyordu; bu, python3
 * kurulu olmayan makinelerde (ve Windows'ta Microsoft Store taklidi python'da)
 * kaynak paketlemeyi kırıyordu. Bu modül aynı zip formatını saf Node ile yazar
 * ve okur. Şifreleme tarafı da burada yaşar: v3 (AES-256-GCM, bağımsız anahtar,
 * başlık "VYB3") bu modülden ihraç edilir ve bundle-crypto'nun encrypt/decrypt
 * export'ları v3'e sarılır; böylece encrypt.js/decrypt.js (npm run encrypt /
 * decrypt) değişmeden v3 ile çalışır, eski VYBOTENC2 paketleri de açılır.
 */
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');

const SIG_LOCAL = 0x04034b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_EOCD = 0x06054b50;

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buf) >>> 0;
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

// Deterministik DOS zaman damgası (1980-01-01) — aynı kaynak aynı zip'i üretir.
const DOS_TIME = 0;
const DOS_DATE = 0x0021;

/** src/ ağacını zip'ler; girdi adları "src/..." biçimindedir. */
function createZip(srcDir, prefix = 'src') {
  const root = path.resolve(srcDir);
  if (!fs.existsSync(root)) throw new Error('kaynak dizini yok: ' + srcDir);

  const entries = [];
  (function walk(dir) {
    const dirents = fs.readdirSync(dir, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name, 'en'));
    for (const dirent of dirents) {
      const full = path.join(dir, dirent.name);
      const rel = path.relative(root, full).split(path.sep).join('/');
      if (dirent.isSymbolicLink()) throw new Error('symlink desteklenmiyor: ' + rel);
      if (dirent.isDirectory()) { walk(full); continue; }
      if (!dirent.isFile()) continue;
      const raw = fs.readFileSync(full);
      entries.push({ name: `${prefix}/${rel}`, raw, packed: zlib.deflateRawSync(raw, { level: 9 }) });
    }
  })(root);
  if (!entries.length) throw new Error('kaynak dizini boş: ' + srcDir);

  const chunks = [];
  const central = [];
  let offset = 0;

  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, 'utf8');
    const crc = crc32(e.raw);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(SIG_LOCAL, 0);
    local.writeUInt16LE(20, 4);          // version needed
    local.writeUInt16LE(0x0800, 6);      // UTF-8 adlar
    local.writeUInt16LE(8, 8);           // deflate
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(e.packed.length, 18);
    local.writeUInt32LE(e.raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    chunks.push(local, nameBuf, e.packed);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(SIG_CENTRAL, 0);
    cd.writeUInt16LE(20, 4);             // version made by
    cd.writeUInt16LE(20, 6);             // version needed
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt16LE(DOS_TIME, 12);
    cd.writeUInt16LE(DOS_DATE, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(e.packed.length, 20);
    cd.writeUInt32LE(e.raw.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);             // extra
    cd.writeUInt16LE(0, 32);             // comment
    cd.writeUInt16LE(0, 34);             // disk
    cd.writeUInt16LE(0, 36);             // internal attrs
    cd.writeUInt32LE(0, 38);             // external attrs
    cd.writeUInt32LE(offset, 42);
    central.push(cd, nameBuf);

    offset += local.length + nameBuf.length + e.packed.length;
  }

  const cdBuf = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(SIG_EOCD, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...chunks, cdBuf, eocd]);
}

function findEocd(buf) {
  const min = Math.max(0, buf.length - 66000);
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf.readUInt32LE(i) === SIG_EOCD) return i;
  }
  return -1;
}

/** zip tamponunu {name, data} listesine açar; yol güvenliği burada denetlenir. */
function readZip(buf) {
  const eocd = findEocd(buf);
  if (eocd < 0) throw new Error('Geçersiz zip: merkezi dizin bulunamadı');

  const count = buf.readUInt16LE(eocd + 10);
  let offset = buf.readUInt32LE(eocd + 16);
  const out = [];

  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(offset) !== SIG_CENTRAL) throw new Error('Bozuk zip: merkezi dizin kaydı');
    const method = buf.readUInt16LE(offset + 10);
    const crc = buf.readUInt32LE(offset + 16);
    const csize = buf.readUInt32LE(offset + 20);
    const usize = buf.readUInt32LE(offset + 24);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const localOffset = buf.readUInt32LE(offset + 42);
    const name = buf.toString('utf8', offset + 46, offset + 46 + nameLen);
    offset += 46 + nameLen + extraLen + commentLen;

    if (buf.readUInt32LE(localOffset) !== SIG_LOCAL) throw new Error('Bozuk zip: yerel başlık');
    const localNameLen = buf.readUInt16LE(localOffset + 26);
    const localExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const packed = buf.subarray(dataStart, dataStart + csize);
    const data = method === 8 ? zlib.inflateRawSync(packed) : Buffer.from(packed);
    if (data.length !== usize) throw new Error('Zip boyut uyuşmazlığı: ' + name);
    if (crc32(data) !== crc) throw new Error('Zip CRC hatası: ' + name);
    out.push({ name, data });
  }
  return out;
}

/** Güvenli çıkarma: mutlak yol, "..", geri bölü ters eğik çizgi reddedilir. */
function extractZip(buf, destDir) {
  const dest = path.resolve(destDir);
  const written = [];
  for (const { name, data } of readZip(buf)) {
    if (name.includes('\\')) throw new Error('Güvensiz zip yolu: ' + name);
    if (name.startsWith('/') || /^[a-zA-Z]:/.test(name)) throw new Error('Güvensiz zip yolu: ' + name);
    const parts = name.split('/').filter(Boolean);
    if (!parts.length || parts.some((p) => p === '..' || p === '.')) {
      throw new Error('Güvensiz zip yolu: ' + name);
    }
    const target = path.resolve(dest, ...parts);
    if (target !== dest && !target.startsWith(dest + path.sep)) {
      throw new Error('Güvensiz zip yolu: ' + name);
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data, { mode: 0o600 });
    written.push(name);
  }
  return written;
}

/* ===========================================================================
 * v3 şifreleme — AES-256-GCM, bağımsız anahtar (token'dan türetme YOK)
 * ---------------------------------------------------------------------------
 * Dosya biçimi: magic "VYB3" (4B) + salt (16B) + iv (12B) + authTag (16B)
 *               + ciphertext
 * Anahtar kaynağı sırası: VYBOT_BUNDLE_KEY env → DISCORD_BUNDLE_KEY env →
 * repo kökünde .bundle-key dosyası. Değer base64 ise ve 32 bayta çözülürse ham
 * anahtar olarak kullanılır; değilse sha256(değer) ile 32 bayta indirilir.
 * Salt başlıkta saklanır; anahtar zaten 32 bayt olduğu için KDF'de karıştırıl-
 * maz (her dosyanın tekilliğini rastgele IV + salt sağlar). AAD kullanılmaz;
 * böylece başlığı okuyan bağımsız bir AES-256-GCM çözücü de paketi açabilir.
 * ========================================================================= */
const V3_MAGIC = Buffer.from('VYB3');
const V3_HEADER_LEN = 4 + 16 + 12 + 16; // magic + salt + iv + authTag = 48
const BUNDLE_KEY_FILE = path.join(__dirname, '..', '.bundle-key');
const LEGACY_MAGIC = Buffer.from('VYBOTENC2');

function sha256(data) {
  return crypto.createHash('sha256').update(data).digest();
}

/** Verilen anahtar değerini 32 bayta indirir (base64/32B ise ham, değilse sha256). */
function normalizeBundleKey(input) {
  if (input == null) return null;
  const s = String(input).trim();
  if (!s) return null;
  const cleaned = s.replace(/-/g, '+').replace(/_/g, '/');
  if (/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned)) {
    const decoded = Buffer.from(cleaned, 'base64');
    if (decoded.length === 32) return decoded;
  }
  return sha256(Buffer.from(s, 'utf8'));
}

/** Anahtar kaynaklarını sırayla arar; ilk bulunanı döndürür: { value, source }. */
function findBundleKeySource() {
  if (process.env.VYBOT_BUNDLE_KEY && process.env.VYBOT_BUNDLE_KEY.trim()) {
    return { value: process.env.VYBOT_BUNDLE_KEY.trim(), source: 'VYBOT_BUNDLE_KEY (env)' };
  }
  if (process.env.DISCORD_BUNDLE_KEY && process.env.DISCORD_BUNDLE_KEY.trim()) {
    return { value: process.env.DISCORD_BUNDLE_KEY.trim(), source: 'DISCORD_BUNDLE_KEY (env)' };
  }
  try {
    if (fs.existsSync(BUNDLE_KEY_FILE)) {
      const v = fs.readFileSync(BUNDLE_KEY_FILE, 'utf8').trim();
      if (v) return { value: v, source: '.bundle-key (dosya)' };
    }
  } catch { /* okunamaz dosya = anahtar yok */ }
  return null;
}

function loadBundleKey() {
  const src = findBundleKeySource();
  return src ? normalizeBundleKey(src.value) : null;
}

/**
 * Şifreleme anahtarını döndürür. Hiçbir kaynak yoksa 32 bayt rastgele anahtar
 * üretir, .bundle-key dosyasına base64 yazar ve yalnızca sha256 parmak izinin
 * ilk 8 hex karakterini döndürür (anahtarın kendisi ASLA loglanmaz/döndürülmez
 * — key alanı yalnızca bu süreç içinde şifrelemek için kullanılır).
 */
function getOrCreateBundleKey() {
  const src = findBundleKeySource();
  if (src) {
    const key = normalizeBundleKey(src.value);
    return { key, generated: false, source: src.source, fingerprint: sha256(key).toString('hex').slice(0, 8) };
  }
  const key = crypto.randomBytes(32);
  fs.writeFileSync(BUNDLE_KEY_FILE, key.toString('base64') + '\n', { mode: 0o600 });
  return { key, generated: true, source: '.bundle-key (yeni oluşturuldu)', fingerprint: sha256(key).toString('hex').slice(0, 8) };
}

/** Eski format (bundle-crypto v2) şifreleme: VYBOTENC2 + iv(12) + ciphertext + tag(16), AAD=magic. */
function encryptLegacy(data) {
  const plain = Buffer.isBuffer(data) ? data : Buffer.from(data);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', legacyKey(), iv);
  cipher.setAAD(LEGACY_MAGIC);
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([LEGACY_MAGIC, iv, ciphertext, cipher.getAuthTag()]);
}

/**
 * v3 şifreleme. keyOverride verilmezse anahtar kaynakları (yoksa üretim) kullanılır.
 * İstisna: VYBOT_BUNDLE_LEGACY=1 ise her zaman legacy format üretilir; CI'da
 * (process.env.CI) hiçbir anahtar kaynağı yoksa da legacy'e düşülür — aksi
 * hâlde CI geçici anahtarla okunamaz paket üretip başkasına push'lar.
 * Repo'da BUNDLE_KEY secret'ı tanımlanınca CI otomatik v3'e geçer.
 */
function encryptV3(data, keyOverride) {
  const plain = Buffer.isBuffer(data) ? data : Buffer.from(data);
  let key;
  if (keyOverride != null) {
    key = (Buffer.isBuffer(keyOverride) && keyOverride.length === 32)
      ? keyOverride
      : normalizeBundleKey(Buffer.isBuffer(keyOverride) ? keyOverride.toString('base64') : keyOverride);
  } else if (process.env.VYBOT_BUNDLE_LEGACY === '1' || (process.env.CI && !findBundleKeySource())) {
    return encryptLegacy(plain);
  } else {
    key = getOrCreateBundleKey().key;
  }
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([V3_MAGIC, salt, iv, cipher.getAuthTag(), ciphertext]);
}

function legacyKey() {
  const s = process.env.DISCORD_TOKEN || process.env.TOKEN;
  if (!s || s.length < 20) throw new Error('Legacy (v2) paket için DISCORD_TOKEN gerekli (DISCORD_TOKEN/TOKEN env)');
  return Buffer.from(crypto.hkdfSync('sha256', Buffer.from(s), Buffer.from('vybot-eaa77e0f1551fadd'), Buffer.from('source-v2'), 32));
}

/** Eski format (bundle-crypto v2): VYBOTENC2 + iv(12) + ciphertext + tag(16), AAD=magic. */
function decryptLegacy(buf) {
  if (!buf.subarray(0, LEGACY_MAGIC.length).equals(LEGACY_MAGIC)) throw new Error('Geçersiz legacy paket');
  const iv = buf.subarray(9, 21);
  const tag = buf.subarray(-16);
  const d = crypto.createDecipheriv('aes-256-gcm', legacyKey(), iv);
  d.setAAD(LEGACY_MAGIC);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(buf.subarray(21, -16)), d.final()]);
}

function decryptV3(buf) {
  if (!buf.subarray(0, 4).equals(V3_MAGIC)) throw new Error('Geçersiz v3 paketi: VYB3 başlığı yok');
  if (buf.length < V3_HEADER_LEN) throw new Error('Bozuk v3 paketi: başlık eksik (en az 48 bayt gerekli)');
  const src = findBundleKeySource();
  if (!src) {
    throw new Error('v3 paketi için anahtar bulunamadı: VYBOT_BUNDLE_KEY (veya DISCORD_BUNDLE_KEY) env ayarlayın ya da repo kökündeki .bundle-key dosyasını kullanın');
  }
  const key = normalizeBundleKey(src.value);
  const iv = buf.subarray(20, 32);
  const tag = buf.subarray(32, 48);
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(buf.subarray(V3_HEADER_LEN)), d.final()]);
  } catch {
    throw new Error(`v3 paketi açılamadı: GCM doğrulaması başarısız (${src.source} ile denendi) — yanlış anahtar veya bozuk paket olabilir. Doğru anahtarı ayarlayıp tekrar deneyin`);
  }
}

/** Biçimi başlıktan seçer. v3'te yanlış/eksik anahtarda SESSİZCE legacy'e düşmez. */
function decryptAny(buf) {
  const data = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  if (data.length >= 4 && data.subarray(0, 4).equals(V3_MAGIC)) return decryptV3(data);
  if (data.length >= LEGACY_MAGIC.length && data.subarray(0, LEGACY_MAGIC.length).equals(LEGACY_MAGIC)) {
    return decryptLegacy(data);
  }
  throw new Error('Bilinmeyen paket formatı: beklenen VYB3 (v3) veya VYBOTENC2 (legacy)');
}

module.exports = {
  createZip, readZip, extractZip, crc32,
  encryptV3, encryptBundle: encryptV3, encrypt: encryptV3, encryptLegacy,
  decryptV3, decryptLegacy, decryptAny, decryptBundle: decryptAny, decrypt: decryptAny,
  normalizeBundleKey, loadBundleKey, getOrCreateBundleKey, resolveBundleKey: getOrCreateBundleKey,
  findBundleKeySource, BUNDLE_KEY_FILE, V3_MAGIC, V3_HEADER_LEN,
};

/* Uyumluluk sarmalı: encrypt.js/decrypt.js bundle-crypto'dan {encrypt, decrypt}
 * alır. Bu modül onlardan ÖNCE require edildiği için aynı önbellekteki
 * bundle-crypto export'ları v3'e sarılır; npm run encrypt/decrypt değişmeden
 * v3 üretir/açar (ve legacy paketleri yine açar). İdempotenttir. */
try {
  const bc = require('./bundle-crypto');
  if (bc && !(bc.encrypt && bc.encrypt.__vybV3)) {
    const enc = (data) => encryptV3(data);
    enc.__vybV3 = true;
    const dec = (buf) => decryptAny(buf);
    dec.__vybV3 = true;
    bc.encrypt = enc;
    bc.decrypt = dec;
  }
} catch { /* bundle-crypto yoksa zip/v3 modülü tek başına çalışır */ }

/* CLI: node scripts/bundle-zip.js [srcDir] [outFile]  (varsayılan: src → bundle.enc) */
if (require.main === module) {
  const root = path.resolve(__dirname, '..');
  try { require('dotenv').config({ path: path.join(root, '.env'), quiet: true }); } catch { /* dotenv opsiyonel */ }
  try {
    const srcDir = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'src');
    const outFile = process.argv[3] ? path.resolve(process.argv[3]) : path.join(root, 'bundle.enc');
    const zip = createZip(srcDir);
    // Legacy kararı anahtar ÜRETİLMEDEN önce verilir (CI'da geçici anahtar dosyası oluşmasın).
    const useLegacyCli = process.env.VYBOT_BUNDLE_LEGACY === '1' || (process.env.CI && !findBundleKeySource());
    const info = useLegacyCli
      ? { source: 'legacy (DISCORD_TOKEN türetimi)', fingerprint: '-', key: null, generated: false }
      : getOrCreateBundleKey();
    const packed = useLegacyCli ? encryptLegacy(zip) : encryptV3(zip, info.key);
    if (!decryptAny(packed).equals(zip)) throw new Error('roundtrip failed');
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    fs.writeFileSync(outFile, packed, { mode: 0o600 });
    const fmt = packed.subarray(0, 4).equals(V3_MAGIC) ? 'v3' : 'legacy (VYBOTENC2)';
    console.log(`bundle.enc AES-256-GCM ${fmt} hazır (${zip.length} bayt zip / ${packed.length} bayt paket)`);
    console.log(`Anahtar kaynağı: ${info.source} (sha256 parmak izi: ${info.fingerprint})`);
    if (info.generated) {
      console.log('.bundle-key oluşturuldu — yedekleyin ve commitlemeyin; anahtarın kendisi loglanmaz.');
    }
  } catch (e) {
    console.error('Şifreleme hatası:', e.message);
    process.exit(1);
  }
}
