/* Hızlı yol: model çağrısı olmadan gerçek sunucu verisinden cevap. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { ChannelType } = require('discord.js');
const { tryFastReply } = require('../src/utils/fastReply.js');

function coll(items) {
    return {
        get size() { return items.length; },
        filter: (fn) => coll(items.filter(fn)),
        find: (fn) => items.find(fn),
        map: (fn) => items.map(fn),
        keys: () => items.map((x) => x.id),
        values: () => items,
        [Symbol.iterator]: () => items[Symbol.iterator](),
    };
}

function buildClient() {
    return {
        ws: { ping: 42 },
        uptime: 3 * 60 * 60 * 1000 + 25 * 60 * 1000, // 3 saat 25 dakika
        guilds: { cache: coll([{ id: 'g1' }, { id: 'g2' }]) },
        commands: coll([{ id: 'yardim' }, { id: 'menu' }, { id: 'ping' }]),
    };
}

function buildMessage() {
    const guild = {
        id: 'guild-1',
        name: 'Vynex Test',
        ownerId: 'owner-1',
        memberCount: 3,
        members: { cache: coll([{ user: { bot: false } }, { user: { bot: true } }, { user: { bot: false } }]) },
        channels: {
            cache: coll([
                { id: 'c1', type: ChannelType.GuildText, name: 'genel' },
                { id: 'c2', type: ChannelType.GuildAnnouncement, name: 'duyurular' },
                { id: 'c3', type: ChannelType.GuildVoice, name: 'sohbet' },
                { id: 'c4', type: ChannelType.GuildCategory, name: 'BILGI' },
            ]),
        },
        roles: { cache: coll([{ id: 'guild-1' }, { id: 'r1' }, { id: 'r2' }]) },
    };
    return {
        guild,
        member: { id: 'u1', displayName: 'Vynex' },
        author: { username: 'vynex' },
    };
}

const ask = (text) => tryFastReply({ text, message: buildMessage(), client: buildClient() });

test('selamlaşma: gerçek kullanıcı ve sunucu adıyla, model çağrısı olmadan', () => {
    const started = process.hrtime.bigint();
    const answer = ask('selam');
    const ms = Number(process.hrtime.bigint() - started) / 1e6;

    assert.ok(answer, 'cevap dönmeli');
    assert.match(answer, /Vynex/);
    assert.match(answer, /Vynex Test/);
    assert.ok(ms < 25, `hızlı yol ${ms.toFixed(2)} ms sürdü`);
});

test('kısa selam "sa" da hızlı yoldan yanıtlanır', () => {
    const answer = ask('sa');
    assert.ok(answer);
    assert.match(answer, /Aleyküm selam/);
    assert.match(answer, /Vynex/);
});

test('üye sayısı: gerçek rakamlar', () => {
    const answer = ask('sunucuda kaç üye var');
    assert.ok(answer);
    assert.match(answer, /\*\*3\*\*/);
    assert.match(answer, /1 tanesi bot/);
});

test('kanal sayısı: gerçek metin/ses sayısı', () => {
    const answer = ask('kaç kanal var');
    assert.ok(answer);
    assert.match(answer, /2\*\* metin/);
    assert.match(answer, /1\*\* ses/);
});

test('rol sayısı: @everyone sayılmaz', () => {
    const answer = ask('kaç rol var');
    assert.ok(answer);
    assert.match(answer, /2\*\*/);
});

test('ping: gerçek gecikme', () => {
    const answer = ask('ping kaç');
    assert.ok(answer);
    assert.match(answer, /42 ms/);
});

test('yardım: gerçek kayıtlı komutlar', () => {
    const answer = ask('yardım');
    assert.ok(answer);
    assert.match(answer, /3 slash komutum/);
    assert.match(answer, /\/yardim/);
});

test('online sorusu: presence yok, uydurmaz', () => {
    const answer = ask('kaç kişi online');
    assert.ok(answer);
    assert.match(answer, /toplam \*\*3\*\* üye/);
    assert.match(answer, /presence izni kapalı/);
});

test('muhakeme sorusu modele bırakılır', () => {
    assert.equal(ask('neden kurallar önemlidir'), null);
});

test('işlem isteği modele bırakılır', () => {
    assert.equal(ask('kanal oluştur'), null);
    assert.equal(ask('duyuru at'), null);
    assert.equal(ask('herkese selam ver'), null);
});

test('uzun mesaj hızlı yola girmez', () => {
    assert.equal(ask('selam '.repeat(40)), null);
});
