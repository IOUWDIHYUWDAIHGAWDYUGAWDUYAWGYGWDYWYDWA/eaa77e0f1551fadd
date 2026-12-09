/* Akış halinde gelen cevabın Discord mesajına yazılması (taklit Discord). */
const test = require('node:test');
const assert = require('node:assert/strict');
const { streamReply } = require('../src/utils/streamReply.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function createMsg(content, events, failEdits) {
    return {
        content,
        async edit(text) {
            events.push(['edit', text]);
            if (failEdits) throw new Error('Unknown Message');
            this.content = text;
            return this;
        },
    };
}

function fakeMessage({ failEdits = false } = {}) {
    const events = [];
    const channel = {
        sent: [],
        async send(opts) {
            events.push(['send', opts.content]);
            channel.sent.push(opts.content);
            return createMsg(opts.content, events, false);
        },
    };
    const message = {
        content: '',
        channel,
        events,
        async reply(opts) {
            events.push(['reply', opts.content]);
            const msg = createMsg(opts.content, events, failEdits);
            message.replyMsg = msg;
            return msg;
        },
    };
    return message;
}

test('akış: ilk parça gönderilir, sonra düzenlenir, tam cevap yazılır', async () => {
    const message = fakeMessage();
    const result = await streamReply(message, async (onText) => {
        onText('Merhaba');
        await sleep(15);
        onText('Merhaba dünya');
        await sleep(15);
        return 'Merhaba dünya!';
    }, { firstDelayMs: 2, editEveryMs: 2 });

    assert.equal(result.mode, 'stream');
    assert.equal(message.replyMsg.content, 'Merhaba dünya!');
    assert.equal(message.events[0][0], 'reply', 'ilk parça reply ile gitmeli');
    assert.ok(message.events.some((e) => e[0] === 'edit'), 'en az bir edit olmalı');
    assert.equal(message.channel.sent.length, 0, 'yeni mesaj gönderilmemeli');
});

test('akış: mesaj ortada silinirse cevap yeni mesaj olarak gider', async () => {
    const message = fakeMessage({ failEdits: true });
    const result = await streamReply(message, async (onText) => {
        onText('Merhaba');
        await sleep(15);
        onText('Merhaba dünya');
        await sleep(15);
        return 'Merhaba dünya!';
    }, { firstDelayMs: 2, editEveryMs: 2 });

    assert.equal(result.mode, 'resend');
    assert.equal(message.channel.sent.length, 1);
    assert.equal(message.channel.sent[0], 'Merhaba dünya!');
});

test('akış yoksa (araç turu sonrası tek cevap) reply ile gönderilir', async () => {
    const message = fakeMessage();
    const result = await streamReply(message, async () => 'Tek parça cevap', {
        firstDelayMs: 2,
        editEveryMs: 2,
    });

    assert.equal(result.mode, 'reply');
    assert.equal(message.replyMsg.content, 'Tek parça cevap');
});

test('cevap hiç gelmezse hata yukarı çıkar', async () => {
    const message = fakeMessage();
    await assert.rejects(
        () => streamReply(message, async () => { throw new Error('model yok'); }),
        /model yok/
    );
});
