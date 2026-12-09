/**
 * VYBot — Bot köprüsü (site → çalışan bot)
 * ---------------------------------------------------------------------------
 * Tek iş: canlı veriyi GETİR. İki kaynak sırayla denenir:
 *   1) Çalışan botun kendi HTTP API'si: <botApiUrl>/api/live  (anlık)
 *   2) Botun live-data dalına yazdığı son sinyal: cfg.liveDataUrl (5 dakikada bir)
 *
 * Sayı üretmez, tahmin etmez. İki kaynak da yoksa hata döner; çağıran taraf
 * boş durum gösterir.
 *
 * Kaynak etiketi UI'da gösterilir:
 *   source === 'api'      → botun canlı API'si
 *   source === 'snapshot' → botun yayınladığı son sinyal
 */
(function () {
  'use strict';

  const cfg = window.VYBOT_CONFIG || {};
  const trim = (u) => String(u || '').trim().replace(/\/+$/, '');

  function withBuster(url) {
    return url + (url.includes('?') ? '&' : '?') + '_=' + Date.now();
  }

  async function getJSON(url, timeoutMs) {
    const started = Date.now();
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller
      ? setTimeout(() => controller.abort(), timeoutMs)
      : null;
    try {
      const res = await fetch(withBuster(url), {
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal: controller ? controller.signal : undefined,
      });
      if (!res.ok) throw new Error('http ' + res.status);
      const data = await res.json();
      if (!data || typeof data !== 'object') throw new Error('bad payload');
      data.__bridgeMs = Date.now() - started;
      return data;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function looksLive(data) {
    if (!data || typeof data !== 'object') return false;
    return Boolean(data.bot || data.guilds || data.updatedAt);
  }

  /**
   * @returns {Promise<{data: object, source: 'api'|'snapshot', url: string, ms: number}>}
   */
  async function loadLive(options) {
    const opts = options || {};
    const timeoutMs = Number(opts.timeoutMs || cfg.liveDataTimeoutMs || 8000);
    const apiBase = trim(opts.apiBase || cfg.botApiUrl || '');
    const attempts = [];

    if (apiBase) attempts.push({ source: 'api', url: apiBase + '/api/live' });
    if (cfg.liveDataUrl) attempts.push({ source: 'snapshot', url: cfg.liveDataUrl });

    if (!attempts.length) throw new Error('no live source configured');

    let lastError = null;
    for (const attempt of attempts) {
      try {
        const data = await getJSON(attempt.url, timeoutMs);
        if (!looksLive(data)) throw new Error('empty payload');
        return { data, source: attempt.source, url: attempt.url, ms: data.__bridgeMs || 0 };
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError || new Error('all sources failed');
  }

  function sourceLabel(source, lang) {
    const tr = (lang || document.documentElement.lang) !== 'en';
    if (source === 'api') {
      return tr ? 'Kaynak: botun canlı API’si (anlık)' : 'Source: the bot’s live API (real time)';
    }
    if (source === 'snapshot') {
      return tr ? 'Kaynak: botun yayınladığı son sinyal' : 'Source: the bot’s last published signal';
    }
    return tr ? 'Kaynak: yok' : 'Source: none';
  }

  window.VybotBridge = {
    loadLive,
    sourceLabel,
    apiBase: () => trim((window.VYBOT_CONFIG || {}).botApiUrl || ''),
  };
})();
