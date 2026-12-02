const axios = require('axios');

const API_KEY = 'chama_api_9c55e3c6d014abbdf65054f9046a920b';
const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';
const pendingFb = new Map();
const attachedSockets = new WeakSet();

function extractUrl(text) {
    const match = String(text || '').match(/https?:\/\/[^\s]+/i);
    return match ? match[0].replace(/[)\]>.,]+$/g, '') : '';
}

function attachReplyListener(sock) {
    if (attachedSockets.has(sock)) return;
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
                if (!stanzaId || !pendingFb.has(stanzaId)) continue;

                const fbData = pendingFb.get(stanzaId);
                const chatId = msg.key.remoteJid;

                await sock.sendMessage(chatId, { react: { text: '⬇️', key: msg.key } });

                const caption = `📘 *${fbData.title}*\n\n${FOOTER}`;

                if (choice === '1') {
                    // 1️⃣ HD Video
                    const videoUrl = fbData.hd || fbData.sd;
                    if (!videoUrl) throw new Error('HD video stream unavailable');

                    const res = await axios.get(videoUrl, { responseType: 'arraybuffer', timeout: 60000 });
                    await sock.sendMessage(chatId, {
                        video: Buffer.from(res.data),
                        mimetype: 'video/mp4',
                        caption
                    }, { quoted: msg });

                } else if (choice === '2') {
                    // 2️⃣ SD Video
                    const videoUrl = fbData.sd || fbData.hd;
                    if (!videoUrl) throw new Error('SD video stream unavailable');

                    const res = await axios.get(videoUrl, { responseType: 'arraybuffer', timeout: 60000 });
                    await sock.sendMessage(chatId, {
                        video: Buffer.from(res.data),
                        mimetype: 'video/mp4',
                        caption
                    }, { quoted: msg });

                } else if (choice === '3') {
                    // 3️⃣ Audio (MP3)
                    const mediaUrl = fbData.audio || fbData.sd || fbData.hd;
                    if (!mediaUrl) throw new Error('Audio stream unavailable');

                    const res = await axios.get(mediaUrl, { responseType: 'arraybuffer', timeout: 60000 });
                    await sock.sendMessage(chatId, {
                        audio: Buffer.from(res.data),
                        mimetype: 'audio/mp4',
                        fileName: 'HESHAN_OFC_FB_AUDIO.mp3'
                    }, { quoted: msg });
                }

                await sock.sendMessage(chatId, { react: { text: '✅', key: msg.key } });
            } catch (err) {
                console.error('[fb-reply]', err.message);
                await sock.sendMessage(msg.key.remoteJid, { react: { text: '❌', key: msg.key } }).catch(() => {});
                await sock.sendMessage(msg.key.remoteJid, {
                    text: `❌ *FB Download Failed:* ${err.message}\n\n${FOOTER}`
                }, { quoted: msg }).catch(() => {});
            }
        }
    });
}

module.exports = {
    name: 'fb',
    aliases: ['fbdl', 'facebook'],
    description: 'Download Facebook videos & reels (HD, SD, or Audio)',
    async execute({ sock, msg, text, settings }) {
        attachReplyListener(sock);

        const quotedText =
            msg.message?.extendedTextMessage?.contextInfo?.quotedMessage?.conversation ||
            msg.message?.extendedTextMessage?.contextInfo?.quotedMessage?.extendedTextMessage?.text ||
            '';

        const url = extractUrl(text || quotedText);

        if (!url || !/(facebook\.com|fb\.watch|fb\.com)/i.test(url)) {
            return await sock.sendMessage(msg.key.remoteJid, {
                text: `📘 *${settings.botName} FACEBOOK DOWNLOADER*\n\nUsage: *${settings.prefix}fb <facebook link>*\nExample: *${settings.prefix}fb https://web.facebook.com/reel/...*\n\n${FOOTER}`
            }, { quoted: msg });
        }

        await sock.sendMessage(msg.key.remoteJid, { react: { text: '🔍', key: msg.key } });

        try {
            const apiUrl = `https://api.chamindu.site/api/v1/facebook?url=${encodeURIComponent(url)}&api_key=${API_KEY}`;
            const { data } = await axios.get(apiUrl, { timeout: 30000 });

            const resData = data?.result || data?.data || data;

            // Extract HD, SD & Audio URLs from various possible API response shapes
            let hdUrl = resData?.hd || resData?.hd_url || resData?.video_hd || null;
            let sdUrl = resData?.sd || resData?.sd_url || resData?.video_sd || resData?.url || null;
            let audioUrl = resData?.audio || resData?.mp3 || null;

            if (Array.isArray(resData?.links)) {
                const hdObj = resData.links.find(l => /hd|720|1080/i.test(l.quality || l.resolution || ''));
                const sdObj = resData.links.find(l => /sd|360|480/i.test(l.quality || l.resolution || ''));
                hdUrl = hdObj?.url || hdUrl;
                sdUrl = sdObj?.url || resData.links[0]?.url || sdUrl;
            } else if (Array.isArray(resData)) {
                hdUrl = resData.find(l => /hd/i.test(l.quality || ''))?.url || resData[0]?.url;
                sdUrl = resData.find(l => /sd/i.test(l.quality || ''))?.url || resData[1]?.url || hdUrl;
            }

            if (!hdUrl && !sdUrl) {
                throw new Error(data?.message || 'Could not fetch Facebook video links. Make sure the video is public.');
            }

            const title = resData?.title || resData?.caption || 'Facebook Video / Reel';
            const thumbnail = resData?.thumbnail || resData?.thumb || resData?.cover || null;

            const cardText =
                `╭━━━〔 📘 *${settings.botName} FB DL* 〕━━━╮\n` +
                `┃\n` +
                `┃ 📝 *Title:* ${title}\n` +
                `┃ 🎞️ *HD Quality:* ${hdUrl ? 'Available ✅' : 'Not Available ❌'}\n` +
                `┃ 📹 *SD Quality:* ${sdUrl ? 'Available ✅' : 'Not Available ❌'}\n` +
                `┃\n` +
                `╰━━━━━━━━━━━━━━━━━━━━━━╯\n\n` +
                `🔢 *Reply with a number to download:*\n\n` +
                `1️⃣  *HD Video* 🎬 _(High Quality)_\n` +
                `2️⃣  *SD Video* 📹 _(Data Saver)_\n` +
                `3️⃣  *Audio File* 🎵 _(MP3)_\n\n` +
                `${FOOTER}`;

            const sentCard = thumbnail
                ? await sock.sendMessage(msg.key.remoteJid, { image: { url: thumbnail }, caption: cardText }, { quoted: msg })
                : await sock.sendMessage(msg.key.remoteJid, { text: cardText }, { quoted: msg });

            if (sentCard?.key?.id) {
                pendingFb.set(sentCard.key.id, {
                    hd: hdUrl,
                    sd: sdUrl,
                    audio: audioUrl,
                    title
                });
                setTimeout(() => pendingFb.delete(sentCard.key.id), 10 * 60 * 1000);
            }
        } catch (err) {
            console.error('[fb]', err.message);
            await sock.sendMessage(msg.key.remoteJid, { react: { text: '❌', key: msg.key } });
            await sock.sendMessage(msg.key.remoteJid, {
                text: `❌ *FB Error:* ${err.message}\n\n${FOOTER}`
            }, { quoted: msg });
        }
    }
};
