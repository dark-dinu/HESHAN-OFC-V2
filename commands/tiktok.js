const axios = require('axios');

const API_KEY = 'chama_api_9c55e3c6d014abbdf65054f9046a920b';
const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';
const pendingTt = new Map();
const attachedSockets = new WeakSet();

const MEDIA_HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    'Referer': 'https://www.tiktok.com/',
    'Accept': '*/*'
};

function extractUrl(text) {
    const match = String(text || '').match(/https?:\/\/[^\s]+/i);
    return match ? match[0].replace(/[)\]>.,]+$/g, '') : '';
}

async function resolveFinalUrl(rawUrl) {
    let current = rawUrl;
    for (let i = 0; i < 5; i++) {
        try {
            const res = await axios.get(current, {
                maxRedirects: 5,
                timeout: 15000,
                validateStatus: (s) => s >= 200 && s < 400,
                headers: MEDIA_HEADERS
            });
            const finalUrl = res?.request?.res?.responseUrl || res?.headers?.location;
            if (finalUrl && finalUrl !== current) {
                current = new URL(finalUrl, current).href;
                continue;
            }
            break;
        } catch (err) {
            if (err?.response?.headers?.location) {
                current = new URL(err.response.headers.location, current).href;
                continue;
            }
            break;
        }
    }
    return current;
}

function collectMediaUrls(root) {
    const videos = [];
    const audios = [];
    const seen = new Set();

    function walk(node, keyHint = '') {
        if (!node || seen.has(node)) return;
        if (typeof node === 'object') seen.add(node);

        if (typeof node === 'string' && /^https?:\/\//i.test(node)) {
            const lowerUrl = node.toLowerCase();
            const lowerKey = keyHint.toLowerCase();

            if (
                lowerKey.includes('music') ||
                lowerKey.includes('audio') ||
                lowerKey.includes('mp3') ||
                lowerKey.includes('sound') ||
                lowerUrl.includes('.mp3')
            ) {
                if (!audios.includes(node)) audios.push(node);
            } else if (
                lowerKey.includes('play') ||
                lowerKey.includes('video') ||
                lowerKey.includes('wm') ||
                lowerKey.includes('nowm') ||
                lowerKey.includes('watermark') ||
                lowerKey.includes('download') ||
                lowerKey.includes('url') ||
                lowerUrl.includes('.mp4') ||
                lowerUrl.includes('mime_type=video') ||
                lowerUrl.includes('tiktokv.com') ||
                lowerUrl.includes('tiktokcdn') ||
                lowerUrl.includes('tikwm.com')
            ) {
                if (!/\.(jpe?g|png|webp|gif)(\?|$)/i.test(lowerUrl)) {
                    if (!videos.includes(node)) videos.push(node);
                }
            }
            return;
        }

        if (Array.isArray(node)) {
            for (const item of node) walk(item, keyHint);
            return;
        }

        if (typeof node === 'object') {
            for (const [k, v] of Object.entries(node)) {
                walk(v, k);
            }
        }
    }

    walk(root);
    return { videos, audios };
}

async function fetchTikTokData(targetUrl) {
    const endpoints = [
        `https://api.chamindu.site/api/v1/tiktok?url=${encodeURIComponent(targetUrl)}&api_key=${API_KEY}`,
        `https://tikwm.com/api/?url=${encodeURIComponent(targetUrl)}&hd=1`
    ];

    let noWatermark = null;
    let watermark = null;
    let audio = null;
    let meta = {
        title: 'TikTok Video',
        author: 'TikTok Creator',
        duration: 'N/A',
        thumbnail: null
    };

    for (const ep of endpoints) {
        try {
            const { data } = await axios.get(ep, {
                timeout: 30000,
                headers: { 'User-Agent': 'Mozilla/5.0' }
            });

            const d = data?.result || data?.data || data;
            const { videos, audios } = collectMediaUrls(d);

            const nowmCandidate =
                d?.no_watermark ||
                d?.noWatermark ||
                d?.nowm ||
                d?.hdplay ||
                d?.play ||
                videos[0] ||
                null;

            const wmCandidate =
                d?.watermark ||
                d?.with_watermark ||
                d?.wm ||
                d?.wmplay ||
                videos[1] ||
                videos[0] ||
                null;

            const audCandidate =
                d?.audio ||
                d?.music ||
                d?.music_url ||
                d?.mp3 ||
                audios[0] ||
                null;

            if (!noWatermark && nowmCandidate) noWatermark = nowmCandidate;
            if (!watermark && wmCandidate) watermark = wmCandidate;
            if (!audio && audCandidate) audio = audCandidate;

            meta = {
                title: d?.title || d?.desc || d?.caption || meta.title,
                author: d?.author?.nickname || d?.author?.unique_id || d?.author || meta.author,
                duration: d?.duration ? `${d.duration}s` : meta.duration,
                thumbnail: d?.cover || d?.origin_cover || d?.thumbnail || d?.thumb || meta.thumbnail
            };

            if (noWatermark && watermark) break;
        } catch (_) {}
    }

    if (!noWatermark && !watermark && !audio) {
        throw new Error('Could not fetch TikTok media links.');
    }

    return { ...meta, noWatermark, watermark, audio };
}

async function downloadMediaBuffer(url) {
    const res = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 90000,
        maxRedirects: 5,
        headers: MEDIA_HEADERS
    });

    const buf = Buffer.from(res.data);
    if (!buf || buf.length < 2048) {
        throw new Error(`Downloaded media too small (${buf?.length || 0} bytes)`);
    }
    return buf;
}

function attachReplyListener(sock) {
    if (!sock?.ev || attachedSockets.has(sock)) return;
    attachedSockets.add(sock);

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify') return;
        for (const msg of messages) {
            try {
                if (!msg?.message) continue;
                const inner = msg.message.ephemeralMessage?.message || msg.message;
                const choice = (
                    inner.conversation ||
                    inner.extendedTextMessage?.text ||
                    inner.imageMessage?.caption ||
                    inner.videoMessage?.caption ||
                    ''
                ).trim();

                if (!['1', '2', '3'].includes(choice)) continue;

                const stanzaId = inner.extendedTextMessage?.contextInfo?.stanzaId;
                if (!stanzaId || !pendingTt.has(stanzaId)) continue;

                const ttData = pendingTt.get(stanzaId);
                const chatId = msg.key.remoteJid;

                await sock.sendMessage(chatId, { react: { text: '⬇️', key: msg.key } }).catch(() => {});

                const caption = `🎵 *${ttData.title}*\n\n${FOOTER}`;

                if (choice === '1') {
                    const candidates = [ttData.noWatermark, ttData.watermark].filter(Boolean);
                    if (!candidates.length) throw new Error('No-watermark video link unavailable');

                    let videoBuf = null;
                    let lastErr = '';
                    for (const u of candidates) {
                        try {
                            videoBuf = await downloadMediaBuffer(u);
                            break;
                        } catch (e) {
                            lastErr = e.message;
                        }
                    }
                    if (!videoBuf) throw new Error(`Video download failed: ${lastErr}`);

                    await sock.sendMessage(chatId, {
                        video: videoBuf,
                        mimetype: 'video/mp4',
                        caption
                    }, { quoted: msg });

                } else if (choice === '2') {
                    const candidates = [ttData.watermark, ttData.noWatermark].filter(Boolean);
                    if (!candidates.length) throw new Error('Watermark video link unavailable');

                    let videoBuf = null;
                    let lastErr = '';
                    for (const u of candidates) {
                        try {
                            videoBuf = await downloadMediaBuffer(u);
                            break;
                        } catch (e) {
                            lastErr = e.message;
                        }
                    }
                    if (!videoBuf) throw new Error(`Video download failed: ${lastErr}`);

                    await sock.sendMessage(chatId, {
                        video: videoBuf,
                        mimetype: 'video/mp4',
                        caption
                    }, { quoted: msg });

                } else if (choice === '3') {
                    const audioUrl = ttData.audio || ttData.noWatermark || ttData.watermark;
                    if (!audioUrl) throw new Error('Audio stream unavailable');

                    const audioBuf = await downloadMediaBuffer(audioUrl);
                    await sock.sendMessage(chatId, {
                        audio: audioBuf,
                        mimetype: 'audio/mp4',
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

        const quotedText =
            msg.message?.extendedTextMessage?.contextInfo?.quotedMessage?.conversation ||
            msg.message?.extendedTextMessage?.contextInfo?.quotedMessage?.extendedTextMessage?.text ||
            '';

        const rawUrl = extractUrl(text || quotedText);

        if (!rawUrl || !/(tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com)/i.test(rawUrl)) {
            return await sock.sendMessage(msg.key.remoteJid, {
                text: `🎵 *${settings.botName} TIKTOK DOWNLOADER*\n\nUsage: *${settings.prefix}tt <tiktok link>*\n\n${FOOTER}`
            }, { quoted: msg });
        }

        await sock.sendMessage(msg.key.remoteJid, { react: { text: '🔍', key: msg.key } }).catch(() => {});

        try {
            const resolvedUrl = await resolveFinalUrl(rawUrl);
            const info = await fetchTikTokData(resolvedUrl);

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
                    noWatermark: info.noWatermark,
                    watermark: info.watermark,
                    audio: info.audio,
                    title: info.title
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
