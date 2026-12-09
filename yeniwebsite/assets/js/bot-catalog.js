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

  // Sayfa dili <html lang> ile belirlenir (i18n.js günceller).
  const L = (tr, en) => (document.documentElement.lang === 'en' ? en : tr);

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
  const DAY_LABELS_TR = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
  const DAY_LABELS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTHS_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
    'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  function agoText(ms) {
    const mins = Math.round(ms / 60000);
    if (mins < 1) return L('az önce', 'moments ago');
    if (mins < 60) return L(mins + ' dk önce', mins + ' min ago');
    if (mins < 1440) return L(Math.round(mins / 60) + ' sa önce', Math.round(mins / 60) + ' h ago');
    return L(Math.round(mins / 1440) + ' gün önce', Math.round(mins / 1440) + ' d ago');
  }

  function renderList(ul, items, prefix) {
    if (!ul) return 0;
    if (!Array.isArray(items) || !items.length) {
      ul.innerHTML = '<li class="v3-empty">' + esc(prefix === '/'
        ? L('Bot henüz komut bildirmedi.', 'The bot has not reported commands yet.')
        : L('Bot henüz araç bildirmedi.', 'The bot has not reported tools yet.')) + '</li>';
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
      setTone(catState, 'stale', L('Katalog yok', 'No catalogue'));
      setText(catNote, L('Bot bu pakette katalog bildirmedi; liste uydurulmadı.',
        'The bot reported no catalogue in this payload; the list was not invented.'));
      return;
    }
    if (stale) {
      setTone(catState, 'stale', L('Son bilinen katalog', 'Last known catalogue'));
      setText(catNote, L(
        'Son sinyal ' + agoText(age) + '. Katalog botun son bildirdiği hâli; yeni sürüm yayınlanınca güncellenir.',
        'Last signal ' + agoText(age) + '. This is the catalogue the bot reported last; it updates with a new release.'
      ));
    } else {
      setTone(catState, 'live', L('Canlı katalog', 'Live catalogue'));
      setText(catNote, L(
        'Liste botun kendi komut kaydından ve AI araç tablosundan gelir; sitede elle tutulmaz.',
        'The list comes from the bot\'s own command registry and AI tool table; it is not kept by hand on the site.'
      ));
    }
  }

  function dayLabel(day) {
    const d = new Date(day + 'T00:00:00Z');
    if (Number.isNaN(d.getTime())) return day;
    const names = document.documentElement.lang === 'en' ? DAY_LABELS_EN : DAY_LABELS_TR;
    return names[d.getUTCDay()] + ' ' + String(d.getUTCDate());
  }

  // Uzun biçim: "8 Aralık 2026" / "8 December 2026" — notlarda kullanılır.
  function fullDay(day) {
    const d = new Date(day + 'T00:00:00Z');
    if (Number.isNaN(d.getTime())) return day;
    const months = document.documentElement.lang === 'en' ? MONTHS_EN : MONTHS_TR;
    return d.getUTCDate() + ' ' + months[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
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
          ? L('Sinyal güncel olmadığı için geçmiş gizlendi. Bot yeni veri yayınladığında grafik geri gelir.',
            'The history is hidden because the signal is not current. The chart returns when the bot publishes new data.')
          : L('Henüz günlük kayıt yok. Bot ilk senkronunu yazdığında geçmiş burada görünür.',
            'No daily row yet. The history appears here after the bot writes its first sync.');
      }
      setTone(histState, 'stale', stale ? L('Veri güncel değil', 'Data is not current') : L('Kayıt yok', 'No records'));
      setText(histTotals, '');
      setText(histNote, L('Geçmiş uydurulmaz; yalnızca botun SQLite\'a yazdığı günlük satırlar gösterilir.',
        'The history is not invented; only the daily rows the bot writes to SQLite are shown.'));
      return;
    }

    const points = history.slice(-14);
    const max = Math.max(1, ...points.map((p) => Math.max(p.dailyCommands || 0, p.dailyAiRequests || 0)));
    const totalCommands = points.reduce((s, p) => s + (p.dailyCommands || 0), 0);
    const totalAi = points.reduce((s, p) => s + (p.dailyAiRequests || 0), 0);

    // Henüz hiç kullanım yokken koca boş grafik gösterme: kaydın başladığını
    // söyleyen kompakt bir durum göster (sayı uydurulmaz).
    if (totalCommands === 0 && totalAi === 0 && points.length < 3) {
      if (chart) chart.hidden = true;
      if (emptyBox) {
        emptyBox.hidden = false;
        emptyBox.innerHTML = esc(L(
          'Kayıt başladı: ' + fullDay(points[0].day) + '. Bot ilk komutu çalıştırdığında ve ilk AI yanıtını verdiğinde grafik burada büyür.',
          'Recording started on ' + fullDay(points[0].day) + '. The chart grows here after the bot runs its first command and gives its first AI answer.'
        ));
      }
      if (histTotals) {
        histTotals.textContent = L(
          points.length + ' gün kayıtlı · henüz kullanım yok · ' + (points[points.length - 1].members || 0) + ' üye',
          points.length + ' days recorded · no usage yet · ' + (points[points.length - 1].members || 0) + ' members'
        );
      }
      setTone(histState, 'live', L('Sayım başladı', 'Counting started'));
      setText(histNote, L(
        'Geçmiş uydurulmaz; yalnızca botun SQLite\'a yazdığı günlük satırlar gösterilir.',
        'The history is not invented; only the daily rows the bot writes to SQLite are shown.'
      ));
      return;
    }

    if (chart) {
      chart.hidden = false;
      chart.innerHTML = points.map((p) => {
        const c = p.dailyCommands || 0;
        const a = p.dailyAiRequests || 0;
        const title = dayLabel(p.day) + ' · ' + c + L(' komut · ', ' commands · ') + a +
          L(' AI yanıtı · ', ' AI answers · ') + (p.members || 0) + L(' üye', ' members');
        return '<div class="v3-bar-col" title="' + esc(title) + '">' +
          '<div class="v3-bar-pair">' +
          '<span class="v3-bar v3-bar-cmd" style="height:' + Math.max(2, Math.round(c / max * 100)) + '%"></span>' +
          '<span class="v3-bar v3-bar-ai" style="height:' + Math.max(2, Math.round(a / max * 100)) + '%"></span>' +
          '</div>' +
          '<span class="v3-bar-day">' + esc(dayLabel(p.day)) + '</span>' +
          '</div>';
      }).join('');
      chart.setAttribute('role', 'img');
      chart.setAttribute('aria-label', L(
        'Son ' + points.length + ' gün: ' + totalCommands + ' komut, ' + totalAi + ' AI yanıtı',
        'Last ' + points.length + ' days: ' + totalCommands + ' commands, ' + totalAi + ' AI answers'
      ));
    }

    if (histTotals) {
      histTotals.textContent = L(
        points.length + ' gün · ' + totalCommands + ' komut · ' + totalAi + ' AI yanıtı',
        points.length + ' days · ' + totalCommands + ' commands · ' + totalAi + ' AI answers'
      );
    }
    setTone(histState, 'live', L('Canlı geçmiş', 'Live history'));
    if (totalCommands === 0 && totalAi === 0) {
      // Sıfır çubuk “bozuk” görünmesin: kaydın ne zaman başladığını açıkça yaz.
      setText(histNote, L(
        'Sayım ' + fullDay(points[0].day) + ' tarihinde başladı. Botun ilk komutu ve ilk AI yanıtından sonra çubuklar burada büyür; geçmiş uydurulmaz.',
        'Counting started on ' + fullDay(points[0].day) + '. The bars grow here after the bot\'s first command and first AI answer; the history is not invented.'
      ));
    } else {
      setText(histNote, L(
        'Çubuklar günlük farklardır: botun o gün eklediği komut ve AI yanıtı sayısı. Veriler botun SQLite telemetri tablosundan gelir.',
        'The bars are daily deltas: the commands and AI answers the bot added that day. The data comes from the bot\'s SQLite telemetry table.'
      ));
    }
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

  // Dil düğmesine basılınca metinleri yeni dilde yeniden yaz.
  document.addEventListener('click', (e) => {
    if (e.target && e.target.closest && e.target.closest('#lang-toggle')) setTimeout(run, 60);
  });

  run();
  setInterval(() => { if (!document.hidden) run(); }, REFRESH_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) run(); });
})();
