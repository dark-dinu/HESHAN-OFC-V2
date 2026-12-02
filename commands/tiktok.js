const axios = require('axios');

const API_URL = 'https://api.chamindu.site/api/v1/tiktok';
const API_KEY = process.env.CHAMA_API_KEY || 'chama_api_9c55e3c6d014abbdf65054f9046a920b';
const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';

const pendingByChat = new Map();
const boundSockets = new WeakSet();

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36';

function extractTikTokUrl(input) {
    const match = String(input || '').match(/https?:\/\/[^\s]+/i);
    if (!match) return '';
    const clean = match[0].replace(/[)\]>.,;]+$/g, '');
    return /(tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com)/i.test(clean) ? clean : '';
}

function normalizeUrl(raw) {
    if (!raw || typeof raw !== 'string') return null;
    const u = raw.trim();
    if (!u) return null;
    if (u.startsWith('//')) return 'https:' + u;
    return /^https?:\/\//i.test(u) ? u : null;
}

function unwrapMsg(m) {
    let cur = m;
    let steps = 0;
    while (cur && steps++ < 8) {
        if (cur.ephemeralMessage?.message) { cur = cur.ephemeralMessage.message; continue; }
        if (cur.viewOnceMessage?.message) { cur = cur.viewOnceMessage.message; continue; }
        if (cur.viewOnceMessageV2?.message) { cur = cur.viewOnceMessageV2.message; continue; }
        if (cur.viewOnceMessageV2Extension?.message) { cur = cur.viewOnceMessageV2Extension.message; continue; }
        if (cur.editedMessage?.message) { cur = cur.editedMessage.message; continue; }
        break;
    }
    return cur || {};
}

function getMsgText(rawMsg) {
    const m = unwrapMsg(rawMsg?.message);
    return (
        m.conversation ||
        m.extendedTextMessage?.text ||
        m.imageMessage?.caption ||
        m.videoMessage?.caption ||
        m.buttonsResponseMessage?.selectedButtonId ||
        m.listResponseMessage?.singleSelectReply?.selectedRowId ||
        ''
    ).trim();
}

function getQuotedStanzaId(rawMsg) {
    const m = unwrapMsg(rawMsg?.message);
    return (
        m.extendedTextMessage?.contextInfo?.stanzaId ||
        m.imageMessage?.contextInfo?.stanzaId ||
        m.videoMessage?.contextInfo?.stanzaId ||
        m.audioMessage?.contextInfo?.stanzaId ||
        m.documentMessage?.contextInfo?.stanzaId ||
        null
    );
}

function scanLinks(root) {
    const videos = [];
    const audios = [];
    const images = [];
    const visited = new Set();

    function walk(val, key = '') {
        if (!val) return;
        if (typeof val === 'string') {
            const url = normalizeUrl(val);
            if (!url) return;
            const lUrl = url.toLowerCase();
            const lKey = key.toLowerCase();

            if (/\.(jpe?g|png|webp|gif)(\?|$)/i.test(lUrl) || lKey.includes('cover') || lKey.includes('thumb') || lKey.includes('avatar')) {
                if (!images.includes(url)) images.push(url);
                return;
            }

            if (lKey.includes('music') || lKey.includes('audio') || lKey.includes('mp3') || lUrl.includes('.mp3')) {
                if (!audios.includes(url)) audios.push(url);
                return;
            }

            if (
                lKey.includes('play') ||
                lKey.includes('video') ||
                lKey.includes('wm') ||
                lKey.includes('nowm') ||
                lKey.includes('watermark') ||
                lKey.includes('download') ||
                lKey.includes('url') ||
                lUrl.includes('.mp4') ||
                lUrl.includes('tiktokcdn') ||
                lUrl.includes('tikwm')
            ) {
                if (!videos.includes(url)) videos.push(url);
            }
            return;
        }

        if (typeof val !== 'object') return;
        if (visited.has(val)) return;
        visited.add(val);

        if (Array.isArray(val)) {
            for (const item of val) walk(item, key);
        } else {
            for (const [k, v] of Object.entries(val)) walk(v, k);
        }
    }

    walk(root);
    return { videos, audios, images };
}

async function queryChaminduTikTok(tiktokUrl) {
    const endpoint = `${API_URL}?url=${encodeURIComponent(tiktokUrl)}&api_key=${encodeURIComponent(API_KEY)}`;
    const { data } = await axios.get(endpoint, {
        timeout: 25000,
        headers: {
            'User-Agent': UA,
            'Accept': 'application/json, text/plain, */*'
        }
    });

    const d = data?.result || data?.data || data;
    if (!d || typeof d !== 'object') {
        throw new Error(data?.message || 'Empty response from Chamindu TikTok API');
    }

    const { videos, audios, images } = scanLinks(d);

    const noWatermark = normalizeUrl(
        d?.no_watermark ||
        d?.noWatermark ||
        d?.nowm ||
        d?.hdplay ||
        d?.play ||
        d?.video_no_watermark ||
        videos[0]
    );

    const watermark = normalizeUrl(
        d?.watermark ||
        d?.with_watermark ||
        d?.wm ||
        d?.wmplay ||
        d?.video_watermark ||
        videos[1] ||
        videos[0]
    );

    const audio = normalizeUrl(
        d?.audio ||
        d?.music ||
        d?.music_url ||
        d?.mp3 ||
        d?.audio_url ||
        audios[0]
    );

    const thumbnail = normalizeUrl(
        d?.cover ||
        d?.origin_cover ||
        d?.thumbnail ||
        d?.thumb ||
        images[0]
    );

    if (!noWatermark && !watermark && !audio) {
        throw new Error(data?.message || 'Could not find video or audio URLs in API response');
    }

    const title = d?.title || d?.desc || d?.caption || 'TikTok Video';
    const author =
        d?.author?.nickname ||
        d?.author?.unique_id ||
        (typeof d?.author === 'string' ? d.author : null) ||
        'TikTok Creator';
    const duration = d?.duration ? `${d.duration}s` : 'N/A';

    return {
        title,
        author,
        duration,
        thumbnail,
        noWatermark,
        watermark,
        audio
    };
}

async function fetchFileBuffer(url) {
    const res = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 60000,
        maxRedirects: 5,
        headers: {
            'User-Agent': UA,
            'Referer': 'https://www.tiktok.com/',
            'Accept': '*/*'
        }
    });

    const contentType = String(res.headers?.['content-type'] || '').toLowerCase();
    if (contentType.includes('text/html') || contentType.includes('application/json')) {
        throw new Error(`Server returned ${contentType} instead of media`);
    }

    const buf = Buffer.from(res.data);
    if (!buf || buf.length < 2048) {
        throw new Error('Downloaded media file is too small or empty');
    }
    return buf;
}

async function sendTikTokVideo(sock, chatId, replyToMsg, urls, caption, filename) {
    const candidates = [...new Set((urls || []).filter(Boolean))];
    if (!candidates.length) throw new Error('No video URL available');

    let lastError = 'Video delivery failed';

    for (const url of candidates) {
        try {
            const buf = await fetchFileBuffer(url);
            try {
                await sock.sendMessage(chatId, {
                    video: buf,
                    mimetype: 'video/mp4',
                    caption
                }, { quoted: replyToMsg });
                return;
            } catch (vidErr) {
                lastError = vidErr.message;
                await sock.sendMessage(chatId, {
                    document: buf,
                    mimetype: 'video/mp4',
                    fileName: filename,
                    caption
                }, { quoted: replyToMsg });
                return;
            }
        } catch (dlErr) {
            lastError = dlErr.message;
        }
    }

    for (const url of candidates) {
        try {
            await sock.sendMessage(chatId, {
                video: { url },
                mimetype: 'video/mp4',
                caption
            }, { quoted: replyToMsg });
            return;
        } catch (streamErr) {
            lastError = streamErr.message;
        }
    }

    throw new Error(lastError);
}

async function sendTikTokAudio(sock, chatId, replyToMsg, urls) {
    const candidates = [...new Set((urls || []).filter(Boolean))];
    if (!candidates.length) throw new Error('No audio URL available');

    let lastError = 'Audio delivery failed';

    for (const url of candidates) {
        try {
            const buf = await fetchFileBuffer(url);
            await sock.sendMessage(chatId, {
                audio: buf,
                mimetype: 'audio/mp4',
                ptt: false,
                fileName: 'HESHAN_OFC_TIKTOK.mp3'
            }, { quoted: replyToMsg });
            return;
        } catch (dlErr) {
            lastError = dlErr.message;
        }
    }

    for (const url of candidates) {
        try {
            await sock.sendMessage(chatId, {
                audio: { url },
                mimetype: 'audio/mp4',
                ptt: false,
                fileName: 'HESHAN_OFC_TIKTOK.mp3'
            }, { quoted: replyToMsg });
            return;
        } catch (streamErr) {
            lastError = streamErr.message;
        }
    }

    throw new Error(lastError);
}

function ensureSelectionListener(sock) {
    if (!sock?.ev || boundSockets.has(sock)) return;
    boundSockets.add(sock);

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify') return;

        for (const msg of messages) {
            try {
                if (!msg?.message || !msg?.key?.remoteJid) continue;
                const choice = getMsgText(msg);
                if (!['1', '2', '3'].includes(choice)) continue;

                const chatId = msg.key.remoteJid;
                const session = pendingByChat.get(chatId);
                if (!session) continue;

                // Ignore stale sessions older than 10 minutes
                if (Date.now() - session.updatedAt > 10 * 60 * 1000) {
                    pendingByChat.delete(chatId);
                    continue;
                }

                // If user quoted a different non-card message, skip
                const quotedId = getQuotedStanzaId(msg);
                if (quotedId && session.cardId && quotedId !== session.cardId) {
                    continue;
                }

                await sock.sendMessage(chatId, { react: { text: '⬇️', key: msg.key } }).catch(() => {});

                let info = session.info;
                try {
                    info = await queryChaminduTikTok(session.sourceUrl);
                    session.info = info;
                } catch (_) {}

                const caption = `🎵 *${info.title}*\n\n${FOOTER}`;

                if (choice === '1') {
                    await sendTikTokVideo(
                        sock,
                        chatId,
                        msg,
                        [info.noWatermark, info.watermark],
                        caption,
                        'HESHAN_OFC_TT_NOWM.mp4'
                    );
                } else if (choice === '2') {
                    await sendTikTokVideo(
                        sock,
                        chatId,
                        msg,
                        [info.watermark, info.noWatermark],
                        caption,
                        'HESHAN_OFC_TT_WM.mp4'
                    );
                } else if (choice === '3') {
                    await sendTikTokAudio(
                        sock,
                        chatId,
                        msg,
                        [info.audio, info.noWatermark, info.watermark]
                    );
                }

                await sock.sendMessage(chatId, { react: { text: '✅', key: msg.key } }).catch(() => {});
            } catch (err) {
                console.error('[tiktok-select]', err.message);
                await sock.sendMessage(msg.key.remoteJid, { react: { text: '❌', key: msg.key } }).catch(() => {});
                await sock.sendMessage(msg.key.remoteJid, {
                    text: `❌ *TikTok Download Failed:* ${err.message}\n\n${FOOTER}`
                }, { quoted: msg }).catch(() => {});
            }
        }
    });
}

module.exports = {
    name: 'tiktok',
    aliases: ['tt', 'ttdl', 'tik'],
    description: 'Download TikTok videos (No Watermark, Watermark, or Audio) via Chamindu API',
    async execute({ sock, msg, text, settings }) {
        ensureSelectionListener(sock);

        const m = unwrapMsg(msg.message);
        const quotedText =
            m.extendedTextMessage?.contextInfo?.quotedMessage?.conversation ||
            m.extendedTextMessage?.contextInfo?.quotedMessage?.extendedTextMessage?.text ||
            '';

        const tiktokUrl = extractTikTokUrl(text || quotedText);

        if (!tiktokUrl) {
            return await sock.sendMessage(msg.key.remoteJid, {
                text:
                    `🎵 *${settings.botName} TIKTOK DOWNLOADER*\n\n` +
                    `Usage: *${settings.prefix}tiktok <url>* (or *${settings.prefix}tt <url>*)\n` +
                    `Example: *${settings.prefix}tt https://www.tiktok.com/@tiktok/video/7106594312292453675*\n\n` +
                    `${FOOTER}`
            }, { quoted: msg });
        }

        await sock.sendMessage(msg.key.remoteJid, { react: { text: '🔍', key: msg.key } }).catch(() => {});

        try {
            const info = await queryChaminduTikTok(tiktokUrl);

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

            pendingByChat.set(msg.key.remoteJid, {
                sourceUrl: tiktokUrl,
                cardId: sentCard?.key?.id || null,
                info,
                updatedAt: Date.now()
            });
        } catch (err) {
            console.error('[tiktok]', err.message);
            await sock.sendMessage(msg.key.remoteJid, { react: { text: '❌', key: msg.key } }).catch(() => {});
            await sock.sendMessage(msg.key.remoteJid, {
                text: `❌ *TikTok Error:* ${err.message}\n\n${FOOTER}`
            }, { quoted: msg });
        }
    }
};
