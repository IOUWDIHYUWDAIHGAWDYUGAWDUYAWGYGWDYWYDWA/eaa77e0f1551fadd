// AUTO-GENERATED FILE — DO NOT EDIT BY HAND.
// Source: src/utils/groqManager.js DISCORD_TOOLS (the tools the AI can call).
// Rebuild: npm run inventory

export const AI_TOOL_COUNT = 22;

export const AI_TOOLS = [
  { name: "lookup_member", desc: { tr: "Sunucudaki herhangi bir üyeyi kullanıcı adı, görünen ad, etiket veya ID ile araştırır; rollerini, yetkilerini, seviyesini, bakiyesini ve sicil kayıtlarını döner", en: "Sunucudaki herhangi bir üyeyi kullanıcı adı, görünen ad, etiket veya ID ile araştırır; rollerini, yetkilerini, seviyesini, bakiyesini ve sicil kayıtlarını döner" } },
  { name: "server_overview", desc: { tr: "Sunucunun genel yapısını, üye sayısını, kanalları, rolleri, güvenlik kalkanı durumunu ve liderlik tablosunu getirir.", en: "Sunucunun genel yapısını, üye sayısını, kanalları, rolleri, güvenlik kalkanı durumunu ve liderlik tablosunu getirir." } },
  { name: "mod_action", desc: { tr: "Sunucuda moderasyon işlemi yapar (timeout, untimeout, warn, kick, ban, purge). YALNIZCA komutu isteyen kullanıcının Discord yetkisi varsa çalışır.", en: "Sunucuda moderasyon işlemi yapar (timeout, untimeout, warn, kick, ban, purge). YALNIZCA komutu isteyen kullanıcının Discord yetkisi varsa çalışır." } },
  { name: "manage_role", desc: { tr: "Bir üyeye rol verir veya alır. YALNIZCA isteyen kullanıcıda Rolleri Yönet (ManageRoles) yetkisi varsa çalışır.", en: "Bir üyeye rol verir veya alır. YALNIZCA isteyen kullanıcıda Rolleri Yönet (ManageRoles) yetkisi varsa çalışır." } },
  { name: "send_channel_message", desc: { tr: "Belirtilen metin kanalına mesaj veya duyuru gönderir. content alanına kullanıcının ham cümlesini değil, gönderilecek düzgün metni yaz. İsteyen kullanıcıda Mesaj", en: "Belirtilen metin kanalına mesaj veya duyuru gönderir. content alanına kullanıcının ham cümlesini değil, gönderilecek düzgün metni yaz. İsteyen kullanıcıda Mesaj" } },
  { name: "create_poll", desc: { tr: "Kanala canlı sonuçlu bir anket (poll) açar. En az 2, en fazla 5 seçenek ver.", en: "Opens a live poll in a channel." } },
  { name: "create_role", desc: { tr: "Yeni rol oluşturur (renk, ayrı gösterme/hoist, yönetici yetkisi, en üste taşıma ve atama).", en: "Yeni rol oluşturur (renk, ayrı gösterme/hoist, yönetici yetkisi, en üste taşıma ve atama)." } },
  { name: "edit_role", desc: { tr: "Mevcut bir rolü düzenler (ad, renk, hoist/ayrı gösterme, yönetici, sıra).", en: "Mevcut bir rolü düzenler (ad, renk, hoist/ayrı gösterme, yönetici, sıra)." } },
  { name: "delete_role", desc: { tr: "Mevcut bir rolü siler (ManageRoles gerekir).", en: "Mevcut bir rolü siler (ManageRoles gerekir)." } },
  { name: "create_channel", desc: { tr: "Yeni metin veya ses kanalı oluşturur (ManageChannels gerekir).", en: "Yeni metin veya ses kanalı oluşturur (ManageChannels gerekir)." } },
  { name: "create_category", desc: { tr: "Yeni bir kanal kategorisi oluşturur (kanalları gruplamak için). ManageChannels gerekir.", en: "Yeni bir kanal kategorisi oluşturur (kanalları gruplamak için). ManageChannels gerekir." } },
  { name: "move_channel", desc: { tr: "Bir kanalı kategoriye taşır. channel_name \"*\" verilirse kategorisiz tüm metin/ses kanalları taşınır.", en: "Bir kanalı kategoriye taşır. channel_name \"*\" verilirse kategorisiz tüm metin/ses kanalları taşınır." } },
  { name: "build_server", desc: { tr: "Sunucuya hazır bir düzen kurar: kategoriler + içindeki kanallar + roller. Var olanları atlar, hiçbir şeyi silmez.", en: "Sunucuya hazır bir düzen kurar: kategoriler + içindeki kanallar + roller. Var olanları atlar, hiçbir şeyi silmez." } },
  { name: "edit_channel", desc: { tr: "Mevcut bir kanalı/kategoriyi düzenler: yeni ad (emoji dahil), konu, yavaş mod. ManageChannels gerekir.", en: "Mevcut bir kanalı/kategoriyi düzenler: yeni ad (emoji dahil), konu, yavaş mod. ManageChannels gerekir." } },
  { name: "bulk_decorate_channels", desc: { tr: "Tüm metin/ses kanallarının adına içeriğe uygun emoji ekler (kanal silmez, yeniden adlandırır). Emoji ekleme isteklerinde bunu kullan.", en: "Tüm metin/ses kanallarının adına içeriğe uygun emoji ekler (kanal silmez, yeniden adlandırır). Emoji ekleme isteklerinde bunu kullan." } },
  { name: "delete_channels", desc: { tr: "Birden fazla kanalı veya kategoriyi tek seferde siler. channel_name=\"*\" tüm metin/ses kanallarını siler (komutun verildiği kanal korunur); kategoriler için incl", en: "Birden fazla kanalı veya kategoriyi tek seferde siler. channel_name=\"*\" tüm metin/ses kanallarını siler (komutun verildiği kanal korunur); kategoriler için incl" } },
  { name: "delete_channel", desc: { tr: "Bir metin kanalını, ses kanalını veya kategoriyi siler (ManageChannels gerekir).", en: "Bir metin kanalını, ses kanalını veya kategoriyi siler (ManageChannels gerekir)." } },
  { name: "set_channel_permissions", desc: { tr: "Bir kanalda rol veya üye için izin açar/kapatır/sıfırlar (örn. @everyone yazamasın, Destek rolü görebilsin). Rolleri Yönet + Kanalları Yönet yetkisi gerekir.", en: "Bir kanalda rol veya üye için izin açar/kapatır/sıfırlar (örn. @everyone yazamasın, Destek rolü görebilsin). Rolleri Yönet + Kanalları Yönet yetkisi gerekir." } },
  { name: "create_emoji", desc: { tr: "Sunucuya yeni bir özel emoji ekler. Görsel URL'si (png/jpg/gif/webp, <256KB) gerekir. Emoji Yönet yetkisi ister.", en: "Sunucuya yeni bir özel emoji ekler. Görsel URL'si (png/jpg/gif/webp, <256KB) gerekir. Emoji Yönet yetkisi ister." } },
  { name: "set_nickname", desc: { tr: "Kullanıcının sunucu takma adını (nickname) değiştirir.", en: "Kullanıcının sunucu takma adını (nickname) değiştirir." } },
  { name: "create_invite", desc: { tr: "Bulunulan kanal için sunucu davet linki oluşturur.", en: "Bulunulan kanal için sunucu davet linki oluşturur." } },
  { name: "music_control", desc: { tr: "Müzik çalar, geçer, durdurur veya kuyruğu listeler.", en: "Müzik çalar, geçer, durdurur veya kuyruğu listeler." } },
];
