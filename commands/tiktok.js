const axios = require('axios');

// 👉 PUT YOUR CHAMA / TIKTOK API KEY HERE
const API_KEY = process.env.CHAMA_API_KEY || 'chama_api_9c55e3c6d014abbdf65054f9046a920b';
const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36';

// Key format: `${botKey}:${chatId}:${cardMsgId}` -> tiktok pending item
const pendingByCard = new Map();
const boundSockets = new WeakSet();

function getBotKey(sock) {
    const num = String(sock?.user?.id || '').split(':')[0].split('@')[0];
    const lid = String(sock?.user?.lid || '').split(':')[0].split('@')[0];
    return sock?.sessionId || num || lid || 'default';
}

function getQuotedContext(msg) {
    const m = msg?.message?.ephemeralMessage?.message || msg?.message;
    const ctx =
        m?.extendedTextMessage?.contextInfo ||
        m?.imageMessage?.contextInfo ||
        m?.videoMessage?.contextInfo ||
        m?.documentMessage?.contextInfo ||
        null;
    return {
        stanzaId: ctx?.stanzaId || null,
        participant: ctx?.participant || null
    };
}

function isMessageFromThisBot(sock, participantJid) {
    if (!participantJid) return false;
    const pNum = String(participantJid).split(':')[0].split('@')[0];
    const selfNum = String(sock?.user?.id || '').split(':')[0].split('@')[0];
    const selfLid = String(sock?.user?.lid || '').split(':')[0].split('@')[0];
    return Boolean(pNum && ((selfNum && pNum === selfNum) || (selfLid && pNum === selfLid)));
}

function extractUrl(txt) {
    const m = String(txt || '').match(/https?:\/\/[^\s]+/i);
    if (!m) return '';
    const u = m[0].replace(/[)\]>.,;]+$/g, '');
    return /(tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com)/i.test(u) ? u : '';
}

function fixUrl(u) {
    if (!u || typeof u !== 'string') return null;
    if (u.startsWith('//')) return 'https:' + u;
    if (u.startsWith('/')) return 'https://www.tikwm.com' + u;
    return /^https?:\/\//i.test(u) ? u : null;
}

async function fetchTikTok(url) {
    const eps = [
        `https://api.chamindu.site/api/v1/tiktok?url=${encodeURIComponent(url)}&api_key=${API_KEY}`,
        `https://tikwm.com/api/?url=${encodeURIComponent(url)}&hd=1`
    ];

    for (const ep of eps) {
        try {
            const { data } = await axios.get(ep, { timeout: 20000, headers: { 'User-Agent': UA } });
            const d = data?.result || data?.data || data;
            if (!d || typeof d !== 'object') continue;

            const noWatermark = fixUrl(d?.no_watermark || d?.noWatermark || d?.nowm || d?.hdplay || d?.play);
            const watermark = fixUrl(d?.watermark || d?.with_watermark || d?.wm || d?.wmplay);
            const audio = fixUrl(d?.audio || d?.music || d?.music_url || d?.mp3);

            if (noWatermark || watermark || audio) {
                return {
                    noWatermark: noWatermark || watermark,
                    watermark: watermark || noWatermark,
                    audio,
                    title: d?.title || d?.desc || 'TikTok Video',
                    author: d?.author?.nickname || d?.author?.unique_id || (typeof d?.author === 'string' ? d.author : 'TikTok Creator'),
                    duration: d?.duration ? `${d.duration}s` : 'N/A',
                    thumbnail: fixUrl(d?.cover || d?.origin_cover || d?.thumbnail || d?.thumb)
                };
            }
        } catch (_) {}
    }
    throw new Error('Could not fetch TikTok media links');
}

async function dlBuf(url) {
    const headers = { 'User-Agent': UA, 'Accept': '*/*' };
    if (!/tikwm\.com/i.test(url)) headers['Referer'] = 'https://www.tiktok.com/';
    const res = await axios.get(url, { responseType: 'arraybuffer', timeout: 45000, maxRedirects: 5, headers });
    const ct = String(res.headers['content-type'] || '').toLowerCase();
    if (ct.includes('text/html') || ct.includes('application/json')) throw new Error('Invalid media response');
    const buf = Buffer.from(res.data);
    if (!buf || buf.length < 2048) throw new Error('Empty media buffer');
    return buf;
}

async function sendVid(sock, chatId, msg, urls, caption, fileName) {
    const list = [...new Set((urls || []).filter(Boolean))];
    let lastErr = 'Video failed';
    for (const u of list) {
        try {
            const buf = await dlBuf(u);
            try {
                await sock.sendMessage(chatId, { video: buf, mimetype: 'video/mp4', caption }, { quoted: msg });
                return;
            } catch {
                await sock.sendMessage(chatId, { document: buf, mimetype: 'video/mp4', fileName, caption }, { quoted: msg });
                return;
            }
        } catch (e) { lastErr = e.message; }
    }
    for (const u of list) {
        try {
            await sock.sendMessage(chatId, { video: { url: u }, mimetype: 'video/mp4', caption }, { quoted: msg });
            return;
        } catch (e) { lastErr = e.message; }
    }
    throw new Error(lastErr);
}

function attachListener(sock) {
    if (!sock?.ev || boundSockets.has(sock)) return;
    boundSockets.add(sock);

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify') return;
        const botKey = getBotKey(sock);

        for (const msg of messages) {
            try {
                if (!msg?.message || !msg?.key?.remoteJid) continue;
                const m = msg.message.ephemeralMessage?.message || msg.message;
                const choice = (m.conversation || m.extendedTextMessage?.text || '').trim();
                if (!['1', '2', '3'].includes(choice)) continue;

                const { stanzaId, participant } = getQuotedContext(msg);
                if (!stanzaId) continue;

                const chatId = msg.key.remoteJid;
                const cardKey = `${botKey}:${chatId}:${stanzaId}`;
                const entry = pendingByCard.get(cardKey);

                // Only respond if replying directly to a TikTok card sent by THIS bot
                if (!entry || !isMessageFromThisBot(sock, participant)) continue;
                if (Date.now() - entry.at > 10 * 60 * 1000) {
                    pendingByCard.delete(cardKey);
                    continue;
                }

                await sock.sendMessage(chatId, { react: { text: '⬇️', key: msg.key } }).catch(() => {});
                let info = entry.data;
                try { info = await fetchTikTok(entry.url); } catch (_) {}

                const caption = `🎵 *${info.title}*\n\n${FOOTER}`;
                if (choice === '1') {
                    await sendVid(sock, chatId, msg, [info.noWatermark, info.watermark], caption, 'HESHAN_OFC_NOWM.mp4');
                } else if (choice === '2') {
                    await sendVid(sock, chatId, msg, [info.watermark, info.noWatermark], caption, 'HESHAN_OFC_WM.mp4');
                } else if (choice === '3') {
                    const aUrl = info.audio || info.noWatermark || info.watermark;
                    const buf = await dlBuf(aUrl);
                    await sock.sendMessage(chatId, { audio: buf, mimetype: 'audio/mp4', fileName: 'HESHAN_OFC_TT.mp3' }, { quoted: msg });
                }
                await sock.sendMessage(chatId, { react: { text: '✅', key: msg.key } }).catch(() => {});
            } catch (err) {
                await sock.sendMessage(msg.key.remoteJid, { react: { text: '❌', key: msg.key } }).catch(() => {});
                await sock.sendMessage(msg.key.remoteJid, { text: `❌ *TikTok Error:* ${err.message}\n\n${FOOTER}` }, { quoted: msg }).catch(() => {});
            }
        }
    });
}

module.exports = {
    name: 'tiktok',
    aliases: ['tt', 'ttdl', 'tik'],
    category: 'media',
    description: 'Download TikTok (1: No-WM, 2: WM, 3: Audio)',
    attach: attachListener,
    async execute({ sock, msg, text, from, settings, reply, react }) {
        attachListener(sock);
        const q = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
        const qTxt = q?.conversation || q?.extendedTextMessage?.text || '';
        const url = extractUrl(text || qTxt);

        if (!url) return reply(`🎵 Usage: *${settings.prefix}tt <tiktok link>*\n\n${FOOTER}`);
        await react('🔍');

        const info = await fetchTikTok(url);
        const card =
            `╭━━━〔 🎵 *${settings.botName} TIKTOK* 〕━━━╮\n` +
            `┃\n` +
            `┃ 📝 *Title:* ${info.title}\n` +
            `┃ 👤 *Creator:* ${info.author}\n` +
            `┃ ⏱️ *Duration:* ${info.duration}\n` +
            `┃\n` +
            `╰━━━━━━━━━━━━━━━━━━━━━━━━━╯\n\n` +
            `🔢 *Reply with a number:*\n` +
            `1️⃣ *No Watermark Video*\n` +
            `2️⃣ *Watermark Video*\n` +
            `3️⃣ *Audio File*\n\n${FOOTER}`;

        let sent = null;
        if (info.thumbnail) {
            try { sent = await sock.sendMessage(from, { image: { url: info.thumbnail }, caption: card }, { quoted: msg }); } catch (_) {}
        }
        if (!sent) sent = await sock.sendMessage(from, { text: card }, { quoted: msg });

        const cardId = sent?.key?.id;
        if (cardId) {
            const botKey = getBotKey(sock);
            pendingByCard.set(`${botKey}:${from}:${cardId}`, { url, data: info, at: Date.now() });
        }
    }
};
