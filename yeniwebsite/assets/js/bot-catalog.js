/**
 * VYBot — Bot kataloğu + telemetri geçmişi
 * ---------------------------------------------------------------------------
 * İki ayrı gerçek kaynak var:
 *
 *  1) Katalog (komutlar + AI araçları): botun KENDİ kayıt defterinden DERLEME
 *     SIRASINDA üretilir (scripts/build-site-inventory.js → data/commands.js,
 *     data/ai-tools.js). Bot yeni bir komut kazanınca `npm run inventory` iki
 *     dosyayı da tazeler. Sitede elle tutulan liste yoktur. CI'da
 *     `npm run inventory:check` bu dosyaların bot kaydıyla aynı olduğunu
 *     doğrular; fark varsa iş akışı kırmızı olur.
 *
 *  2) Geçmiş (history): yalnızca ÇALIŞAN botun SQLite'a yazdığı günlük
 *     satırlardan gelir (live-data.json). Sinyal 15 dakikadan eskiyse grafik
 *     gizlenir; eski ölçüm güncelmiş gibi gösterilmez.
 */
import { COMMANDS, INVENTORY_META } from './data/commands.js';
import { AI_TOOLS } from './data/ai-tools.js';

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

  function renderList(ul, items, prefix, kind) {
    if (!ul) return 0;
    if (!Array.isArray(items) || !items.length) {
      ul.innerHTML = '<li class="v3-empty">' + esc(kind === 'command'
        ? L('Bot kaydında komut yok.', 'The bot registry has no commands.')
        : L('Bot kaydında AI aracı yok.', 'The bot registry has no AI tools.')) + '</li>';
      return 0;
    }
    const shown = items.slice(0, MAX_ITEMS);
    const lang = document.documentElement.lang === 'en' ? 'en' : 'tr';
    ul.innerHTML = shown.map((it) => {
      const desc = (it.desc && (it.desc[lang] || it.desc.tr)) || '';
      const meta = kind === 'command'
        ? ' title="' + esc(it.usage || '') + '"'
        : '';
      return '<li' + meta + '><code>' + esc(prefix + it.name) + '</code>' +
        (desc ? '<span>' + esc(desc) + '</span>' : '') + '</li>';
    }).join('') + (items.length > shown.length
      ? '<li class="v3-more">+' + (items.length - shown.length) + '</li>' : '');
    return items.length;
  }

  function setTone(el, tone, label) {
    if (!el) return;
    el.dataset.tone = tone;
    setText(el, label);
  }

  function renderCatalog(data, age) {
    const stale = !Number.isFinite(age) || age > STALE_MS;
    // Çalışan botun bildirdiği sayılar (varsa) — derleme kaydıyla karşılaştırma.
    const reported = (data && data.catalog) || {};
    const reportedCommands = Number.isFinite(reported.commandCount) ? reported.commandCount : null;
    const reportedTools = Number.isFinite(reported.toolCount) ? reported.toolCount : null;

    renderList(cmdList, COMMANDS, '/', 'command');
    renderList(toolList, AI_TOOLS, '', 'tool');
    setText(cmdCount, Number(INVENTORY_META.commandCount).toLocaleString('tr-TR'));
    setText(toolCount, Number(INVENTORY_META.aiToolCount).toLocaleString('tr-TR'));

    const drift = (reportedCommands !== null && reportedCommands !== INVENTORY_META.commandCount)
      || (reportedTools !== null && reportedTools !== INVENTORY_META.aiToolCount);

    if (drift) {
      // Bu bir hata sinyali: çalışan bot ile derlenmiş envanter ayrışmış.
      setTone(catState, 'stale', L('Katalog ayrıştı', 'Catalogue out of sync'));
      setText(catNote, L(
        `Çalışan bot ${reportedCommands ?? '—'} komut ve ${reportedTools ?? '—'} AI aracı bildiriyor; ` +
        `sitedeki derleme ${INVENTORY_META.commandCount} komut ve ${INVENTORY_META.aiToolCount} araç içeriyor. ` +
        'Yeni sürüm yayınlanınca iki taraf eşitlenir; sayı uydurulmaz.',
        `The running bot reports ${reportedCommands ?? '—'} commands and ${reportedTools ?? '—'} AI tools; ` +
        `the site build has ${INVENTORY_META.commandCount} commands and ${INVENTORY_META.aiToolCount} tools. ` +
        'They match again after the next release; no number is invented.'
      ));
      return;
    }

    if (stale) {
      setTone(catState, 'stale', L('Son bilinen katalog', 'Last known catalogue'));
      setText(catNote, L(
        `Son sinyal ${agoText(age)}. Liste botun kaynak kaydından derlendiği için geçerlidir; ` +
        'canlı sayaçlar güncel sinyal gelene kadar gösterilmez.',
        `Last signal ${agoText(age)}. The list is valid because it is built from the bot source registry; ` +
        'live counters stay hidden until a new signal arrives.'
      ));
      return;
    }

    setTone(catState, 'live', L('Bot kaydından derlendi', 'Built from the bot registry'));
    setText(catNote, L(
      'Bu liste elle yazılmaz: botun kendi komut kaydı ve AI araç tablosundan derlenir. ' +
      'Bot yeni bir komut kazandığında site derlemesi de onu alır; günlük denetim farkı yakalar.',
      'This list is not written by hand: it is built from the bot\'s own command registry and AI tool table. ' +
      'When the bot gains a command, the site build gains it too; a daily check catches any drift.'
    ));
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
    setText(histNote, L(
      'Çubuklar günlük farklardır: botun o gün eklediği komut ve AI yanıtı sayısı. Veriler botun SQLite telemetri tablosundan gelir.',
      'The bars are daily deltas: the commands and AI answers the bot added that day. The data comes from the bot\'s SQLite telemetry table.'
    ));
  }

  function fromLiveData() {
    // Çalışan botun API'si varsa önce o denenir; yoksa yayınlanan son sinyal.
    if (window.VybotBridge && typeof window.VybotBridge.loadLive === 'function') {
      return window.VybotBridge.loadLive().then((res) => res.data);
    }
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
      // Canlı sinyal yok: katalog yine de kaynaktan gelir, geçmiş gizlenir.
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
