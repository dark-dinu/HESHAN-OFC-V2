const axios = require('axios');

const TT_PATTERNS = [
    /https?:\/\/(?:www\.)?tiktok\.com\//i,
    /https?:\/\/(?:vm\.)?tiktok\.com\//i,
    /https?:\/\/(?:vt\.)?tiktok\.com\//i
];

function extractUrl(text) {
    const match = String(text || '').match(/https?:\/\/[^\s]+/i);
    return match ? match[0].replace(/[)\]>.,]+$/g, '') : '';
}

module.exports = {
    name: 'tiktok',
    aliases: ['tt', 'ttdl', 'tik'],
    description: 'Download TikTok videos without watermark',
    async execute({ sock, msg, text, settings }) {
        const quotedText =
            msg.message?.extendedTextMessage?.contextInfo?.quotedMessage?.conversation ||
            msg.message?.extendedTextMessage?.contextInfo?.quotedMessage?.extendedTextMessage?.text ||
            '';

        const url = extractUrl(text || quotedText);

        if (!url) {
            return await sock.sendMessage(
                msg.key.remoteJid,
                { text: `*${settings.botName} TIKTOK DOWNLOADER*\n\nUsage: *${settings.prefix}tiktok <link>*\nExample: ${settings.prefix}tiktok https://vt.tiktok.com/...` },
                { quoted: msg }
            );
        }

        if (!TT_PATTERNS.some((p) => p.test(url))) {
            return await sock.sendMessage(
                msg.key.remoteJid,
                { text: '❌ Invalid TikTok link.' },
                { quoted: msg }
            );
        }

        await sock.sendMessage(msg.key.remoteJid, {
            react: { text: '🔄', key: msg.key }
        });

        try {
            const { data } = await axios.get('https://www.tikwm.com/api/', {
                params: { url, hd: 1 },
                timeout: 20000
            });

            if (data?.code !== 0 || !data?.data) {
                throw new Error('Could not fetch TikTok media');
            }

            const result = data.data;
            const title = result.title ? `\n📝 ${result.title}` : '';
            const caption = `*DOWNLOADED BY ${settings.botName.toUpperCase()}* 🔥${title}`;

            // Photo Slideshow Post
            if (Array.isArray(result.images) && result.images.length > 0) {
                for (let i = 0; i < result.images.length; i++) {
                    await sock.sendMessage(
                        msg.key.remoteJid,
                        {
                            image: { url: result.images[i] },
                            caption: i === 0 ? caption : ''
                        },
                        { quoted: msg }
                    );
                }
                if (result.music) {
                    await sock.sendMessage(
                        msg.key.remoteJid,
                        {
                            audio: { url: result.music },
                            mimetype: 'audio/mp4'
                        },
                        { quoted: msg }
                    );
                }
            } else {
                // Standard Video (HD or No-Watermark)
                const videoUrl = result.hdplay || result.play;
                if (!videoUrl) throw new Error('No video stream found');

                await sock.sendMessage(
                    msg.key.remoteJid,
                    {
                        video: { url: videoUrl },
                        mimetype: 'video/mp4',
                        caption
                    },
                    { quoted: msg }
                );
            }

            await sock.sendMessage(msg.key.remoteJid, {
                react: { text: '✅', key: msg.key }
            });
        } catch (err) {
            console.error('[tiktok]', err?.message || err);
            await sock.sendMessage(msg.key.remoteJid, {
                react: { text: '❌', key: msg.key }
            });
            await sock.sendMessage(
                msg.key.remoteJid,
                { text: '❌ Failed to download TikTok video. Check the link and try again.' },
                { quoted: msg }
            );
        }
    }
};
