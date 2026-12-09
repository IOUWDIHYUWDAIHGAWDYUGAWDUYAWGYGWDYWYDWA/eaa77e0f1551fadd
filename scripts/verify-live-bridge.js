/**
 * verify-live-bridge.js
 * ---------------------------------------------------------------------------
 * Köprüyü GERÇEK veriyle sınar (uydurma yok):
 *
 *   1. Discord REST API'sinden botun tokeniyle gerçek sunucu listesi, üye
 *      sayısı, online sayısı, kanal ve rol sayısı okunur.
 *   2. Bu gerçek veri, botun kendi `createServer` API'sine `client` olarak
 *      verilir; API gerçekten 127.0.0.1 üzerinde dinler.
 *   3. Siteyle aynı yolu kullanan HTTP istekleri atılır: /api/live, /health,
 *      /api/guilds, /api/guilds/:id/settings.
 *   4. Dönen değerler Discord'dan okunan değerlerle karşılaştırılır.
 *
 * Not: ping yalnızca gateway bağlantısında oluşur. Bu sınar süreci gateway'e
 * girmez (üretim botunu düşürmemek için), bu yüzden ping 0 döner ve site
 * "Gecikme —" gösterir.
 *
 *   node scripts/verify-live-bridge.js
 */
'use strict';

require('dotenv').config();

const { Collection } = require('discord.js');
const commandHandler = require('../src/handlers/commandHandler');
const { createServer } = require('../src/api');

const TOKEN = process.env.DISCORD_TOKEN;
const API_TOKEN = process.env.VYBOT_API_TOKEN || 'verify-token';

if (!TOKEN) {
  console.error('DISCORD_TOKEN yok: gerçek veri okunamaz.');
  process.exit(1);
}

const REST_BASE = 'https://discord.com/api/v10';

async function rest(path) {
  const res = await fetch(REST_BASE + path, {
    headers: {
      Authorization: `Bot ${TOKEN}`,
      'User-Agent': 'vybot-bridge-verify/1.0',
    },
  });
  if (!res.ok) throw new Error(`REST ${path} → ${res.status} ${await res.text()}`);
  return res.json();
}

function countCache(map) {
  return { size: map.size, get: (id) => map.get(id), find: (fn) => [...map.values()].find(fn), values: () => map.values() };
}

async function buildClient() {
  const me = await rest('/users/@me');
  const guilds = await rest('/users/@me/guilds');

  const cache = new Collection();

  for (const summary of guilds) {
    const detail = await rest(`/guilds/${summary.id}?with_counts=true`);
    const channels = await rest(`/guilds/${summary.id}/channels`);
    const roles = await rest(`/guilds/${summary.id}/roles`);

    // Liderlik adları için gerçek üyeler: SQLite'taki ilk 10 kullanıcı.
    let rows = [];
    try {
      const db = require('../src/database/db');
      rows = db.prepare('SELECT user_id FROM user_levels WHERE guild_id = ? ORDER BY xp DESC LIMIT 10').all(summary.id);
    } catch (e) { rows = []; }

    const members = new Collection();
    for (const row of rows) {
      try {
        const m = await rest(`/guilds/${summary.id}/members/${row.user_id}`);
        members.set(m.user.id, {
          id: m.user.id,
          displayName: m.nick || m.user.global_name || m.user.username,
          user: { username: m.user.username },
        });
      } catch (e) { /* üye sunucudan ayrılmış olabilir */ }
    }

    cache.set(summary.id, {
      id: summary.id,
      name: detail.name,
      memberCount: detail.approximate_member_count || detail.member_count || 0,
      iconURL: () => (detail.icon
        ? `https://cdn.discordapp.com/icons/${detail.id}/${detail.icon}.png?size=128`
        : null),
      channels: { cache: { size: channels.length } },
      roles: { cache: { size: roles.length } },
      members: { cache: countCache(members) },
    });
  }

  const client = {
    isReady: () => true,
    user: {
      tag: `${me.username}#${me.discriminator || '0'}`,
      displayAvatarURL: () => (me.avatar
        ? `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.png?size=128`
        : null),
    },
    ws: { ping: 0 },   // gateway yok: dürüst değer 0
    guilds: { cache },
    users: { cache: new Collection() },
  };

  commandHandler(client);   // gerçek slash komutları yüklenir
  return { client, guilds: [...cache.values()], me };
}

function assert(cond, message, extra) {
  if (!cond) {
    console.error('❌ ' + message, extra === undefined ? '' : extra);
    process.exitCode = 1;
    return false;
  }
  console.log('✅ ' + message);
  return true;
}

(async () => {
  console.log('[1/4] Discord REST: gerçek sunucu verisi okunuyor…');
  const { client, guilds, me } = await buildClient();
  console.log(`      bot: ${me.username} · sunucu: ${guilds.length}`);

  console.log('[2/4] Bot API başlatılıyor (127.0.0.1)…');
  // BRIDGE_PORT sabit portla açmak için; BRIDGE_SERVE=1 sınar bitince kapatmaz.
  const cfg = { apiPort: Number(process.env.BRIDGE_PORT || 0), apiToken: API_TOKEN };
  const api = createServer(cfg, client);
  await api.start();
  const base = `http://127.0.0.1:${api.getPort()}`;
  console.log('      ' + base);

  console.log('[3/4] HTTP istekleri…');
  const health = await (await fetch(base + '/health')).json();
  console.log('      GET /health →', JSON.stringify(health));

  const unauth = await fetch(base + '/api/guilds');
  assert(unauth.status === 401, '/api/guilds tokensiz isteği 401 döner', unauth.status);

  const authed = await fetch(base + '/api/guilds', { headers: { Authorization: `Bearer ${API_TOKEN}` } });
  const authedBody = await authed.json();
  assert(authed.ok && Array.isArray(authedBody.guilds) && authedBody.guilds.length === guilds.length,
    '/api/guilds gerçek sunucu listesini döner', authedBody);

  const liveRes = await fetch(base + '/api/live');
  const live = await liveRes.json();
  console.log('\n      GET /api/live → ' + JSON.stringify(live).slice(0, 1200) + '…\n');

  console.log('[4/4] Dönen değerler Discord ile karşılaştırılıyor…');
  assert(liveRes.ok, '/api/live 200 döner', liveRes.status);
  assert(live.source === 'bot-api', '/api/live kaynağını bildirir');
  assert(live.guilds && Object.keys(live.guilds).length === guilds.length, 'sunucu sayısı eşleşir');

  let totalMembers = 0;
  for (const g of guilds) {
    const got = live.guilds[g.id];
    totalMembers += g.memberCount;
    assert(Boolean(got), `sunucu ${g.name} yanıtta var`);
    if (!got) continue;
    assert(got.name === g.name, `sunucu adı eşleşir: ${got.name}`);
    assert(Number(got.memberCount) === Number(g.memberCount),
      `üye sayısı eşleşir: ${got.memberCount}`, g.memberCount);
    assert(got.channels === g.channels.cache.size, `kanal sayısı eşleşir: ${got.channels}`);
    assert(got.roles === g.roles.cache.size, `rol sayısı eşleşir: ${got.roles}`);
  }
  assert(live.bot.userCount === totalMembers, `toplam üye eşleşir: ${live.bot.userCount}`);
  assert(live.catalog && live.catalog.commandCount === client.commands.size,
    `komut kataloğu botun kendi listesi: ${live.catalog && live.catalog.commandCount}`);
  assert(live.catalog && live.catalog.toolCount > 0, `AI araç sayısı: ${live.catalog && live.catalog.toolCount}`);
  assert(live.bot.telemetry && typeof live.bot.telemetry.commands === 'number',
    'telemetri sayaçları sayı olarak gelir', live.bot.telemetry && live.bot.telemetry.commands);
  assert(Number.isFinite(Date.parse(live.updatedAt)) && Date.now() - Date.parse(live.updatedAt) < 60000,
    'updatedAt taze');
  assert(live.bot.ping === 0, 'gateway yok: ping dürüstçe 0 (site "—" gösterir)');

  const firstGuild = guilds[0];
  if (firstGuild) {
    const setRes = await fetch(`${base}/api/guilds/${firstGuild.id}/settings`, {
      headers: { Authorization: `Bearer ${API_TOKEN}` },
    });
    const setBody = await setRes.json();
    assert(setRes.ok && setBody.settings && typeof setBody.settings === 'object',
      'ayar uç noktası token ile çalışır', setBody);
  }

  if (process.env.BRIDGE_SERVE === '1') {
    console.log(`\nKöprü açık: ${base} — sitede ?bridge=${base} ile açılır (durdurmak için Ctrl+C).`);
    console.log('Sonuç: ' + (process.exitCode ? 'BAŞARISIZ' : 'TÜM KONTROLLER GEÇTİ'));
    return;
  }

  await api.close();
  console.log('\nSonuç: ' + (process.exitCode ? 'BAŞARISIZ' : 'TÜM KONTROLLER GEÇTİ'));
})().catch((err) => {
  console.error('Sınar hata verdi:', err.message);
  process.exit(1);
});
