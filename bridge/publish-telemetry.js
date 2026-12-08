'use strict';

const fs = require('fs');
const path = require('path');
const { readJsonFile, writeJsonFile } = require('./github-file');

const STATE_PATH = path.join(process.cwd(), 'data', 'telemetry-state.json');
const INTERVAL_MS = 25000;

function loadState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
  } catch {
    return { guilds: {}, events: [] };
  }
}

function hourBars(messages) {
  const out = [];
  const now = Date.now();
  for (let i = 23; i >= 0; i--) {
    const d = new Date(now - i * 3600000);
    const key = d.toISOString().slice(0, 13);
    out.push({ h: d.getHours(), n: Number((messages && messages[key]) || 0) });
  }
  return out;
}

async function tick() {
  const local = loadState();
  let prev = { guilds: {} };
  try {
    prev = (await readJsonFile('telemetry.json')).json || { guilds: {} };
  } catch {
    prev = { guilds: {} };
  }

  const guilds = {};
  const ids = new Set([...Object.keys(local.guilds || {}), ...Object.keys(prev.guilds || {})]);
  for (const id of ids) {
    const cur = (local.guilds && local.guilds[id]) || {};
    const old = (prev.guilds && prev.guilds[id]) || {};
    const growth = Array.isArray(old.growth) ? old.growth.slice() : [];
    const members = cur.memberCount != null ? cur.memberCount : old.memberCount;
    const last = growth[growth.length - 1];
    const shouldPush =
      members != null &&
      (!last || last.v !== members || Date.now() - last.t > 10 * 60 * 1000);
    if (shouldPush) growth.push({ t: Date.now(), v: members });
    while (growth.length > 96) growth.shift();

    guilds[id] = {
      memberCount: members,
      channels: cur.channels != null ? cur.channels : old.channels,
      roles: cur.roles != null ? cur.roles : old.roles,
      onlineMembers: cur.onlineMembers || 0,
      boosts: cur.boosts || 0,
      voiceNow: cur.voiceNow || 0,
      voiceMs: cur.voiceMs || 0,
      commands: cur.commands || old.commands || 0,
      joins: cur.joins || 0,
      leaves: cur.leaves || 0,
      messages24h: hourBars(cur.messages).reduce((a, b) => a + b.n, 0),
      activity: hourBars(cur.messages),
      growth,
      leaderboard: Array.isArray(cur.leaderboard) && cur.leaderboard.length ? cur.leaderboard : old.leaderboard || [],
    };
  }

  const payload = {
    updatedAt: new Date().toISOString(),
    events: local.events || prev.events || [],
    guilds,
  };

  let sha;
  try {
    sha = (await readJsonFile('telemetry.json')).sha;
  } catch {
    sha = undefined;
  }
  await writeJsonFile('telemetry.json', payload, 'chore: dashboard telemetry', sha);
  console.log('telemetry.json published');
}

setInterval(() => {
  tick().catch((err) => console.warn('telemetry publish:', err.message));
}, INTERVAL_MS);

tick().catch((err) => console.warn('telemetry publish:', err.message));
