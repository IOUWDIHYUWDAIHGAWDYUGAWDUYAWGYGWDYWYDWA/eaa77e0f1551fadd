/**
 * VYBot — Canlı telemetri şeridi
 * ---------------------------------------------------------------------------
 * Sayılar UYDURULMAZ. Bottan gelen live-data.json okunur:
 *   { updatedAt, bot: { guildCount, ping, telemetry: { commands, aiRequests,
 *     messages, uptimeSeconds, boots, lastBootAt, topTools } }, guilds: { ... } }
 *
 * Sayaçlar SQLite'ta tutulduğu için bot yeniden başlasa da sıfırlanmaz;
 * "boots" alanı bu kalıcılığın sitedeki kanıtıdır.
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

  // Sayfa dili <html lang> ile belirlenir (i18n.js günceller).
  const L = (tr, en) => (document.documentElement.lang === 'en' ? en : tr);

  const state = {
    dot: $('state'),
    guilds: $('guilds'),
    members: $('members'),
    commands: $('commands'),
    ai: $('ai'),
    uptime: $('uptime'),
    ping: $('ping'),
    boots: $('boots'),
    updated: $('updated'),
    note: $('note'),
    topCommands: $('topCommands'),
    topTools: $('topTools'),
    usageMeta: $('usageMeta'),
  };

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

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
    if (mins < 1) return L('az önce', 'moments ago');
    if (mins < 60) return L(`${mins} dk önce`, `${mins} min ago`);
    if (mins < 1440) return L(`${Math.round(mins / 60)} sa önce`, `${Math.round(mins / 60)} h ago`);
    return L(`${Math.round(mins / 1440)} gün önce`, `${Math.round(mins / 1440)} d ago`);
  }

  function humanUptime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return null;
    const d = Math.floor(sec / 86400);
    const h = Math.floor((sec % 86400) / 3600);
    const m = Math.floor((sec % 3600) / 60);
    if (d > 0) return L(`${d} gün ${h} sa`, `${d} d ${h} h`);
    if (h > 0) return L(`${h} sa ${m} dk`, `${h} h ${m} min`);
    if (m < 1) return L('<1 dk', '<1 min');
    return L(`${m} dk`, `${m} min`);
  }

  // Kullanım listesi: yalnızca botun saydığı gerçek adlar gösterilir.
  function renderUsageList(el, items, prefix, emptyText) {
    if (!el) return;
    if (!Array.isArray(items) || !items.length) {
      el.innerHTML = '<li class="v3-usage-empty">' + esc(emptyText) + '</li>';
      return;
    }
    el.innerHTML = items.map((it) =>
      '<li><code>' + esc(prefix + it.name) + '</code><span>' + Number(it.count).toLocaleString('tr-TR') + '</span></li>'
    ).join('');
  }

  function bootsText(boots) {
    if (!Number.isFinite(boots) || boots < 1) return '';
    return L(`${boots} kez yeniden başladı · sayaçlar korundu`,
      `${boots} restarts · counters kept`);
  }

  function render(payload, source) {
    const via = window.VybotBridge && source ? window.VybotBridge.sourceLabel(source) : '';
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

    const topCommands = Array.isArray(telemetry.topCommands) ? telemetry.topCommands : [];
    const topTools = Array.isArray(telemetry.topTools) ? telemetry.topTools : [];
    const lastSeen = telemetry.lastSeenAt ? Date.parse(telemetry.lastSeenAt) : NaN;

    renderUsageList(state.topCommands, topCommands, '/', L(
      'Henüz komut çalışmadı. İlk gerçek komuttan sonra burada görünür.',
      'No command has run yet. It appears here after the first real command.'
    ));
    renderUsageList(state.topTools, topTools, '', L(
      'Henüz AI aracı çağrılmadı.',
      'No AI tool has been called yet.'
    ));
    setText(state.usageMeta, Number.isFinite(lastSeen)
      ? L(
        (Number(telemetry.commandKinds) || topCommands.length) + ' komut türü · ' +
          (Number(telemetry.toolCalls) || 0) + ' AI araç çağrısı · son kullanım ' + agoText(Date.now() - lastSeen),
        (Number(telemetry.commandKinds) || topCommands.length) + ' command types · ' +
          (Number(telemetry.toolCalls) || 0) + ' AI tool calls · last use ' + agoText(Date.now() - lastSeen)
      )
      : L('Henüz kayıtlı kullanım yok.', 'No recorded use yet.'));

    const up = humanUptime(telemetry.uptimeSeconds ?? bot.uptimeSeconds);
    setText(state.uptime, up ? L(`Çalışma süresi ${up}`, `Uptime ${up}`) : L('Çalışma süresi —', 'Uptime —'));
    setText(state.ping, Number.isFinite(bot.ping) && bot.ping > 0
      ? L(`Gecikme ${Math.round(bot.ping)} ms`, `Latency ${Math.round(bot.ping)} ms`)
      : L('Gecikme —', 'Latency —'));
    setText(state.boots, bootsText(telemetry.boots));
    setText(state.updated, Number.isFinite(updatedAt)
      ? L(`Son sinyal ${agoText(age)}`, `Last signal ${agoText(age)}`)
      : L('Son sinyal yok', 'No signal yet'));

    if (age > STALE_MS) {
      // Bayat sayıyı “güncel” gibi göstermemek için rakamlar gizlenir.
      ['guilds', 'members', 'commands', 'ai'].forEach((k) => setText(state[k], '—'));
      setText(state.uptime, L('Çalışma süresi —', 'Uptime —'));
      setText(state.ping, L('Gecikme —', 'Latency —'));
      setText(state.boots, '');
      renderUsageList(state.topCommands, [], '/', L('Veri güncel olmadığı için gizlendi.', 'Hidden because the data is not current.'));
      renderUsageList(state.topTools, [], '', L('Veri güncel olmadığı için gizlendi.', 'Hidden because the data is not current.'));
      setText(state.usageMeta, '');
      setTone('stale');
      setText(state.dot, L('Veri güncel değil', 'Data is not current'));
      setText(
        state.note,
        L(
          `Son sinyal ${agoText(age)}. Bot yeni bir sinyal yayınlayana kadar sayı göstermiyoruz; eski rakamları güncelmiş gibi sunmuyoruz.`,
          `Last signal ${agoText(age)}. We show no numbers until the bot publishes a new signal; we do not present old figures as current.`
        )
      );
    } else {
      setTone('live');
      setText(state.dot, L('Canlı bağlantı', 'Live connection'));
      setText(
        state.note,
        L(
          'Bu sayılar botun kendi sayaçlarından gelir. Sayaçlar SQLite\'ta saklanır: bot yeniden başladığında da toplamlar korunur.' + (via ? ' ' + via + '.' : ''),
          'These numbers come from the bot\'s own counters. The counters live in SQLite, so the totals are kept when the bot restarts.' + (via ? ' ' + via + '.' : '')
        )
      );
    }
  }

  function clear(message) {
    ['guilds', 'members', 'commands', 'ai'].forEach((k) => setText(state[k], '—'));
    setText(state.uptime, L('Çalışma süresi —', 'Uptime —'));
    setText(state.ping, L('Gecikme —', 'Latency —'));
    setText(state.boots, '');
    renderUsageList(state.topCommands, [], '/', L('Veri yok.', 'No data.'));
    renderUsageList(state.topTools, [], '', L('Veri yok.', 'No data.'));
    setText(state.usageMeta, '');
    setText(state.updated, L('Son sinyal yok', 'No signal yet'));
    setTone('offline');
    setText(state.dot, L('Bağlantı yok', 'No connection'));
    setText(state.note, message);
  }

  // Kaynak sırası: çalışan botun API'si → botun yayınladığı son sinyal.
  // Hangi kaynağın kullanıldığı ekranda yazılır (uydurma yok).
  function fromLiveData() {
    if (window.VybotBridge && typeof window.VybotBridge.loadLive === 'function') {
      return window.VybotBridge.loadLive();
    }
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
    ]).then((data) => ({ data, source: 'snapshot' }));
  }

  let busy = false;

  async function run() {
    if (busy) return;
    busy = true;
    try {
      const res = await fromLiveData();
      render(res.data, res.source);
    } catch (e) {
      clear(L(
        'Bot sinyali okunamadı. Tahmini sayı göstermek yerine hiç sayı gösterilmiyor.',
        'The bot signal could not be read. We show no numbers instead of an estimate.'
      ));
    } finally {
      busy = false;
    }
  }

  // Dil düğmesine basılınca metinleri yeni dilde yeniden yaz.
  document.addEventListener('click', (e) => {
    if (e.target && e.target.closest && e.target.closest('#lang-toggle')) setTimeout(run, 60);
  });

  run();
  setInterval(() => {
    if (!document.hidden) run();
  }, REFRESH_MS);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) run();
  });
})();
