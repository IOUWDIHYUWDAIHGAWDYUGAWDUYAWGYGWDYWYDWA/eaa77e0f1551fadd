/**
 * VYBot — Canlı telemetri şeridi
 * ---------------------------------------------------------------------------
 * Sayılar UYDURULMAZ. Bottan gelen live-data.json okunur:
 *   { updatedAt, bot: { guildCount, ping, telemetry: { commands, aiRequests,
 *     messages, uptimeSeconds, topTools } }, guilds: { ... memberCount } }
 *
 * Veri yoksa veya 15 dakikadan eskiyse sayı gösterilmez; açık bir durum yazılır.
 * 30 saniyede bir sessiz yenileme yapar, sekme gizliyken istek atmaz.
 */
(() => {
  'use strict';

  const cfg = window.VYBOT_CONFIG || {};
  const band = document.querySelector('[data-live-band]');
  if (!band) return;

  const STALE_MS = 15 * 60 * 1000;
  const REFRESH_MS = 30000;
  const $ = (name) => band.querySelector(`[data-live="${name}"]`);

  const state = {
    dot: $('state'),
    guilds: $('guilds'),
    members: $('members'),
    commands: $('commands'),
    ai: $('ai'),
    uptime: $('uptime'),
    ping: $('ping'),
    updated: $('updated'),
    note: $('note'),
  };

  function tr(n) {
    return Number(n).toLocaleString('tr-TR');
  }

  function setText(el, value) {
    if (el && el.textContent !== value) el.textContent = value;
  }

  function setTone(tone) {
    if (!state.dot) return;
    state.dot.dataset.tone = tone;
  }

  function agoText(ms) {
    const mins = Math.max(0, Math.round(ms / 60000));
    if (mins < 1) return 'az önce';
    if (mins < 60) return `${mins} dk önce`;
    if (mins < 1440) return `${Math.round(mins / 60)} sa önce`;
    return `${Math.round(mins / 1440)} gün önce`;
  }

  function humanUptime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return null;
    const d = Math.floor(sec / 86400);
    const h = Math.floor((sec % 86400) / 3600);
    const m = Math.floor((sec % 3600) / 60);
    if (d > 0) return `${d} gün ${h} sa`;
    if (h > 0) return `${h} sa ${m} dk`;
    if (m < 1) return '<1 dk';
    return `${m} dk`;
  }

  function render(payload) {
    const bot = (payload && payload.bot) || {};
    const guilds = Object.values((payload && payload.guilds) || {});
    const telemetry = bot.telemetry || {};
    const updatedAt = payload && payload.updatedAt ? Date.parse(payload.updatedAt) : NaN;
    const age = Number.isFinite(updatedAt) ? Date.now() - updatedAt : Infinity;

    const totalMembers = guilds.reduce((sum, g) => sum + (Number(g.memberCount) || 0), 0);
    const guildCount = Number.isFinite(bot.guildCount) ? bot.guildCount : guilds.length;
    const hasGuildData = guildCount > 0 || guilds.length > 0;

    if (hasGuildData) {
      setText(state.guilds, tr(guildCount || guilds.length));
      setText(state.members, tr(totalMembers));
    }
    if (Number.isFinite(telemetry.commands)) setText(state.commands, tr(telemetry.commands));
    if (Number.isFinite(telemetry.aiRequests)) setText(state.ai, tr(telemetry.aiRequests));

    const up = humanUptime(telemetry.uptimeSeconds ?? bot.uptimeSeconds);
    setText(state.uptime, up ? `Çalışma süresi ${up}` : 'Çalışma süresi —');
    setText(state.ping, Number.isFinite(bot.ping) && bot.ping > 0 ? `Gecikme ${Math.round(bot.ping)} ms` : 'Gecikme —');
    setText(state.updated, Number.isFinite(updatedAt) ? `Son sinyal ${agoText(age)}` : 'Son sinyal yok');

    if (age > STALE_MS) {
      // Bayat sayıyı “güncel” gibi göstermemek için rakamlar gizlenir.
      ['guilds', 'members', 'commands', 'ai'].forEach((k) => setText(state[k], '—'));
      setText(state.uptime, 'Çalışma süresi —');
      setText(state.ping, 'Gecikme —');
      setTone('stale');
      setText(state.dot, 'Veri güncel değil');
      setText(
        state.note,
        `Son sinyal ${agoText(age)}. Bot yeni bir sinyal yayınlayana kadar sayı göstermiyoruz; eski rakamları güncelmiş gibi sunmuyoruz.`
      );
    } else {
      setTone('live');
      setText(state.dot, 'Canlı bağlantı');
      setText(
        state.note,
        'Bu sayılar botun kendi sayaçlarından gelir: komut, AI yanıtı ve mesaj toplamları yeniden başlatmaya kadar birikir.'
      );
    }
  }

  function clear(message) {
    ['guilds', 'members', 'commands', 'ai'].forEach((k) => setText(state[k], '—'));
    setText(state.uptime, 'Çalışma süresi —');
    setText(state.ping, 'Gecikme —');
    setText(state.updated, 'Son sinyal yok');
    setTone('offline');
    setText(state.dot, 'Bağlantı yok');
    setText(state.note, message);
  }

  function fromLiveData() {
    if (!cfg.liveDataUrl) return Promise.reject(new Error('liveDataUrl tanımlı değil'));
    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), cfg.liveDataTimeoutMs || 8000));
    // Cache-buster: raw.githubusercontent.com ayni URL'yi dakikalarca cache'liyor.
    const url = cfg.liveDataUrl + (cfg.liveDataUrl.includes('?') ? '&' : '?') + '_=' + Date.now();
    return Promise.race([
      fetch(url, { cache: 'no-store' }).then((r) => {
        if (!r.ok) throw new Error('http ' + r.status);
        return r.json();
      }),
      timeout,
    ]);
  }

  let busy = false;

  async function run() {
    if (busy) return;
    busy = true;
    try {
      render(await fromLiveData());
    } catch (e) {
      clear('Bot sinyali okunamadı. Tahmini sayı göstermek yerine hiç sayı gösterilmiyor.');
    } finally {
      busy = false;
    }
  }

  run();
  setInterval(() => {
    if (!document.hidden) run();
  }, REFRESH_MS);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) run();
  });
})();
