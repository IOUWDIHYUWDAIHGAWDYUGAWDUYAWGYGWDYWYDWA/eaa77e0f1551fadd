/**
 * bench-latency.js
 * ─────────────────────────────────────────────────────────────────────────
 * GERÇEK ölçüm: aynı bot kodu, aynı .env anahtarı.
 *
 * 1) Hızlı yol (model yok): selamlaşma, istatistik, yardım.
 * 2) Model yolu (akış): basit sohbet ve muhakeme sorusu.
 *    - "önce" : eski davranış — tek HTTPS isteği, akış yok, cevap bitince görünür.
 *    - "sonra": şimdiki davranış — keep-alive + akış + mesaja yazma (streamReply).
 *
 * Kullanım: npm run bench:latency
 * ─────────────────────────────────────────────────────────────────────────
 */
require('dotenv').config();

const https = require('https');
const { ChannelType } = require('discord.js');
const { tryFastReply } = require('../src/utils/fastReply');
const { streamReply } = require('../src/utils/streamReply');
const groq = require('../src/utils/groqManager');

const KEY = process.env.GROQ_API_KEY || '';
const OLD_MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-20b';
const REPEAT_MODEL = Number(process.env.BENCH_REPEAT || 3);

/* ——— Taklit Discord bağlamı (gerçek bot kodu çalışır, ağ sadece Groq'a gider) ——— */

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

async function realCounts() {
    // Canlı bot verisi: gerçek sunucu/üye sayısı (yoksa dürüst varsayılan).
    try {
        const raw = await new Promise((resolve, reject) => {
            https.get('https://raw.githubusercontent.com/IOUWDIHYUWDAIHGAWDYUGAWDUYAWGYGWDYWYDWA/eaa77e0f1551fadd/live-data/live-data.json', (res) => {
                let s = '';
                res.setEncoding('utf8');
                res.on('data', (c) => { s += c; });
                res.on('end', () => resolve(s));
            }).on('error', reject);
        });
        const j = JSON.parse(raw);
        return {
            guildCount: j.bot?.guildCount ?? 1,
            userCount: j.bot?.userCount ?? 1,
            ping: j.bot?.ping ?? 0,
            source: 'live-data.json',
        };
    } catch (_) {
        return { guildCount: 1, userCount: 1, ping: 0, source: 'yerel varsayılan' };
    }
}

function buildContext(counts) {
    const guild = {
        id: '1536835757132751048',
        name: 'vybots',
        ownerId: '918541990877089842',
        memberCount: counts.userCount,
        members: {
            cache: coll([
                { id: 'u1', user: { bot: false } },
                { id: 'u2', user: { bot: true } },
            ]),
            me: null,
        },
        channels: {
            cache: coll([
                { id: 'c1', type: ChannelType.GuildText, name: 'genel', isTextBased: () => true },
                { id: 'c2', type: ChannelType.GuildAnnouncement, name: 'duyurular', isTextBased: () => true },
                { id: 'c3', type: ChannelType.GuildVoice, name: 'sesli', isTextBased: () => false },
            ]),
        },
        roles: { cache: coll([{ id: '1536835757132751048' }, { id: 'r1' }]) },
    };

    const member = {
        id: 'u1',
        displayName: 'Vynex',
        permissions: { has: () => false },
        roles: { cache: coll([{ id: '1536835757132751048' }, { id: 'r1' }]) },
    };

    const stamps = { replyAt: null, lastAt: null };
    const events = [];
    const channel = {
        id: 'c1',
        name: 'genel',
        sent: [],
        async sendTyping() {},
        async send(opts) {
            stamps.lastAt = Date.now();
            channel.sent.push(opts.content);
            return createMsg(opts.content, stamps, events);
        },
    };

    function createMsg(content, st, ev) {
        return {
            content,
            async edit(text) {
                st.lastAt = Date.now();
                ev.push(['edit', text]);
                this.content = text;
                return this;
            },
        };
    }

    const message = {
        content: '',
        guild,
        member,
        author: { username: 'vynex', id: 'u1' },
        channel,
        createdTimestamp: Date.now(),
        async reply(opts) {
            stamps.replyAt = Date.now();
            stamps.lastAt = Date.now();
            events.push(['reply', opts.content]);
            message.replyMsg = createMsg(opts.content, stamps, events);
            return message.replyMsg;
        },
    };

    return {
        message,
        client: {
            ws: { ping: counts.ping || 0 },
            uptime: 0,
            guilds: { cache: coll(new Array(counts.guildCount).fill(0).map((_, i) => ({ id: 'g' + i }))) },
            commands: coll([{ id: 'yardim' }, { id: 'menu' }, { id: 'ping' }, { id: 'rank' }, { id: 'liderlik' }]),
        },
        stamps,
        events,
    };
}

/* ——— Ölçüm yardımcıları ——— */

const now = () => Number(process.hrtime.bigint() / 1000n) / 1000; // ms (mikrosaniye hassasiyet)

async function benchFast(label, text, runs = 20) {
    const counts = await realCounts();
    const times = [];
    let answer = null;
    for (let i = 0; i < runs; i++) {
        const { message, client } = buildContext(counts);
        const t0 = now();
        answer = tryFastReply({ text, message, client });
        times.push(now() - t0);
    }
    times.sort((a, b) => a - b);
    return {
        label,
        text,
        model: 'yok (yerel veri)',
        ok: !!answer,
        bestMs: round(times[0]),
        medianMs: round(times[Math.floor(times.length / 2)]),
        answer: answer ? answer.replace(/\s+/g, ' ').slice(0, 70) : null,
    };
}

function round(n) {
    return Math.round(n * 100) / 100;
}

/** Eski davranış: aynı sistem istemi, her istek yeni bağlantı, akış yok.
 *  Kullanıcı yazıyı ancak cevap tamamen bitince görürdü. */
function oldPathTotalMs(prompt, systemPrompt) {
    const body = JSON.stringify({
        model: OLD_MODEL,
        messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: prompt },
        ],
        max_tokens: 400,
        reasoning_effort: 'low',
    });
    return new Promise((resolve, reject) => {
        const started = now();
        const req = https.request({
            hostname: 'api.groq.com',
            path: '/openai/v1/chat/completions',
            method: 'POST',
            headers: {
                Authorization: `Bearer ${KEY}`,
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(body),
            },
        }, (res) => {
            let raw = '';
            res.setEncoding('utf8');
            res.on('data', (c) => { raw += c; });
            res.on('end', () => {
                if (res.statusCode >= 400) return reject(new Error(`HTTP ${res.statusCode}: ${raw.slice(0, 120)}`));
                resolve(now() - started);
            });
        });
        req.on('error', reject);
        req.end(body);
    });
}

async function benchModel(label, text, reps = REPEAT_MODEL) {
    const counts = await realCounts();
    const before = [];
    const firsts = [];
    const totals = [];
    const modes = [];

    for (let i = 0; i < reps; i++) {
        // Önce: eski yol (aynı sistem istemi, akış yok)
        const oldCtx = buildContext(counts);
        const oldSystem = groq.isSimplePrompt(text)
            ? groq.buildCompactPrompt(oldCtx.message)
            : groq.buildSystemPrompt(oldCtx.message);
        before.push(await oldPathTotalMs(text, oldSystem));
        await new Promise((r) => setTimeout(r, 1500));   // hız sınırına takılmayalım

        // Sonra: gerçek askSmartAI + streamReply
        const { message, client, stamps, events } = buildContext(counts);
        const t0 = Date.now();
        const result = await streamReply(message, (onText) =>
            groq.askSmartAI({ prompt: text, message, client, onText }), { editEveryMs: 900 });
        const first = stamps.replyAt ? stamps.replyAt - t0 : Date.now() - t0;
        firsts.push(first);
        totals.push(Date.now() - t0);
        modes.push(result.mode);
        if (!events.length) throw new Error('akış hiç mesaj göndermedi');
        await new Promise((r) => setTimeout(r, 1500));
    }

    const sorted = (arr) => [...arr].sort((a, b) => a - b);
    // 1.5 sn üstü ilk yazı = sağlayıcı hız sınırı (429) gecikmesi olabilir.
    const slowSamples = firsts.filter((v) => v > 1500).length;
    const median = (arr) => sorted(arr)[Math.floor(arr.length / 2)];
    return {
        label,
        text,
        beforeFullMs: round(Math.min(...before)),
        beforeMedianMs: round(median(before)),
        afterFirstTextMs: round(Math.min(...firsts)),
        afterFirstTextMedianMs: round(median(firsts)),
        afterFirstTextMaxMs: round(Math.max(...firsts)),
        afterFullMs: round(Math.min(...totals)),
        samples: firsts.map(round),
        modes,
        slowSamples,
    };
}

/* ——— Çalıştır ——— */

(async () => {
    if (!KEY) {
        console.error('GROQ_API_KEY yok: .env dosyasına ekleyin.');
        process.exit(1);
    }
    const counts = await realCounts();
    console.log(`[bench] canlı sayılar (${counts.source}): ${counts.guildCount} sunucu, ${counts.userCount} üye\n`);

    await groq.warmupAI();

    const fast = [];
    fast.push(await benchFast('selamlaşma', 'selam'));
    fast.push(await benchFast('istatistik (üye)', 'sunucuda kaç üye var'));
    fast.push(await benchFast('istatistik (kanal)', 'kaç kanal var'));
    fast.push(await benchFast('yardım', 'yardım'));

    const model = [];
            model.push(await benchModel('basit sohbet', 'Bugün nasılsın? Kısaca sohbet edelim.'));
    // (REPEAT_MODEL arası bekleme benchModel içinde)
    // Sağlayıcı hız sınırına takılmayalım: ölçümler arasında kısa bekleme.
    await new Promise((r) => setTimeout(r, 6000));
    // Muhakeme her seferinde büyük model + uzun istem kullanır; ücretsiz kotayı
    // korumak için tek örnek alınır.
    model.push(await benchModel('muhakeme', 'Neden bir topluluk sunucusunda kurallar önemlidir?', 1));

    console.log('\n=== HIZLI YOL (model çağrısı yok) ===');
    for (const r of fast) {
        console.log(`${r.label.padEnd(20)} ${String(r.bestMs).padStart(6)} ms (medyan ${r.medianMs} ms)  ${r.model}`);
        console.log(`   "${r.text}" -> ${r.answer}`);
    }

    console.log('\n=== MODEL YOLU (akış açık) ===');
    for (const r of model) {
        console.log(`${r.label.padEnd(20)} önce ${r.beforeFullMs} ms (medyan ${r.beforeMedianMs}) | sonra ilk yazı: en iyi ${r.afterFirstTextMs} ms, medyan ${r.afterFirstTextMedianMs} ms, en kötü ${r.afterFirstTextMaxMs} ms | tamamı ${r.afterFullMs} ms [${r.modes.join(',')}]`);
        console.log(`   "${r.text}"`);
        if (r.slowSamples) console.log(`   NOT: ${r.slowSamples} örnek 1.5 sn üstü (sağlayıcı hız sınırı gecikmesi olabilir).`);
    }

    const out = {
        at: new Date().toISOString(),
        liveCounts: counts,
        fastPath: fast,
        modelPath: model,
        previousModelFirstTextMs: [164, 319],
    };
    require('fs').writeFileSync(require('path').join(__dirname, '..', 'bench-latency.json'), JSON.stringify(out, null, 2));
    console.log('\n[JSON] bench-latency.json yazıldı.');
})().catch((e) => {
    console.error('BENCH FAIL:', e && e.stack ? e.stack : e);
    process.exit(1);
});
