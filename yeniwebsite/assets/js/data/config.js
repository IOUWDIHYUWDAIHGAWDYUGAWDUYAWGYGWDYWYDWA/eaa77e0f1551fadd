/**
 * VYBot — Site Yapılandırması
 * ---------------------------------------------------------------------------
 * Tek noktadan yapılandırma. Deploy sırasında değişecek alanlar burada.
 * GERÇEK veri: CLIENT_ID, botun .env dosyasından alınmıştır.
 * Dikkat: Bot tokeni ASLA buraya yazılmaz — yalnızca herkese açık ID'ler.
 */
window.VYBOT_CONFIG = {
  // Discord uygulama (client) ID — /davet komutunun kullandığı gerçek ID
  clientId: '1545157265831759903',

  // Gerçek OAuth davet bağlantısı (bot /davet komutuyla aynı formatta)
  inviteUrl:
    'https://discord.com/api/oauth2/authorize?client_id=1545157265831759903&permissions=1100349828182&scope=bot%20applications.commands',

  // Canlı veri: bot, düzenli olarak live-data dalına gerçek sunucu verisi yazar
  // (bkz. src/utils/liveDataSync.js → { version, updatedAt, guilds, bot })
  // Site bu dosyayı her 10 saniyede bir yeniden çekerek güncel gösterir.
  liveDataUrl:
    'https://raw.githubusercontent.com/IOUWDIHYUWDAIHGAWDYUGAWDUYAWGYGWDYWYDWA/eaa77e0f1551fadd/live-data/live-data.json',

  // Canlı veri çekme zaman aşımı (ms)
  liveDataTimeoutMs: 8000,

  // Sinyal bu süreden eskiyse site sayı göstermez (15 dakika).
  // Bot 5 dakikada bir senkron attığı için tek bir kaçırılan senkron sayfayı bozmaz.
  statusMaxAgeMs: 900000,

  // Canonical site adresi (SEO/sitemap için — deploy adresine göre güncelleyin)
  siteUrl: 'https://iouwdihyuwdaihgawdyugawduyawgygwdywydwa.github.io/eaa77e0f1551fadd/',

  // GitHub Pages üzerinde çalışan public OAuth callback adresi.
  oauthRedirectUri:
    'https://iouwdihyuwdaihgawdyugawduyawgygwdywydwa.github.io/eaa77e0f1551fadd/dashboard/',
  oauthScopes: 'identify guilds',

  // Server-side panel API'si hazır olduğunda burada kullanılacak.
  dashboardApiUrl: '',

  // Çalışan botun HTTP API adresi (ör. "https://panel.example.com" veya
  // yerel test için "http://127.0.0.1:8787").
  // Boşsa site yalnızca yayınlanan sinyali okur.
  // Sayfaya ?bridge=<adres> ekleyerek anlık olarak da bağlanabilirsin:
  //   index.html?bridge=http://127.0.0.1:8787
  botApiUrl: (function () {
    try {
      const q = new URLSearchParams(location.search).get('bridge');
      if (!q) return '';
      const u = new URL(q, location.href);
      return u.origin === 'null' ? '' : u.href.replace(/\/+$/, '');
    } catch (e) {
      return '';
    }
  })(),

  tunnelUrl:
    'https://raw.githubusercontent.com/IOUWDIHYUWDAIHGAWDYUGAWDUYAWGYGWDYWYDWA/eaa77e0f1551fadd/live-data/tunnel.json',

  telemetryUrl:
    'https://raw.githubusercontent.com/IOUWDIHYUWDAIHGAWDYUGAWDUYAWGYGWDYWYDWA/eaa77e0f1551fadd/live-data/telemetry.json',

  settingsUrl:
    'https://raw.githubusercontent.com/IOUWDIHYUWDAIHGAWDYUGAWDUYAWGYGWDYWYDWA/eaa77e0f1551fadd/live-data/guild-settings.json',
};
