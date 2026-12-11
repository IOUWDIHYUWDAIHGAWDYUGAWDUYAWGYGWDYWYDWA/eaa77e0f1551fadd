/**
 * VYBot — Interactive Landing Experience
 * Hero Discord Slash-Command Simulator + Interactive Module Previews
 * Syncs with window.VYBOT_LANG (EN / TR) and vybot:langchange events.
 */
(() => {
  'use strict';

  const stage = document.getElementById('sim-stage');
  const cmdInput = document.getElementById('sim-input-cmd');
  const channelLabel = document.getElementById('sim-channel-name');
  const tabs = document.querySelectorAll('.sim-tab');

  if (!stage || !tabs.length) return;

  const getLang = () => {
    try {
      const htmlLang = document.documentElement.lang;
      if (htmlLang === 'tr' || htmlLang === 'en') return htmlLang;
      if (window.VYBOT_LANG && typeof window.VYBOT_LANG.get === 'function') {
        return window.VYBOT_LANG.get();
      }
    } catch (_) {}
    return 'en';
  };

  const SCENES = {
    rank: {
      channel: { en: 'bot-commands', tr: 'bot-komutları' },
      input: '/rank @Kayra',
      render: (lang) =>
        lang === 'tr'
          ? `
        <div class="sim-msg">
          <div class="sim-avatar"><img src="assets/img/logo.png" alt="VYBot" width="38" height="38"></div>
          <div class="sim-msg-body">
            <div class="sim-msg-header">
              <span class="sim-bot-name">VYBot</span>
              <span class="sim-app-badge">UYGULAMA</span>
              <span class="sim-cmd-echo">/rank</span>
            </div>
            <div class="sim-rank-card">
              <div class="sim-rank-top">
                <div class="sim-rank-user">
                  <div class="sim-rank-pfp">K</div>
                  <div>
                    <div style="font-weight:800;color:#fff;font-size:14.5px">ModKayra</div>
                    <div style="font-size:12px;color:#94a3b8">Sıralama #2 · Sunucu Aktif Üyesi</div>
                  </div>
                </div>
                <div style="text-align:right">
                  <div style="font-size:18px;font-weight:800;color:#22d3ee">Sv. 27</div>
                  <div style="font-size:11.5px;color:#94a3b8">2.140 / 2.900 XP</div>
                </div>
              </div>
              <div class="sim-rank-bar"><i></i></div>
              <div class="sim-fields" style="margin-top:2px">
                <div><div class="sim-field-k">Seviyeye Kalan</div><div class="sim-field-v">760 XP</div></div>
                <div><div class="sim-field-k">Sonraki Ödül Rolü</div><div class="sim-field-v">@Elit Üye (Sv. 30)</div></div>
              </div>
            </div>
          </div>
        </div>`
          : `
        <div class="sim-msg">
          <div class="sim-avatar"><img src="assets/img/logo.png" alt="VYBot" width="38" height="38"></div>
          <div class="sim-msg-body">
            <div class="sim-msg-header">
              <span class="sim-bot-name">VYBot</span>
              <span class="sim-app-badge">APP</span>
              <span class="sim-cmd-echo">/rank</span>
            </div>
            <div class="sim-rank-card">
              <div class="sim-rank-top">
                <div class="sim-rank-user">
                  <div class="sim-rank-pfp">K</div>
                  <div>
                    <div style="font-weight:800;color:#fff;font-size:14.5px">ModKayra</div>
                    <div style="font-size:12px;color:#94a3b8">Rank #2 · Active Member</div>
                  </div>
                </div>
                <div style="text-align:right">
                  <div style="font-size:18px;font-weight:800;color:#22d3ee">Lv. 27</div>
                  <div style="font-size:11.5px;color:#94a3b8">2,140 / 2,900 XP</div>
                </div>
              </div>
              <div class="sim-rank-bar"><i></i></div>
              <div class="sim-fields" style="margin-top:2px">
                <div><div class="sim-field-k">To Next Level</div><div class="sim-field-v">760 XP</div></div>
                <div><div class="sim-field-k">Next Reward Role</div><div class="sim-field-v">@Elite (Lv. 30)</div></div>
              </div>
            </div>
          </div>
        </div>`
    },

    guvenlik: {
      channel: { en: 'mod-log', tr: 'güvenlik-log' },
      input: '/guvenlik durum',
      render: (lang) =>
        lang === 'tr'
          ? `
        <div class="sim-msg">
          <div class="sim-avatar"><img src="assets/img/logo.png" alt="VYBot" width="38" height="38"></div>
          <div class="sim-msg-body">
            <div class="sim-msg-header">
              <span class="sim-bot-name">VYBot</span>
              <span class="sim-app-badge">UYGULAMA</span>
              <span class="sim-cmd-echo">/guvenlik durum</span>
            </div>
            <div class="sim-embed is-ok">
              <div class="sim-embed-title">Sunucu Koruma Kalkanları Aktif</div>
              <div class="sim-embed-desc">Gerçek zamanlı mesaj ve yetki denetimi çalışıyor. Toplu kanal veya rol silme girişimleri otomatik engellenir.</div>
              <div class="sim-fields">
                <div><div class="sim-field-k">Anti-Nuke</div><div class="sim-field-v" style="color:#34d399">Aktif (Anlık Engel)</div></div>
                <div><div class="sim-field-k">Anti-Link</div><div class="sim-field-v" style="color:#34d399">Aktif (Davet Filtresi)</div></div>
                <div><div class="sim-field-k">Anti-Küfür</div><div class="sim-field-v" style="color:#34d399">Aktif (TR Sözlük)</div></div>
                <div><div class="sim-field-k">Anti-Spam</div><div class="sim-field-v" style="color:#34d399">Aktif (5 sn / 5 msj)</div></div>
              </div>
            </div>
          </div>
        </div>`
          : `
        <div class="sim-msg">
          <div class="sim-avatar"><img src="assets/img/logo.png" alt="VYBot" width="38" height="38"></div>
          <div class="sim-msg-body">
            <div class="sim-msg-header">
              <span class="sim-bot-name">VYBot</span>
              <span class="sim-app-badge">APP</span>
              <span class="sim-cmd-echo">/guvenlik durum</span>
            </div>
            <div class="sim-embed is-ok">
              <div class="sim-embed-title">Server Protection Shields Active</div>
              <div class="sim-embed-desc">Real-time message and audit monitoring enabled. Unauthorized mass channel or role deletions are blocked automatically.</div>
              <div class="sim-fields">
                <div><div class="sim-field-k">Anti-Nuke</div><div class="sim-field-v" style="color:#34d399">Active (Instant Block)</div></div>
                <div><div class="sim-field-k">Anti-Link</div><div class="sim-field-v" style="color:#34d399">Active (Invite Filter)</div></div>
                <div><div class="sim-field-k">Anti-Swear</div><div class="sim-field-v" style="color:#34d399">Active (Word Filter)</div></div>
                <div><div class="sim-field-k">Anti-Spam</div><div class="sim-field-v" style="color:#34d399">Active (Rate Guard)</div></div>
              </div>
            </div>
          </div>
        </div>`
    },

    cal: {
      channel: { en: 'music-requests', tr: 'müzik-istek' },
      input: '/cal Duman - Senden Daha Güzel',
      render: (lang) =>
        lang === 'tr'
          ? `
        <div class="sim-msg">
          <div class="sim-avatar"><img src="assets/img/logo.png" alt="VYBot" width="38" height="38"></div>
          <div class="sim-msg-body">
            <div class="sim-msg-header">
              <span class="sim-bot-name">VYBot</span>
              <span class="sim-app-badge">UYGULAMA</span>
              <span class="sim-cmd-echo">/cal</span>
            </div>
            <div class="sim-embed is-cyan">
              <div class="sim-embed-title">Şimdi Çalıyor</div>
              <div class="sim-embed-desc"><strong>Duman — Senden Daha Güzel</strong> ses kanalına eklendi.</div>
              <div class="sim-fields">
                <div><div class="sim-field-k">Süre</div><div class="sim-field-v">04:12</div></div>
                <div><div class="sim-field-k">Kaynak</div><div class="sim-field-v">YouTube · Yüksek Kalite</div></div>
              </div>
              <div class="sim-buttons">
                <span class="sim-dc-btn primary">Geç (/gec)</span>
                <span class="sim-dc-btn">Kuyruk (3)</span>
                <span class="sim-dc-btn">Durdur</span>
              </div>
            </div>
          </div>
        </div>`
          : `
        <div class="sim-msg">
          <div class="sim-avatar"><img src="assets/img/logo.png" alt="VYBot" width="38" height="38"></div>
          <div class="sim-msg-body">
            <div class="sim-msg-header">
              <span class="sim-bot-name">VYBot</span>
              <span class="sim-app-badge">APP</span>
              <span class="sim-cmd-echo">/cal</span>
            </div>
            <div class="sim-embed is-cyan">
              <div class="sim-embed-title">Now Playing</div>
              <div class="sim-embed-desc"><strong>Duman — Senden Daha Güzel</strong> added to voice channel.</div>
              <div class="sim-fields">
                <div><div class="sim-field-k">Duration</div><div class="sim-field-v">04:12</div></div>
                <div><div class="sim-field-k">Source</div><div class="sim-field-v">YouTube · High Quality</div></div>
              </div>
              <div class="sim-buttons">
                <span class="sim-dc-btn primary">Skip (/gec)</span>
                <span class="sim-dc-btn">Queue (3)</span>
                <span class="sim-dc-btn">Stop</span>
              </div>
            </div>
          </div>
        </div>`
    },

    cekilis: {
      channel: { en: 'giveaways', tr: 'çekilişler' },
      input: '/cekilis "Discord Nitro" 60 1',
      render: (lang) =>
        lang === 'tr'
          ? `
        <div class="sim-msg">
          <div class="sim-avatar"><img src="assets/img/logo.png" alt="VYBot" width="38" height="38"></div>
          <div class="sim-msg-body">
            <div class="sim-msg-header">
              <span class="sim-bot-name">VYBot</span>
              <span class="sim-app-badge">UYGULAMA</span>
              <span class="sim-cmd-echo">/cekilis</span>
            </div>
            <div class="sim-embed">
              <div class="sim-embed-title">Çekiliş Başladı: Discord Nitro</div>
              <div class="sim-embed-desc">Katılmak için aşağıdaki butona tıkla. Süre dolduğunda kazanan otomatik seçilir.</div>
              <div class="sim-fields">
                <div><div class="sim-field-k">Kazanan Sayısı</div><div class="sim-field-v">1 Kişi</div></div>
                <div><div class="sim-field-k">Katılımcı</div><div class="sim-field-v">142 Üye</div></div>
              </div>
              <div class="sim-buttons">
                <span class="sim-dc-btn success">Çekilişe Katıl (142)</span>
              </div>
            </div>
          </div>
        </div>`
          : `
        <div class="sim-msg">
          <div class="sim-avatar"><img src="assets/img/logo.png" alt="VYBot" width="38" height="38"></div>
          <div class="sim-msg-body">
            <div class="sim-msg-header">
              <span class="sim-bot-name">VYBot</span>
              <span class="sim-app-badge">APP</span>
              <span class="sim-cmd-echo">/cekilis</span>
            </div>
            <div class="sim-embed">
              <div class="sim-embed-title">Giveaway Started: Discord Nitro</div>
              <div class="sim-embed-desc">Click the button below to enter. Winner is picked automatically when the timer ends.</div>
              <div class="sim-fields">
                <div><div class="sim-field-k">Winners</div><div class="sim-field-v">1 Winner</div></div>
                <div><div class="sim-field-k">Entries</div><div class="sim-field-v">142 Members</div></div>
              </div>
              <div class="sim-buttons">
                <span class="sim-dc-btn success">Enter Giveaway (142)</span>
              </div>
            </div>
          </div>
        </div>`
    },

    ban: {
      channel: { en: 'mod-log', tr: 'sunucu-denetimi' },
      input: '/ban @SpamBot "Reklam ve flood"',
      render: (lang) =>
        lang === 'tr'
          ? `
        <div class="sim-msg">
          <div class="sim-avatar"><img src="assets/img/logo.png" alt="VYBot" width="38" height="38"></div>
          <div class="sim-msg-body">
            <div class="sim-msg-header">
              <span class="sim-bot-name">VYBot</span>
              <span class="sim-app-badge">UYGULAMA</span>
              <span class="sim-cmd-echo">/ban</span>
            </div>
            <div class="sim-embed is-danger">
              <div class="sim-embed-title">Üye Yasaklandı</div>
              <div class="sim-embed-desc">İşlem SQLite siciline kaydedildi ve <code>#sunucu-denetimi</code> kanalına gönderildi.</div>
              <div class="sim-fields">
                <div><div class="sim-field-k">Kullanıcı</div><div class="sim-field-v">@SpamBot#0412</div></div>
                <div><div class="sim-field-k">Yetkili</div><div class="sim-field-v">ModKayra</div></div>
                <div><div class="sim-field-k">Sebep</div><div class="sim-field-v">Reklam ve flood</div></div>
                <div><div class="sim-field-k">Sicil ID</div><div class="sim-field-v">#CASE-1084</div></div>
              </div>
            </div>
          </div>
        </div>`
          : `
        <div class="sim-msg">
          <div class="sim-avatar"><img src="assets/img/logo.png" alt="VYBot" width="38" height="38"></div>
          <div class="sim-msg-body">
            <div class="sim-msg-header">
              <span class="sim-bot-name">VYBot</span>
              <span class="sim-app-badge">APP</span>
              <span class="sim-cmd-echo">/ban</span>
            </div>
            <div class="sim-embed is-danger">
              <div class="sim-embed-title">Member Banned</div>
              <div class="sim-embed-desc">Action saved to SQLite case history and logged to <code>#mod-log</code>.</div>
              <div class="sim-fields">
                <div><div class="sim-field-k">User</div><div class="sim-field-v">@SpamBot#0412</div></div>
                <div><div class="sim-field-k">Moderator</div><div class="sim-field-v">ModKayra</div></div>
                <div><div class="sim-field-k">Reason</div><div class="sim-field-v">Spam &amp; unauthorized invites</div></div>
                <div><div class="sim-field-k">Case ID</div><div class="sim-field-v">#CASE-1084</div></div>
              </div>
            </div>
          </div>
        </div>`
    }
  };

  let activeKey = 'rank';

  const renderScene = (key) => {
    const scene = SCENES[key] || SCENES.rank;
    activeKey = SCENES[key] ? key : 'rank';
    const lang = getLang();
    if (channelLabel) channelLabel.textContent = scene.channel[lang] || scene.channel.en;
    if (cmdInput) cmdInput.textContent = scene.input;
    stage.innerHTML = scene.render(lang);
    tabs.forEach((btn) => {
      const isSelected = btn.dataset.sim === key;
      btn.setAttribute('aria-selected', String(isSelected));
    });
  };

  tabs.forEach((btn) => {
    btn.addEventListener('click', () => renderScene(btn.dataset.sim));
  });

  window.addEventListener('vybot:langchange', () => renderScene(activeKey));
  renderScene('rank');

  /* ---------- Interactive Security Shield Toggles ---------- */
  const shieldLabel = (active) => {
    if (getLang() === 'tr') return active ? 'AKTİF' : 'PASİF';
    return active ? 'ACTIVE' : 'PAUSED';
  };
  const shieldButtons = document.querySelectorAll('.shield-toggle-btn');
  const syncShieldLabels = () => {
    shieldButtons.forEach((btn) => {
      btn.textContent = shieldLabel(btn.getAttribute('aria-pressed') === 'true');
    });
  };
  shieldButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', String(next));
      btn.textContent = shieldLabel(next);
    });
  });
  // Dil değişince aç/kapa düğmelerinin etiketleri de güncellenir (önceden eski dilde kalıyordu).
  window.addEventListener('vybot:langchange', syncShieldLabels);

  /* ---------- Interactive Music Queue Switcher ---------- */
  const trackNameEl = document.getElementById('demo-track-name');
  const trackArtistEl = document.getElementById('demo-track-artist');
  const queueItems = document.querySelectorAll('.q-item.is-clickable');
  queueItems.forEach((item) => {
    item.addEventListener('click', () => {
      queueItems.forEach((q) => q.classList.remove('is-active'));
      item.classList.add('is-active');
      if (trackNameEl && item.dataset.track) trackNameEl.textContent = item.dataset.track;
      if (trackArtistEl && item.dataset.artist) trackArtistEl.textContent = item.dataset.artist;
    });
  });
})();
