const yts = require('yt-search');
const axios = require('axios');

module.exports = {
    name: 'song',
    aliases: ['play', 'mp3', 'ytmp3'],
    description: 'Search and download YouTube songs as audio',
    async execute({ sock, msg, text, settings }) {
        if (!text) {
            return await sock.sendMessage(msg.key.remoteJid, {
                text: `🎵 Usage: *${settings.prefix}song <song name or YouTube link>*`
            }, { quoted: msg });
        }

        await sock.sendMessage(msg.key.remoteJid, { react: { text: '🎵', key: msg.key } });

        try {
            const search = await yts(text);
            const video = search.videos[0];
            if (!video) {
                return await sock.sendMessage(msg.key.remoteJid, { text: '❌ Song not found!' }, { quoted: msg });
            }

            const infoText = `*${settings.botName} MUSIC* 🎧\n\n` +
                             `📌 *Title:* ${video.title}\n` +
                             `⏱️ *Duration:* ${video.timestamp}\n` +
                             `👁️ *Views:* ${video.views.toLocaleString()}\n\n` +
                             `_Downloading audio..._`;

            await sock.sendMessage(msg.key.remoteJid, {
                image: { url: video.thumbnail },
                caption: infoText
            }, { quoted: msg });

            // Fast & reliable YT-to-MP3 API
            const apiRes = await axios.get(`https://api.siputzx.my.id/api/d/ytmp3?url=${encodeURIComponent(video.url)}`, {
                timeout: 25000
            });

            const dlUrl = apiRes.data?.data?.dl;
            if (!dlUrl) throw new Error('Audio download link unavailable');

            await sock.sendMessage(msg.key.remoteJid, {
                audio: { url: dlUrl },
                mimetype: 'audio/mp4',
                fileName: `${video.title}.mp3`
            }, { quoted: msg });

            await sock.sendMessage(msg.key.remoteJid, { react: { text: '✅', key: msg.key } });
        } catch (err) {
            console.error('[song]', err.message);
            await sock.sendMessage(msg.key.remoteJid, {
                text: `❌ Song download failed: ${err.message}`
            }, { quoted: msg });
        }
    }
};
