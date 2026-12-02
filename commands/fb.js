const axios = require('axios');

module.exports = {
    name: 'fb',
    aliases: ['fbdl', 'facebook'],
    description: 'Download Facebook videos and reels',
    async execute({ sock, msg, text, settings }) {
        const url = (text || '').trim();
        if (!url || !url.includes('http')) {
            return await sock.sendMessage(msg.key.remoteJid, {
                text: `📘 Usage: *${settings.prefix}fb <facebook link>*`
            }, { quoted: msg });
        }

        await sock.sendMessage(msg.key.remoteJid, { react: { text: '🔄', key: msg.key } });

        try {
            const { data } = await axios.get(`https://api.siputzx.my.id/api/d/facebook?url=${encodeURIComponent(url)}`, {
                timeout: 25000
            });

            const videoUrl = data?.data?.hd || data?.data?.sd || data?.data?.[0]?.url;
            if (!videoUrl) throw new Error('Could not extract Facebook video');

            await sock.sendMessage(msg.key.remoteJid, {
                video: { url: videoUrl },
                mimetype: 'video/mp4',
                caption: `*DOWNLOADED BY ${settings.botName.toUpperCase()}* 📘`
            }, { quoted: msg });

            await sock.sendMessage(msg.key.remoteJid, { react: { text: '✅', key: msg.key } });
        } catch (err) {
            console.error('[fb]', err.message);
            await sock.sendMessage(msg.key.remoteJid, {
                text: `❌ FB Download failed: ${err.message}`
            }, { quoted: msg });
        }
    }
};
