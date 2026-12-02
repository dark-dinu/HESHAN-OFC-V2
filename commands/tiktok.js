const axios = require('axios');

const API_KEY = process.env.CHAMA_API_KEY || 'chama_api_9c55e3c6d014abbdf65054f9046a920b';
const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';
const pendingTt = new Map();
const lastChatPending = new Map();
const attachedSockets = new WeakSet();

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36';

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
    let guard = 0;
    while (cur && guard++ < 8) {
        if (cur.ephemeralMessage?.message) { cur = cur.ephemeralMessage.message; continue; }
        if (cur.viewOnceMessage?.message) { cur = cur.viewOnceMessage.message; continue; }
        if (cur.viewOnceMessageV2?.message) { cur = cur.viewOnceMessageV2.message; continue; }
        if (cur.viewOnceMessageV2Extension?.message) { cur = cur.viewOnceMessageV2Extension.message; continue; }
        if (cur.editedMessage?.message) { cur = cur.editedMessage.message; continue; }
        if (cur.associatedChildMessage?.message) { cur = cur.associatedChildMessage.message; continue; }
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
        m.buttonsResponseMessage?.selectedButtonId ||
        m.listResponseMessage?.singleSelectReply?.selectedRowId ||
        ''
    ).trim();

    const stanzaId =
        m.extendedTextMessage?.contextInfo?.stanzaId ||
        m.imageMessage?.contextInfo?.stanzaId ||
        m.videoMessage?.contextInfo?.stanzaId ||
        m.audioMessage?.contextInfo?.stanzaId ||
        m.documentMessage?.contextInfo?.stanzaId ||
        rawMsg?.message?.extendedTextMessage?.contextInfo?.stanzaId ||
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
                    k.includes('nowm') || k.includes('watermark') || k.includes('download') || k.includes('url') ||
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
        `https://tikwm.com/api/?url=${encodeURIComponent(targetUrl)}&hd=1`,
        `https://api.chamindu.site/api/v1/tiktok?url=${encodeURIComponent(targetUrl)}&api_key=${API_KEY}`
    ];

    let best = null;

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

            const payload = {
                noWatermark,
                watermark,
                audio,
                title: d?.title || d?.desc || d?.caption || 'TikTok Video',
                author: d?.author?.nickname || d?.author?.unique_id || (typeof d?.author === 'string' ? d.author : null) || 'TikTok Creator',
                duration: d?.duration ? `${d.duration}s` : 'N/A',
                thumbnail: fixUrl(d?.cover || d?.origin_cover || d?.thumbnail || d?.thumb || null)
            };

            if (noWatermark || watermark || audio) {
                if (!best) best = payload;
                else {
                    best.noWatermark = best.noWatermark || payload.noWatermark;
                    best.watermark = best.watermark || payload.watermark;
                    best.audio = best.audio || payload.audio;
                }
                if (best.noWatermark && best.watermark) break;
            }
        } catch (_) {}
    }

    if (!best) throw new Error('Could not fetch TikTok media links.');
    return best;
}

async function downloadBuffer(url) {
    const headers = {
        'User-Agent': UA,
        'Accept': '*/*'
    };
    if (!/tikwm\.com/i.test(url)) {
        headers['Referer'] = 'https://www.tiktok.com/';
    }

    const res = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 45000,
        maxRedirects: 5,
        headers
    });

    const ct = String(res.headers['content-type'] || '');
    if (/text\/html|application\/json/i.test(ct)) {
        throw new Error(`Invalid content-type: ${ct}`);
    }

    const buf = Buffer.from(res.data);
    if (!buf || buf.length < 2048) {
        throw new Error(`Empty/corrupt media (${buf?.length || 0} bytes)`);
    }
    return buf;
}

async function deliverVideo(sock, chatId, msg, urls, caption, fileName) {
    const list = [...new Set((Array.isArray(urls) ? urls : [urls]).filter(Boolean))];
    if (!list.length) throw new Error('Video link not available');

    let lastErr = 'Failed to send video';

    // 1. Try buffer download + video message, then document fallback
    for (const u of list) {
        try {
            const buf = await downloadBuffer(u);
            try {
                await sock.sendMessage(chatId, {
                    video: buf,
                    mimetype: 'video/mp4',
                    caption
                }, { quoted: msg });
                return;
            } catch (sendErr) {
                lastErr = sendErr.message;
                await sock.sendMessage(chatId, {
                    document: buf,
                    mimetype: 'video/mp4',
                    fileName,
                    caption
                }, { quoted: msg });
                return;
            }
        } catch (dlErr) {
            lastErr = dlErr.message;
        }
    }

    // 2. Direct URL fallback to WhatsApp
    for (const u of list) {
        try {
            await sock.sendMessage(chatId, {
                video: { url: u },
                mimetype: 'video/mp4',
                caption
            }, { quoted: msg });
            return;
        } catch (urlErr) {
            lastErr = urlErr.message;
        }
    }

    throw new Error(lastErr);
}

async function deliverAudio(sock, chatId, msg, urls) {
    const list = [...new Set((Array.isArray(urls) ? urls : [urls]).filter(Boolean))];
    if (!list.length) throw new Error('Audio link not available');

    let lastErr = 'Failed to send audio';

    for (const u of list) {
        try {
            const buf = await downloadBuffer(u);
            await sock.sendMessage(chatId, {
                audio: buf,
                mimetype: 'audio/mp4',
                ptt: false,
                fileName: 'HESHAN_OFC_TT_AUDIO.mp3'
            }, { quoted: msg });
            return;
        } catch (e) {
            lastErr = e.message;
        }
    }

    for (const u of list) {
        try {
            await sock.sendMessage(chatId, {
                audio: { url: u },
                mimetype: 'audio/mp4',
                ptt: false,
                fileName: 'HESHAN_OFC_TT_AUDIO.mp3'
            }, { quoted: msg });
            return;
        } catch (e) {
            lastErr = e.message;
        }
    }

    throw new Error(lastErr);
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

                const chatId = msg.key.remoteJid;
                let entry = stanzaId && pendingTt.has(stanzaId) ? pendingTt.get(stanzaId) : null;

                // Fallback to recent card in the same chat if stanzaId wasn't matched
                if (!entry && chatId && lastChatPending.has(chatId)) {
                    const recent = lastChatPending.get(chatId);
                    if (recent && Date.now() - recent.createdAt < 5 * 60 * 1000) {
                        entry = recent;
                    }
                }

                if (!entry) continue;

                await sock.sendMessage(chatId, { react: { text: '⬇️', key: msg.key } }).catch(() => {});

                let fresh = entry.data;
                try {
                    fresh = await fetchTikTokPayload(entry.sourceUrl);
                } catch (_) {}

                const caption = `🎵 *${fresh.title}*\n\n${FOOTER}`;

                if (choice === '1') {
                    await deliverVideo(
                        sock,
                        chatId,
                        msg,
                        [fresh.noWatermark, entry.data?.noWatermark, fresh.watermark, entry.data?.watermark],
                        caption,
                        'HESHAN_OFC_TT_NOWM.mp4'
                    );
                } else if (choice === '2') {
                    await deliverVideo(
                        sock,
                        chatId,
                        msg,
                        [fresh.watermark, entry.data?.watermark, fresh.noWatermark, entry.data?.noWatermark],
                        caption,
                        'HESHAN_OFC_TT_WM.mp4'
                    );
                } else if (choice === '3') {
                    await deliverAudio(
                        sock,
                        chatId,
                        msg,
                        [fresh.audio, entry.data?.audio, fresh.noWatermark, fresh.watermark]
                    );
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

            const record = {
                sourceUrl: rawUrl,
                data: info,
                createdAt: Date.now()
            };

            if (sentCard?.key?.id) {
                pendingTt.set(sentCard.key.id, record);
                setTimeout(() => pendingTt.delete(sentCard.key.id), 10 * 60 * 1000);
            }
            lastChatPending.set(msg.key.remoteJid, record);
        } catch (err) {
            console.error('[tt]', err.message);
            await sock.sendMessage(msg.key.remoteJid, { react: { text: '❌', key: msg.key } }).catch(() => {});
            await sock.sendMessage(msg.key.remoteJid, {
                text: `❌ *TikTok Error:* ${err.message}\n\n${FOOTER}`
            }, { quoted: msg });
        }
    }
};
