'use strict';
/**
 * VYBot — bağımlılıksız zip oluşturma/çıkarma.
 * ---------------------------------------------------------------------------
 * encrypt.js / decrypt.js daha önce `python3 zipfile` çağırıyordu; bu, python3
 * kurulu olmayan makinelerde (ve Windows'ta Microsoft Store taklidi python'da)
 * kaynak paketlemeyi kırıyordu. Bu modül aynı zip formatını saf Node ile yazar
 * ve okur; şifreleme formatı (bundle-crypto) hiç değişmez.
 */
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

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

module.exports = { createZip, readZip, extractZip, crc32 };
