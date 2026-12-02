const axios = require('axios');

const API_KEY = 'chama_api_9c55e3c6d014abbdf65054f9046a920b';
const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';
const pendingTt = new Map();
const attachedSockets = new WeakSet();

function extractUrl(text) {
    const match = String(text || '').match(/https?:\/\/[^\s]+/i);
    return match ? match[0].replace(/[)\]>.,]+$/g, '') : '';
}

function pickUrl(obj, keys) {
    if (!obj) return null;
    for (const k of keys) {
        const val = obj[k];
        if (typeof val === 'string' && /^https?:\/\//i.test(val)) return val;
    }
    return null;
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
                    ''
                ).trim();

                if (!['1', '2', '3'].includes(choice)) continue;

                const stanzaId = inner.extendedTextMessage?.contextInfo?.stanzaId;
                if (!stanzaId || !pendingTt.has(stanzaId)) continue;

                const ttData = pendingTt.get(stanzaId);
                const chatId = msg.key.remoteJid;

                await sock.sendMessage(chatId, { react: { text: '⬇️', key: msg.key } });

                const caption = `🎵 *${ttData.title}*\n\n${FOOTER}`;

                if (choice === '1') {
                    // 1️⃣ No Watermark Video
                    const videoUrl = ttData.noWatermark || ttData.watermark;
                    if (!videoUrl) throw new Error('No-watermark video link unavailable');

                    const res = await axios.get(videoUrl, {
                        responseType: 'arraybuffer',
                        timeout: 60000,
                        headers: { 'User-Agent': 'Mozilla/5.0' }
                    });
                    await sock.sendMessage(chatId, {
                        video: Buffer.from(res.data),
                        mimetype: 'video/mp4',
                        caption
                    }, { quoted: msg });

                } else if (choice === '2') {
                    // 2️⃣ Watermark Video
                    const videoUrl = ttData.watermark || ttData.noWatermark;
                    if (!videoUrl) throw new Error('Watermark video link unavailable');

                    const res = await axios.get(videoUrl, {
                        responseType: 'arraybuffer',
                        timeout: 60000,
                        headers: { 'User-Agent': 'Mozilla/5.0' }
                    });
                    await sock.sendMessage(chatId, {
                        video: Buffer.from(res.data),
                        mimetype: 'video/mp4',
                        caption
                    }, { quoted: msg });

                } else if (choice === '3') {
                    // 3️⃣ Audio (MP3)
                    const audioUrl = ttData.audio || ttData.noWatermark || ttData.watermark;
                    if (!audioUrl) throw new Error('Audio stream unavailable');

                    const res = await axios.get(audioUrl, {
                        responseType: 'arraybuffer',
                        timeout: 60000,
                        headers: { 'User-Agent': 'Mozilla/5.0' }
                    });
                    await sock.sendMessage(chatId, {
                        audio: Buffer.from(res.data),
                        mimetype: 'audio/mp4',
                        fileName: 'HESHAN_OFC_TT_AUDIO.mp3'
                    }, { quoted: msg });
                }

                await sock.sendMessage(chatId, { react: { text: '✅', key: msg.key } });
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

        const url = extractUrl(text || quotedText);

        if (!url || !/(tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com)/i.test(url)) {
            return await sock.sendMessage(msg.key.remoteJid, {
                text: `🎵 *${settings.botName} TIKTOK DOWNLOADER*\n\nUsage: *${settings.prefix}tt <tiktok link>*\nExample: *${settings.prefix}tt https://www.tiktok.com/@tiktok/video/7106594312292453675*\n\n${FOOTER}`
            }, { quoted: msg });
        }

        await sock.sendMessage(msg.key.remoteJid, { react: { text: '🔍', key: msg.key } });

        try {
            const apiUrl = `https://api.chamindu.site/api/v1/tiktok?url=${encodeURIComponent(url)}&api_key=${API_KEY}`;
            const { data } = await axios.get(apiUrl, { timeout: 30000 });

            const d = data?.result || data?.data || data;

            const noWatermark = pickUrl(d, [
                'no_watermark',
                'noWatermark',
                'nowm',
                'hdplay',
                'play',
                'video_no_watermark',
                'url'
            ]);

            const watermark = pickUrl(d, [
                'watermark',
                'with_watermark',
                'wm',
                'wmplay',
                'video_watermark'
            ]);

            const audio = pickUrl(d, [
                'audio',
                'music',
                'music_url',
                'mp3',
                'audio_url'
            ]);

            if (!noWatermark && !watermark && !audio) {
                throw new Error(data?.message || 'Could not fetch TikTok media links.');
            }

            const title = d?.title || d?.desc || d?.caption || 'TikTok Video';
            const author = d?.author?.nickname || d?.author?.unique_id || d?.author || 'TikTok Creator';
            const duration = d?.duration ? `${d.duration}s` : 'N/A';
            const thumbnail = d?.cover || d?.origin_cover || d?.thumbnail || d?.thumb || null;

            const cardText =
                `╭━━━〔 🎵 *${settings.botName} TIKTOK* 〕━━━╮\n` +
                `┃\n` +
                `┃ 📝 *Title:* ${title}\n` +
                `┃ 👤 *Creator:* ${author}\n` +
                `┃ ⏱️ *Duration:* ${duration}\n` +
                `┃ 🎬 *No WM:* ${noWatermark ? 'Available ✅' : 'N/A ❌'}\n` +
                `┃ 💧 *WM:* ${watermark ? 'Available ✅' : 'N/A ❌'}\n` +
                `┃\n` +
                `╰━━━━━━━━━━━━━━━━━━━━━━╯\n\n` +
                `🔢 *Reply with a number to download:*\n\n` +
                `1️⃣  *No Watermark Video* 🎬 _(Clean HD)_\n` +
                `2️⃣  *Watermark Video* 💧 _(With WM)_\n` +
                `3️⃣  *Audio File* 🎵 _(MP3 / Sound)_\n\n` +
                `${FOOTER}`;

            let sentCard = null;
            if (thumbnail) {
                try {
                    sentCard = await sock.sendMessage(msg.key.remoteJid, {
                        image: { url: thumbnail },
                        caption: cardText
                    }, { quoted: msg });
                } catch (_) {}
            }

            if (!sentCard) {
                sentCard = await sock.sendMessage(msg.key.remoteJid, { text: cardText }, { quoted: msg });
            }

            if (sentCard?.key?.id) {
                pendingTt.set(sentCard.key.id, {
                    noWatermark,
                    watermark,
                    audio,
                    title
                });
                setTimeout(() => pendingTt.delete(sentCard.key.id), 10 * 60 * 1000);
            }
        } catch (err) {
            console.error('[tt]', err.message);
            await sock.sendMessage(msg.key.remoteJid, { react: { text: '❌', key: msg.key } });
            await sock.sendMessage(msg.key.remoteJid, {
                text: `❌ *TikTok Error:* ${err.message}\n\n${FOOTER}`
            }, { quoted: msg });
        }
    }
};
