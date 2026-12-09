#!/usr/bin/env node
/**
 * build-site-inventory.js
 * ─────────────────────────────────────────────────────────────────────────
 * TEK KAYNAK: botun kendi kayıt defteri.
 *
 *   src/commands/<kategori>/<komut>.js   → slash komutları (data builder)
 *   src/utils/groqManager.js             → AI araçları (DISCORD_TOOLS)
 *
 * Bu betik o kayıtları okur ve sitenin envanter dosyalarını üretir:
 *
 *   yeniwebsite/assets/js/data/commands.js   (ESM: COMMANDS, CATEGORIES, INVENTORY_META)
 *   yeniwebsite/assets/js/data/ai-tools.js   (ESM: AI_TOOLS, AI_TOOL_COUNT)
 *
 * Site kaynak dosyalarında elle tutulan komut/araç listesi YOKTUR; bu dosyalar
 * üretilmiş çıktıdır. Bot yeni bir komut kazanınca `npm run inventory` yeter.
 *
 * Neden require? Botun kendi yükleme yolu da require kullanır
 * (src/handlers/commandHandler.js). Ama komut modülleri veritabanı modüllerini
 * içe aktarır; bunlar açılışta SQLite bağlantısı açar ve ifade hazırlar. Bu
 * yüzden betik yalnızca derleme sırasında `db` ve `telemetry` modüllerini
 * sahte (in-memory) birer stub ile değiştirir: gerçek veritabanı dosyasına
 * dokunulmaz, Discord bağlantısı açılmaz.
 *
 * Kullanım:
 *   node scripts/build-site-inventory.js           # dosyaları yazar
 *   node scripts/build-site-inventory.js --check   # fark varsa 1 ile çıkar (CI)
 * ─────────────────────────────────────────────────────────────────────────
 */

const fs = require('fs');
const path = require('path');
const Module = require('module');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const OUT_DIR = path.join(ROOT, 'yeniwebsite/assets/js/data');
const TRANSLATIONS = path.join(OUT_DIR, 'inventory-en.json');
const CHECK = process.argv.includes('--check');

/* ------------------------------------------------------------------ */
/* 1) Sahte DB / telemetri: içe aktarma yan etkilerini kes             */
/* ------------------------------------------------------------------ */

const noopStmt = { run: () => ({ changes: 0 }), get: () => undefined, all: () => [] };
const fakeDb = {
  prepare: () => noopStmt,
  exec: () => {},
  pragma: () => {},
  transaction: (fn) => fn,
  close: () => {},
};
const fakeTelemetry = {
  bump: () => {},
  bumpTool: () => {},
  flush: () => false,
  snapshot: () => ({}),
  history: () => [],
  setGuildSnapshot: () => {},
  toolBreakdown: {},
};

const STUBS = new Map([
  [path.join(SRC, 'database/db.js'), fakeDb],
  [path.join(SRC, 'utils/telemetry.js'), fakeTelemetry],
]);

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  try {
    const resolved = Module._resolveFilename(request, parent, isMain);
    if (STUBS.has(resolved)) return STUBS.get(resolved);
  } catch (_) { /* normal çözümlemeye bırak */ }
  return originalLoad.call(this, request, parent, isMain);
};

/* ------------------------------------------------------------------ */
/* 2) Katalog bilgileri                                                */
/* ------------------------------------------------------------------ */

// Klasör adı → sitenin kategori kimliği ve iki dildeki adı.
// Yeni bir klasör eklenirse kimlik klasör adı olur; uydurma çeviri yapılmaz.
const FOLDER_META = {
  moderation: { id: 'moderasyon', label: { tr: 'Moderasyon', en: 'Moderation' } },
  security: { id: 'guvenlik', label: { tr: 'Güvenlik', en: 'Security' } },
  music: { id: 'muzik', label: { tr: 'Müzik', en: 'Music' } },
  leveling: { id: 'seviye', label: { tr: 'Seviye', en: 'Leveling' } },
  economy: { id: 'ekonomi', label: { tr: 'Ekonomi', en: 'Economy' } },
  giveaway: { id: 'cekilis', label: { tr: 'Çekiliş', en: 'Giveaway' } },
  roles: { id: 'roller', label: { tr: 'Roller', en: 'Roles' } },
  tickets: { id: 'ticket', label: { tr: 'Ticket', en: 'Tickets' } },
  utility: { id: 'arac', label: { tr: 'Araçlar', en: 'Utilities' } },
};

const PERMISSION_LABELS = {
  Administrator: { tr: 'Yönetici', en: 'Administrator' },
  ManageGuild: { tr: 'Sunucuyu Yönet', en: 'Manage Server' },
  ManageChannels: { tr: 'Kanalları Yönet', en: 'Manage Channels' },
  ManageRoles: { tr: 'Rolleri Yönet', en: 'Manage Roles' },
  ManageMessages: { tr: 'Mesajları Yönet', en: 'Manage Messages' },
  BanMembers: { tr: 'Üyeleri Yasakla', en: 'Ban Members' },
  KickMembers: { tr: 'Üyeleri At', en: 'Kick Members' },
  ModerateMembers: { tr: 'Üyeleri Sustur', en: 'Timeout Members' },
  ManageWebhooks: { tr: 'Webhook Yönet', en: 'Manage Webhooks' },
  ManageNicknames: { tr: 'Takma Adları Yönet', en: 'Manage Nicknames' },
  MoveMembers: { tr: 'Üyeleri Taşı', en: 'Move Members' },
  MuteMembers: { tr: 'Üyeleri Sustur', en: 'Mute Members' },
  ViewChannel: { tr: 'Kanalları Gör', en: 'View Channels' },
};

const TYPE_NAME = {
  3: 'metin', 4: 'sayı', 5: 'evet/hayır', 6: 'üye', 7: 'kanal',
  8: 'rol', 9: 'üye/rol', 10: 'ondalık', 11: 'dosya',
};

const { PermissionFlagsBits } = require('discord.js');
const PERMISSION_ENTRIES = Object.entries(PermissionFlagsBits)
  .filter(([, value]) => typeof value === 'bigint' && value > 0n);

function humanize(name) {
  return String(name).replace(/([a-z])([A-Z])/g, '$1 $2');
}

function permissionLabel(json) {
  const raw = json.default_member_permissions;
  if (raw === undefined || raw === null) return { tr: 'Herkes', en: 'Everyone' };
  let bits;
  try { bits = BigInt(String(raw)); } catch (_) { return { tr: 'Herkes', en: 'Everyone' }; }
  if (bits === 0n) return { tr: 'Herkes', en: 'Everyone' };

  // Tek bir izin bitine tam eşitse açık adını kullan; birleşikse ilk üçü yaz.
  const exact = PERMISSION_ENTRIES.find(([, value]) => value === bits);
  if (exact) {
    const labels = PERMISSION_LABELS[exact[0]];
    return labels || { tr: humanize(exact[0]), en: humanize(exact[0]) };
  }
  const names = PERMISSION_ENTRIES
    .filter(([, value]) => (bits & value) === value)
    .map(([name]) => PERMISSION_LABELS[name]?.en || humanize(name))
    .slice(0, 3);
  return { tr: names.join(', '), en: names.join(', ') };
}

function optionLabel(option) {
  const type = TYPE_NAME[option.type];
  const name = option.required ? `<${option.name}>` : `[${option.name}]`;
  return type ? `${name}` : name;
}

function buildUsage(json) {
  const options = Array.isArray(json.options) ? json.options : [];
  const subs = options.filter((o) => o.type === 1);
  const groups = options.filter((o) => o.type === 2);
  const plain = options.filter((o) => o.type !== 1 && o.type !== 2);

  const tail = plain.length ? ' ' + plain.map(optionLabel).join(' ') : '';
  if (groups.length) {
    return `/${json.name} <${groups.map((g) => g.name).join('|')}>…`;
  }
  if (subs.length) {
    const list = subs.map((s) => s.name);
    const head = list.length > 4
      ? list.slice(0, 4).join('|') + '|…'
      : list.join('|');
    return `/${json.name} <${head}>` + tail;
  }
  return `/${json.name}` + tail;
}

function optionSummary(json) {
  const options = Array.isArray(json.options) ? json.options : [];
  return options.map((o) => ({
    name: o.name,
    type: o.type === 1 ? 'subcommand' : (TYPE_NAME[o.type] || 'değer'),
    required: Boolean(o.required),
    description: String(o.description || ''),
    choices: Array.isArray(o.choices) ? o.choices.map((c) => c.name) : [],
    options: Array.isArray(o.options) ? o.options.map((x) => ({
      name: x.name,
      type: TYPE_NAME[x.type] || 'değer',
      required: Boolean(x.required),
      description: String(x.description || ''),
    })) : [],
  }));
}

/* ------------------------------------------------------------------ */
/* 3) Bot kayıt defterini yükle (botun kendi yolu ile aynı)            */
/* ------------------------------------------------------------------ */

function loadCommands() {
  const commands = [];
  const categories = [];
  const commandsDir = path.join(SRC, 'commands');
  const folders = fs.readdirSync(commandsDir).filter((f) => {
    return fs.statSync(path.join(commandsDir, f)).isDirectory();
  }).sort();

  for (const folder of folders) {
    const folderPath = path.join(commandsDir, folder);
    const meta = FOLDER_META[folder] || { id: folder, label: { tr: folder, en: folder } };
    const files = fs.readdirSync(folderPath).filter((f) => f.endsWith('.js')).sort();
    let count = 0;

    for (const file of files) {
      const filePath = path.join(folderPath, file);
      const command = require(filePath);
      if (!command || !command.data || typeof command.execute !== 'function') {
        console.warn(`[INVENTORY] atlandı (data/execute yok): ${path.relative(ROOT, filePath)}`);
        continue;
      }
      const json = command.data.toJSON();
      if (!json.name) continue;
      commands.push({
        name: String(json.name),
        folder,
        category: meta.id,
        botDescription: String(json.description || '').trim(),
        usage: buildUsage(json),
        permission: permissionLabel(json),
        options: optionSummary(json),
        file: path.relative(ROOT, filePath).split(path.sep).join('/'),
      });
      count += 1;
    }
    if (count) categories.push({ ...meta, count });
  }

  // Sunum sırası sabit; yeni klasörler sona, kendi adıyla eklenir.
  const order = Object.values(FOLDER_META).map((m) => m.id);
  categories.sort((a, b) => {
    const ia = order.indexOf(a.id);
    const ib = order.indexOf(b.id);
    if (ia === -1 && ib === -1) return a.id.localeCompare(b.id);
    if (ia === -1) return 1;
    if (ib === -1) return -1;
    return ia - ib;
  });

  commands.sort((a, b) => a.name.localeCompare(b.name));
  return { commands, categories };
}

function loadAiTools() {
  const groqManager = require(path.join(SRC, 'utils/groqManager.js'));
  const list = typeof groqManager.getAiToolCatalog === 'function'
    ? groqManager.getAiToolCatalog()
    : [];
  return list.map((tool) => ({
    name: String(tool.name),
    botDescription: String(tool.description || '').trim(),
  }));
}

/* ------------------------------------------------------------------ */
/* 4) Çeviri dosyası: yalnızca metin. Liste/sayı içermez.              */
/*    Eksik çeviri uydurulmaz: botun kendi metni kullanılır.           */
/* ------------------------------------------------------------------ */

function readTranslations() {
  try {
    const raw = JSON.parse(fs.readFileSync(TRANSLATIONS, 'utf8'));
    return {
      commands: raw.commands || {},
      aiTools: raw.aiTools || {},
    };
  } catch (_) {
    return { commands: {}, aiTools: {} };
  }
}

/* ------------------------------------------------------------------ */
/* 5) Çıktı üretimi                                                    */
/* ------------------------------------------------------------------ */

function q(value) {
  return JSON.stringify(value);
}

function renderCommandsFile(commands, categories, toolsCount) {
  const security = commands.find((c) => c.name === 'guvenlik');
  const guardCount = security
    ? security.options.filter((o) => o.type === 'subcommand' && o.name !== 'durum').length
    : 0;

  const lines = [];
  lines.push('// AUTO-GENERATED FILE — DO NOT EDIT BY HAND.');
  lines.push('// Source: src/commands/**/*.js and src/utils/groqManager.js (the bot registry).');
  lines.push('// Rebuild: npm run inventory');
  lines.push('');
  lines.push('export const INVENTORY_META = {');
  lines.push(`  commandCount: ${commands.length},`);
  lines.push(`  categoryCount: ${categories.length},`);
  lines.push(`  aiToolCount: ${toolsCount},`);
  lines.push(`  securityGuardCount: ${guardCount},`);
  lines.push('};');
  lines.push('');
  lines.push('export const CATEGORIES = [');
  for (const category of categories) {
    lines.push(`  { id: ${q(category.id)}, label: { tr: ${q(category.label.tr)}, en: ${q(category.label.en)} }, count: ${category.count} },`);
  }
  lines.push('];');
  lines.push('');
  lines.push('export const COMMANDS = [');
  for (const command of commands) {
    lines.push('  {');
    lines.push(`    name: ${q(command.name)},`);
    lines.push(`    category: ${q(command.category)},`);
    lines.push(`    desc: { tr: ${q(command.botDescription)}, en: ${q(command.descEn)} },`);
    lines.push(`    usage: ${q(command.usage)},`);
    lines.push(`    permission: { tr: ${q(command.permission.tr)}, en: ${q(command.permission.en)} },`);
    lines.push(`    options: ${JSON.stringify(command.options)},`);
    lines.push(`    source: ${q(command.file)},`);
    lines.push('  },');
  }
  lines.push('];');
  lines.push('');
  lines.push('export function groupByCategory() {');
  lines.push('  const map = new Map(CATEGORIES.map((c) => [c.id, []]));');
  lines.push('  for (const command of COMMANDS) map.get(command.category)?.push(command);');
  lines.push('  return map;');
  lines.push('}');
  lines.push('');
  return lines.join('\n');
}

function renderToolsFile(tools) {
  const lines = [];
  lines.push('// AUTO-GENERATED FILE — DO NOT EDIT BY HAND.');
  lines.push('// Source: src/utils/groqManager.js DISCORD_TOOLS (the tools the AI can call).');
  lines.push('// Rebuild: npm run inventory');
  lines.push('');
  lines.push(`export const AI_TOOL_COUNT = ${tools.length};`);
  lines.push('');
  lines.push('export const AI_TOOLS = [');
  for (const tool of tools) {
    lines.push(`  { name: ${q(tool.name)}, desc: { tr: ${q(tool.botDescription)}, en: ${q(tool.descEn)} } },`);
  }
  lines.push('];');
  lines.push('');
  return lines.join('\n');
}

/* ------------------------------------------------------------------ */
/* 6) Çalıştır                                                         */
/* ------------------------------------------------------------------ */

function main() {
  const translations = readTranslations();
  const { commands, categories } = loadCommands();
  const tools = loadAiTools();

  for (const command of commands) {
    const en = translations.commands[command.name]?.desc;
    // Çeviri yoksa botun kendi metni kullanılır; uydurma metin yazılmaz.
    command.descEn = en && en.trim() ? en.trim() : command.botDescription;
  }
  for (const tool of tools) {
    const en = translations.aiTools[tool.name]?.desc;
    tool.descEn = en && en.trim() ? en.trim() : tool.botDescription;
  }

  const outputs = new Map([
    [path.join(OUT_DIR, 'commands.js'), renderCommandsFile(commands, categories, tools.length)],
    [path.join(OUT_DIR, 'ai-tools.js'), renderToolsFile(tools)],
  ]);

  if (CHECK) {
    const stale = [];
    for (const [file, content] of outputs) {
      const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
      const normalized = (text) => text.replace(/\r\n/g, '\n');
      if (normalized(current) !== normalized(content)) stale.push(path.relative(ROOT, file));
    }
    if (stale.length) {
      console.error('[INVENTORY] ❌ Site envanteri bot kayıt defteriyle uyuşmuyor:');
      for (const file of stale) console.error('  - ' + file);
      console.error('  Düzeltme: npm run inventory');
      process.exit(1);
    }
    console.log(`[INVENTORY] ✅ ${commands.length} komut, ${tools.length} AI aracı — site dosyaları botla aynı.`);
    return;
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const [file, content] of outputs) fs.writeFileSync(file, content, 'utf8');

  const securityCount = commands.find((c) => c.name === 'guvenlik')
    ? commands.find((c) => c.name === 'guvenlik').options.filter((o) => o.type === 'subcommand' && o.name !== 'durum').length
    : 0;
  console.log(`[INVENTORY] ✅ ${commands.length} komut, ${categories.length} kategori, ` +
    `${tools.length} AI aracı, ${securityCount} güvenlik kalkanı yazıldı.`);
}

main();
