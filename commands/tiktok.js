const axios = require('axios');

const API_KEY = process.env.CHAMA_API_KEY || 'chama_api_9c55e3c6d014abbdf65054f9046a920b';
const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';
const pendingTt = new Map();
const attachedSockets = new WeakSet();

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

function extractUrl(text) {
    const match = String(text || '').match(/https?:\/\/[^\s]+/i);
    return match ? match[0].replace(/[)\]>.,]+$/g, '') : '';
}

function fixUrl(u) {
    if (!u || typeof u !== 'string') return null;
    if (u.startsWith('//')) return 'https:' + u;
    if (u.startsWith('/')) return 'https://www.tikwm.com' + u;
    return u;
}

function unwrapMessage(m) {
    let cur = m;
    while (cur) {
        if (cur.ephemeralMessage?.message) { cur = cur.ephemeralMessage.message; continue; }
        if (cur.viewOnceMessage?.message) { cur = cur.viewOnceMessage.message; continue; }
        if (cur.viewOnceMessageV2?.message) { cur = cur.viewOnceMessageV2.message; continue; }
        if (cur.viewOnceMessageV2Extension?.message) { cur = cur.viewOnceMessageV2Extension.message; continue; }
        if (cur.editedMessage?.message) { cur = cur.editedMessage.message; continue; }
        break;
    }
    return cur || {};
}

function getReplyTextAndStanza(rawMsg) {
    const m = unwrapMessage(rawMsg?.message);
    const choice = (
        m.conversation ||
        m.extendedTextMessage?.text ||
        m.imageMessage?.caption ||
        m.videoMessage?.caption ||
        ''
    ).trim();

    const stanzaId =
        m.extendedTextMessage?.contextInfo?.stanzaId ||
        m.imageMessage?.contextInfo?.stanzaId ||
        m.videoMessage?.contextInfo?.stanzaId ||
        m.audioMessage?.contextInfo?.stanzaId ||
        m.documentMessage?.contextInfo?.stanzaId ||
        null;

    return { choice, stanzaId };
}

function collectUrls(root) {
    const videos = [];
    const audios = [];
    const seen = new Set();

    function walk(node, keyHint = '') {
        if (!node || typeof node !== 'object') {
            if (typeof node === 'string' && /^https?:\/\//i.test(node)) {
                const u = node.toLowerCase();
                const k = keyHint.toLowerCase();
                if (/\.(jpe?g|png|webp|gif)(\?|$)/i.test(u)) return;
                if (k.includes('music') || k.includes('audio') || k.includes('mp3') || u.includes('.mp3')) {
                    if (!audios.includes(node)) audios.push(node);
                } else if (
                    k.includes('play') || k.includes('video') || k.includes('wm') ||
                    k.includes('nowm') || k.includes('watermark') || k.includes('url') ||
                    u.includes('.mp4') || u.includes('tiktokcdn') || u.includes('tikwm')
                ) {
                    if (!videos.includes(node)) videos.push(node);
                }
            }
            return;
        }
        if (seen.has(node)) return;
        seen.add(node);
        for (const [k, v] of Object.entries(node)) {
            walk(v, k);
        }
    }

    walk(root);
    return { videos, audios };
}

async function fetchTikTokPayload(targetUrl) {
    const endpoints = [
        `https://api.chamindu.site/api/v1/tiktok?url=${encodeURIComponent(targetUrl)}&api_key=${API_KEY}`,
        `https://tikwm.com/api/?url=${encodeURIComponent(targetUrl)}&hd=1`
    ];

    for (const ep of endpoints) {
        try {
            const { data } = await axios.get(ep, {
                timeout: 15000,
                headers: { 'User-Agent': UA }
            });
            const d = data?.result || data?.data || data;
            if (!d || typeof d !== 'object') continue;

            const { videos, audios } = collectUrls(d);

            const noWatermark = fixUrl(
                d?.hdplay ||
                d?.play ||
                d?.no_watermark ||
                d?.noWatermark ||
                d?.nowm ||
                videos[0] ||
                null
            );

            const watermark = fixUrl(
                d?.wmplay ||
                d?.watermark ||
                d?.with_watermark ||
                d?.wm ||
                videos[1] ||
                videos[0] ||
                null
            );

            const audio = fixUrl(
                d?.music ||
                d?.music_url ||
                d?.audio ||
                d?.mp3 ||
                audios[0] ||
                null
            );

            if (noWatermark || watermark || audio) {
                return {
                    noWatermark,
                    watermark,
                    audio,
                    title: d?.title || d?.desc || d?.caption || 'TikTok Video',
                    author: d?.author?.nickname || d?.author?.unique_id || (typeof d?.author === 'string' ? d.author : null) || 'TikTok Creator',
                    duration: d?.duration ? `${d.duration}s` : 'N/A',
                    thumbnail: fixUrl(d?.cover || d?.origin_cover || d?.thumbnail || d?.thumb || null)
                };
            }
        } catch (_) {}
    }

    throw new Error('Could not fetch TikTok media links.');
}

async function downloadBuffer(url) {
    const headers = { 'User-Agent': UA, 'Accept': '*/*' };
    if (!/tikwm\.com/i.test(url)) headers['Referer'] = 'https://www.tiktok.com/';

    const res = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 60000,
        maxRedirects: 5,
        headers
    });

    const ct = String(res.headers['content-type'] || '');
    if (/text\/|json/i.test(ct)) throw new Error('Not a media file: ' + ct);

    const buf = Buffer.from(res.data);
    if (!buf || buf.length < 2048) {
        throw new Error(`Invalid/empty file (${buf?.length || 0} bytes)`);
    }
    return buf;
}

async function downloadFirst(candidates) {
    let lastErr = '';
    for (const u of candidates) {
        try {
            return await downloadBuffer(u);
        } catch (e) {
            lastErr = e.message;
            console.error('[tt] download failed:', u, '->', e.message);
        }
    }
    throw new Error(lastErr || 'Failed to download video');
}

async function sendVideo(sock, chatId, msg, buf, caption, fileName) {
    try {
        await sock.sendMessage(chatId, {
            video: buf,
            mimetype: 'video/mp4',
            caption
        }, { quoted: msg });
    } catch (e) {
        console.error('[tt] video send failed, sending as document:', e.message);
        await sock.sendMessage(chatId, {
            document: buf,
            mimetype: 'video/mp4',
            fileName,
            caption
        }, { quoted: msg });
    }
}

function attachReplyListener(sock) {
    if (!sock?.ev || attachedSockets.has(sock)) return;
    attachedSockets.add(sock);

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify') return;
        for (const msg of messages) {
            try {
                if (!msg?.message) continue;
                const { choice, stanzaId } = getReplyTextAndStanza(msg);
                if (!['1', '2', '3'].includes(choice)) continue;
                if (!stanzaId || !pendingTt.has(stanzaId)) continue;

                const entry = pendingTt.get(stanzaId);
                const chatId = msg.key.remoteJid;

                await sock.sendMessage(chatId, { react: { text: '⬇️', key: msg.key } }).catch(() => {});

                let fresh = entry.data;
                try {
                    fresh = await fetchTikTokPayload(entry.sourceUrl);
                } catch (_) {}

                const caption = `🎵 *${fresh.title}*\n\n${FOOTER}`;

                if (choice === '1') {
                    const candidates = [fresh.noWatermark, fresh.watermark].filter(Boolean);
                    if (!candidates.length) throw new Error('No-watermark video URL not found');

                    const buf = await downloadFirst(candidates);
                    await sendVideo(sock, chatId, msg, buf, caption, 'HESHAN_OFC_TT_NOWM.mp4');

                } else if (choice === '2') {
                    const candidates = [fresh.watermark, fresh.noWatermark].filter(Boolean);
                    if (!candidates.length) throw new Error('Watermark video URL not found');

                    const buf = await downloadFirst(candidates);
                    await sendVideo(sock, chatId, msg, buf, caption, 'HESHAN_OFC_TT_WM.mp4');

                } else if (choice === '3') {
                    const audioUrl = fresh.audio || fresh.noWatermark || fresh.watermark;
                    if (!audioUrl) throw new Error('Audio URL not found');

                    const audioBuf = await downloadBuffer(audioUrl);
                    await sock.sendMessage(chatId, {
                        audio: audioBuf,
                        mimetype: 'audio/mpeg',
                        fileName: 'HESHAN_OFC_TT_AUDIO.mp3'
                    }, { quoted: msg });
                }

                await sock.sendMessage(chatId, { react: { text: '✅', key: msg.key } }).catch(() => {});
            } catch (err) {
                console.error('[tt-reply]', err.message);
                await sock.sendMessage(msg.key.remoteJid, { react: { text: '❌', key: msg.key } }).catch(() => {});
                await sock.sendMessage(msg.key.remoteJid, {
                    text: `❌ *TikTok Download Failed:* ${err.message}\n\n${FOOTER}`
                }, { quoted: msg }).catch(() => {});
            }
        }
    });
}

module.exports = {
    name: 'tt',
    aliases: ['tiktok', 'ttdl', 'tik'],
    description: 'Download TikTok videos (No Watermark, Watermark, or Audio)',
    async execute({ sock, msg, text, settings }) {
        attachReplyListener(sock);

        const m = unwrapMessage(msg.message);
        const quotedText =
            m.extendedTextMessage?.contextInfo?.quotedMessage?.conversation ||
            m.extendedTextMessage?.contextInfo?.quotedMessage?.extendedTextMessage?.text ||
            '';

        const rawUrl = extractUrl(text || quotedText);

        if (!rawUrl || !/(tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com)/i.test(rawUrl)) {
            return await sock.sendMessage(msg.key.remoteJid, {
                text: `🎵 *${settings.botName} TIKTOK DOWNLOADER*\n\nUsage: *${settings.prefix}tt <tiktok link>*\n\n${FOOTER}`
            }, { quoted: msg });
        }

        await sock.sendMessage(msg.key.remoteJid, { react: { text: '🔍', key: msg.key } }).catch(() => {});

        try {
            const info = await fetchTikTokPayload(rawUrl);

            const cardText =
                `╭━━━〔 🎵 *${settings.botName} TIKTOK* 〕━━━╮\n` +
                `┃\n` +
                `┃ 📝 *Title:* ${info.title}\n` +
                `┃ 👤 *Creator:* ${info.author}\n` +
                `┃ ⏱️ *Duration:* ${info.duration}\n` +
                `┃ 🎬 *No WM:* ${info.noWatermark ? 'Available ✅' : 'N/A ❌'}\n` +
                `┃ 💧 *WM:* ${info.watermark ? 'Available ✅' : 'N/A ❌'}\n` +
                `┃\n` +
                `╰━━━━━━━━━━━━━━━━━━━━━━╯\n\n` +
                `🔢 *Reply with a number to download:*\n\n` +
                `1️⃣  *No Watermark Video* 🎬 _(Clean HD)_\n` +
                `2️⃣  *Watermark Video* 💧 _(With WM)_\n` +
                `3️⃣  *Audio File* 🎵 _(MP3 / Sound)_\n\n` +
                `${FOOTER}`;

            let sentCard = null;
            if (info.thumbnail) {
                try {
                    sentCard = await sock.sendMessage(msg.key.remoteJid, {
                        image: { url: info.thumbnail },
                        caption: cardText
                    }, { quoted: msg });
                } catch (_) {}
            }

            if (!sentCard) {
                sentCard = await sock.sendMessage(msg.key.remoteJid, { text: cardText }, { quoted: msg });
            }

            if (sentCard?.key?.id) {
                pendingTt.set(sentCard.key.id, {
                    sourceUrl: rawUrl,
                    data: info
                });
                setTimeout(() => pendingTt.delete(sentCard.key.id), 10 * 60 * 1000);
            }
        } catch (err) {
            console.error('[tt]', err.message);
            await sock.sendMessage(msg.key.remoteJid, { react: { text: '❌', key: msg.key } }).catch(() => {});
            await sock.sendMessage(msg.key.remoteJid, {
                text: `❌ *TikTok Error:* ${err.message}\n\n${FOOTER}`
            }, { quoted: msg });
        }
    }
};
