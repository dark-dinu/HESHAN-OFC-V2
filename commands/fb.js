const axios = require('axios');

module.exports = {
    name: 'fb',
    aliases: ['fbdl', 'facebook'],
    description: 'Download Facebook videos and reels',
    async execute({ sock, msg, text, settings }) {
        const url = (text || '').trim();
        if (!url || !url.includes('http')) {
            return await sock.sendMessage(msg.key.remoteJid, {
                text: `📘 Usage: *${settings.prefix}fb <facebook video link>*`
            }, { quoted: msg });
        }

        await sock.sendMessage(msg.key.remoteJid, { react: { text: '🔄', key: msg.key } });

        try {
            const { data } = await axios.get(`https://api.ryzendesu.vip/api/downloader/fbdl?url=${encodeURIComponent(url)}`, {
                timeout: 20000
            });

            const videoUrl = data?.data?.[0]?.url || data?.hd || data?.sd;
            if (!videoUrl) throw new Error('No video stream');

            await sock.sendMessage(msg.key.remoteJid, {
                video: { url: videoUrl },
                mimetype: 'video/mp4',
                caption: `*DOWNLOADED BY ${settings.botName.toUpperCase()}* 📘`
            }, { quoted: msg });

            await sock.sendMessage(msg.key.remoteJid, { react: { text: '✅', key: msg.key } });
        } catch (err) {
            console.error('[fb]', err);
            await sock.sendMessage(msg.key.remoteJid, { text: '❌ Failed to download Facebook video. Make sure the post is public.' }, { quoted: msg });
        }
    }
};
