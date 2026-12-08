'use strict';

const fs = require('fs');
const path = require('path');

const STATE_PATH = path.join(process.cwd(), 'data', 'telemetry-state.json');

function loadState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
  } catch {
    return { guilds: {}, events: [] };
  }
}

function saveState(state) {
  fs.mkdirSync(path.dirname(STATE_PATH), { recursive: true });
  fs.writeFileSync(STATE_PATH, JSON.stringify(state));
}

function hourKey(date) {
  const d = date || new Date();
  return d.toISOString().slice(0, 13);
}

function pushEvent(state, guildId, text) {
  state.events = state.events || [];
  state.events.unshift({ t: Date.now(), guildId: String(guildId), text: String(text).slice(0, 140) });
  state.events = state.events.slice(0, 40);
}

function guildBucket(state, guildId) {
  const id = String(guildId);
  if (!state.guilds[id]) {
    state.guilds[id] = {
      messages: {},
      voiceMs: 0,
      commands: 0,
      joins: 0,
      leaves: 0,
      leaderboard: [],
    };
  }
  return state.guilds[id];
}

function queryLevels(db) {
  const sqls = [
    'SELECT user_id AS id, xp, level FROM levels ORDER BY xp DESC LIMIT 15',
    'SELECT userId AS id, xp, level FROM levels ORDER BY xp DESC LIMIT 15',
    'SELECT id, xp, level FROM levels ORDER BY xp DESC LIMIT 15',
    'SELECT user_id AS id, total_xp AS xp, level FROM user_levels ORDER BY total_xp DESC LIMIT 15',
  ];
  for (const sql of sqls) {
    try {
      return db.prepare(sql).all();
    } catch {
      /* next */
    }
  }
  return [];
}

function findSqliteDb() {
  const candidates = [
    path.join(process.cwd(), 'src', 'database', 'db.js'),
    path.join(process.cwd(), 'src', 'database', 'database.js'),
  ];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    try {
      const mod = require(file);
      const db = mod.db || mod.database || mod;
      if (db && typeof db.prepare === 'function') return db;
    } catch {
      /* next */
    }
  }
  const roots = [process.cwd(), path.join(process.cwd(), 'data'), path.join(process.cwd(), 'src')];
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    let names = [];
    try {
      names = fs.readdirSync(root);
    } catch {
      continue;
    }
    for (const name of names) {
      if (!/\.(sqlite|sqlite3|db)$/i.test(name)) continue;
      try {
        const Database = require('better-sqlite3');
        return new Database(path.join(root, name), { readonly: true, fileMustExist: true });
      } catch {
        /* next */
      }
    }
  }
  return null;
}

function snapshotClient(client) {
  const state = loadState();
  const db = findSqliteDb();
  const rows = db ? queryLevels(db) : [];
  const xpMap = new Map(rows.map((r) => [String(r.id), r]));

  const work = [];
  for (const guild of client.guilds.cache.values()) {
    work.push(
      guild.members
        .fetch()
        .catch(() => null)
        .then(() => {
          const bucket = guildBucket(state, guild.id);
    const members = [...guild.members.cache.values()].filter((m) => m.user && !m.user.bot);
    const ranked = members
      .map((m) => {
        const row = xpMap.get(m.id);
        const sessionXp = (bucket.xp && bucket.xp[m.id]) || 0;
        const xp = (row ? Number(row.xp) || 0 : 0) + sessionXp;
        const level = row ? Number(row.level) || 0 : Math.floor(Math.sqrt(xp / 20));
        return {
          id: m.id,
          name: m.displayName || m.user.username,
          xp,
          level,
        };
      })
      .concat(
        Object.keys(bucket.xp || {})
          .filter((id) => !members.some((m) => m.id === id))
          .map((id) => {
            const xp = bucket.xp[id];
            return { id, name: (bucket.names && bucket.names[id]) || id, xp, level: Math.floor(Math.sqrt(xp / 20)) };
          })
      )
      .sort((a, b) => b.xp - a.xp || a.name.localeCompare(b.name))
      .slice(0, 15);
    bucket.leaderboard = ranked;
    bucket.memberCount = guild.memberCount || members.length;
    bucket.channels = guild.channels.cache.size;
    bucket.roles = guild.roles.cache.size;
    bucket.onlineMembers = members.filter((m) => m.presence && m.presence.status && m.presence.status !== 'offline').length;
    bucket.boosts = guild.premiumSubscriptionCount || 0;
    bucket.voiceNow = guild.members.cache.filter((m) => m.voice && m.voice.channelId).size;
        })
    );
  }
  return Promise.all(work).then(() => {
    state.updatedAt = new Date().toISOString();
    saveState(state);
  });
}

try {
  const { Client } = require('discord.js');
  if (!Client || Client.__vybotTelemetryHooked) {
    module.exports = {};
  } else {
    Client.__vybotTelemetryHooked = true;
    const origEmit = Client.prototype.emit;
    Client.prototype.emit = function hookedEmit(event, ...args) {
      try {
        if (event === 'ready') {
          const client = this;
          snapshotClient(client);
          setInterval(() => {
            try {
              snapshotClient(client);
            } catch {
              /* ignore */
            }
          }, 20000);
        }

        if (event === 'messageCreate') {
          const msg = args[0];
          if (msg && msg.guild && msg.author && !msg.author.bot) {
            const state = loadState();
            const bucket = guildBucket(state, msg.guild.id);
            const key = hourKey();
            bucket.messages[key] = (bucket.messages[key] || 0) + 1;
            if (msg.content && msg.content.startsWith('/')) bucket.commands += 1;
            bucket.xp = bucket.xp || {};
            bucket.names = bucket.names || {};
            bucket.xp[msg.author.id] = (bucket.xp[msg.author.id] || 0) + 5;
            bucket.names[msg.author.id] = (msg.member && msg.member.displayName) || msg.author.username;
            if (Object.keys(bucket.messages).length > 48) {
              const keys = Object.keys(bucket.messages).sort();
              keys.slice(0, keys.length - 48).forEach((k) => delete bucket.messages[k]);
            }
            saveState(state);
          }
        }

        if (event === 'interactionCreate') {
          const ix = args[0];
          if (ix && ix.guild && ix.isChatInputCommand && ix.isChatInputCommand()) {
            const state = loadState();
            guildBucket(state, ix.guild.id).commands += 1;
            pushEvent(state, ix.guild.id, '/' + (ix.commandName || 'command') + ' used');
            saveState(state);
          }
        }

        if (event === 'guildMemberAdd') {
          const member = args[0];
          if (member && member.guild) {
            const state = loadState();
            guildBucket(state, member.guild.id).joins += 1;
            pushEvent(state, member.guild.id, (member.user && member.user.username) + ' joined');
            saveState(state);
          }
        }

        if (event === 'guildMemberRemove') {
          const member = args[0];
          if (member && member.guild) {
            const state = loadState();
            guildBucket(state, member.guild.id).leaves += 1;
            pushEvent(state, member.guild.id, (member.user && member.user.username) + ' left');
            saveState(state);
          }
        }
      } catch {
        /* never break the bot */
      }
      return origEmit.call(this, event, ...args);
    };
    console.log('vybot telemetry hooks attached');
  }
} catch (err) {
  console.warn('vybot telemetry hooks skipped:', err && err.message);
}

module.exports = { loadState, STATE_PATH };
