/**
 * VYBot — Bot kataloğu + telemetri geçmişi
 * ---------------------------------------------------------------------------
 * Kaynak: botun canlı veri paketi (version 5+)
 *   catalog.commands  : botun belleğine yüklediği slash komutları (ad + açıklama)
 *   catalog.aiTools   : AI'nın gerçekten çağırabildiği araçlar
 *   history[]         : son 14 günün günlük sayaçları
 *
 * Kural: hiçbir liste veya sayı elle yazılmaz. Veri yoksa boş durum gösterilir,
 * sinyal 15 dakikadan eskiyse sayılar gizlenir ve "veri güncel değil" denir.
 */
(() => {
  'use strict';

  const cfg = window.VYBOT_CONFIG || {};
  const catBand = document.querySelector('[data-catalog-band]');
  const histBand = document.querySelector('[data-history-band]');
  if (!catBand && !histBand) return;

  const STALE_MS = 15 * 60 * 1000;
  const REFRESH_MS = 5 * 60 * 1000;

  const q = (band, sel) => (band ? band.querySelector(sel) : null);
  const setText = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };

  const cmdList = q(catBand, '[data-catalog-list="commands"]');
  const toolList = q(catBand, '[data-catalog-list="tools"]');
  const cmdCount = q(catBand, '[data-catalog="commandCount"]');
  const toolCount = q(catBand, '[data-catalog="toolCount"]');
  const catNote = q(catBand, '[data-catalog="note"]');
  const catState = q(catBand, '[data-catalog="state"]');

  const chart = q(histBand, '[data-history-chart]');
  const emptyBox = q(histBand, '[data-history-empty]');
  const histNote = q(histBand, '[data-history="note"]');
  const histState = q(histBand, '[data-history="state"]');
  const histTotals = q(histBand, '[data-history="totals"]');

  const MAX_ITEMS = 48;
  const DAY_LABELS = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  function agoText(ms) {
    const mins = Math.round(ms / 60000);
    if (mins < 1) return 'az önce';
    if (mins < 60) return mins + ' dk önce';
    if (mins < 1440) return Math.round(mins / 60) + ' sa önce';
    return Math.round(mins / 1440) + ' gün önce';
  }

  function renderList(ul, items, prefix) {
    if (!ul) return 0;
    if (!Array.isArray(items) || !items.length) {
      ul.innerHTML = '<li class="v3-empty">' + esc(prefix === '/' ? 'Bot henüz komut bildirmedi.' : 'Bot henüz araç bildirmedi.') + '</li>';
      return 0;
    }
    const shown = items.slice(0, MAX_ITEMS);
    ul.innerHTML = shown.map((it) => (
      '<li><code>' + esc(prefix + it.name) + '</code>' +
      (it.description ? '<span>' + esc(it.description) + '</span>' : '') + '</li>'
    )).join('') + (items.length > shown.length
      ? '<li class="v3-more">+' + (items.length - shown.length) + '</li>' : '');
    return items.length;
  }

  function setTone(el, tone, label) {
    if (!el) return;
    el.dataset.tone = tone;
    setText(el, label);
  }

  function renderCatalog(data, age) {
    const catalog = (data && data.catalog) || {};
    const commands = Array.isArray(catalog.commands) ? catalog.commands : [];
    const tools = Array.isArray(catalog.aiTools) ? catalog.aiTools : [];
    const stale = !Number.isFinite(age) || age > STALE_MS;

    renderList(cmdList, commands, '/');
    renderList(toolList, tools, '');
    setText(cmdCount, commands.length ? commands.length.toLocaleString('tr-TR') : '—');
    setText(toolCount, tools.length ? tools.length.toLocaleString('tr-TR') : '—');

    if (!commands.length && !tools.length) {
      setTone(catState, 'stale', 'Katalog yok');
      setText(catNote, 'Bot bu pakette katalog bildirmedi; liste uydurulmadı.');
      return;
    }
    if (stale) {
      setTone(catState, 'stale', 'Son bilinen katalog');
      setText(catNote, 'Son sinyal ' + agoText(age) + '. Katalog botun son bildirdiği hâli; yeni sürüm yayınlanınca güncellenir.');
    } else {
      setTone(catState, 'live', 'Canlı katalog');
      setText(catNote, 'Liste botun kendi komut kaydından ve AI araç tablosundan gelir; sitede elle tutulmaz.');
    }
  }

  function dayLabel(day) {
    const d = new Date(day + 'T00:00:00Z');
    if (Number.isNaN(d.getTime())) return day;
    return DAY_LABELS[d.getUTCDay()] + ' ' + String(d.getUTCDate());
  }

  function renderHistory(data, age) {
    const history = (data && Array.isArray(data.history)) ? data.history : [];
    const stale = !Number.isFinite(age) || age > STALE_MS;

    if (chart) chart.innerHTML = '';
    if (emptyBox) emptyBox.hidden = true;

    if (stale || !history.length) {
      if (chart) chart.hidden = true;
      if (emptyBox) {
        emptyBox.hidden = false;
        emptyBox.textContent = stale
          ? 'Sinyal güncel olmadığı için geçmiş gizlendi. Bot yeni veri yayınladığında grafik geri gelir.'
          : 'Henüz günlük kayıt yok. Bot ilk senkronunu yazdığında geçmiş burada görünür.';
      }
      setTone(histState, 'stale', stale ? 'Veri güncel değil' : 'Kayıt yok');
      setText(histTotals, '');
      setText(histNote, 'Geçmiş uydurulmaz; yalnızca botun SQLite\'a yazdığı günlük satırlar gösterilir.');
      return;
    }

    const points = history.slice(-14);
    const max = Math.max(1, ...points.map((p) => Math.max(p.dailyCommands || 0, p.dailyAiRequests || 0)));
    const totalCommands = points.reduce((s, p) => s + (p.dailyCommands || 0), 0);
    const totalAi = points.reduce((s, p) => s + (p.dailyAiRequests || 0), 0);

    if (chart) {
      chart.hidden = false;
      chart.innerHTML = points.map((p) => {
        const c = p.dailyCommands || 0;
        const a = p.dailyAiRequests || 0;
        const title = dayLabel(p.day) + ' · ' + c + ' komut · ' + a + ' AI yanıtı · ' + (p.members || 0) + ' üye';
        return '<div class="v3-bar-col" title="' + esc(title) + '">' +
          '<div class="v3-bar-pair">' +
          '<span class="v3-bar v3-bar-cmd" style="height:' + Math.max(2, Math.round(c / max * 100)) + '%"></span>' +
          '<span class="v3-bar v3-bar-ai" style="height:' + Math.max(2, Math.round(a / max * 100)) + '%"></span>' +
          '</div>' +
          '<span class="v3-bar-day">' + esc(dayLabel(p.day)) + '</span>' +
          '</div>';
      }).join('');
      chart.setAttribute('role', 'img');
      chart.setAttribute('aria-label', 'Son ' + points.length + ' gün: ' + totalCommands + ' komut, ' + totalAi + ' AI yanıtı');
    }

    if (histTotals) {
      histTotals.textContent = points.length + ' gün · ' + totalCommands + ' komut · ' + totalAi + ' AI yanıtı';
    }
    setTone(histState, 'live', 'Canlı geçmiş');
    setText(histNote, 'Çubuklar günlük farklardır: botun o gün eklediği komut ve AI yanıtı sayısı. Veriler botun SQLite telemetri tablosundan gelir.');
  }

  function fromLiveData() {
    if (!cfg.liveDataUrl) return Promise.reject(new Error('no url'));
    const url = cfg.liveDataUrl + (cfg.liveDataUrl.includes('?') ? '&' : '?') + '_=' + Date.now();
    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), cfg.liveDataTimeoutMs || 8000));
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
      const data = await fromLiveData();
      const at = data && data.updatedAt ? Date.parse(data.updatedAt) : NaN;
      const age = Number.isFinite(at) ? Date.now() - at : NaN;
      renderCatalog(data, age);
      renderHistory(data, age);
    } catch (e) {
      renderCatalog({}, NaN);
      renderHistory({}, NaN);
    } finally {
      busy = false;
    }
  }

  run();
  setInterval(() => { if (!document.hidden) run(); }, REFRESH_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) run(); });
})();
