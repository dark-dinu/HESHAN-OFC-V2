const yts = require('yt-search');
const ytdl = require('@distube/ytdl-core');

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

            const stream = ytdl(video.url, { filter: 'audioonly', quality: 'highestaudio' });
            const chunks = [];
            for await (const chunk of stream) chunks.push(chunk);
            const buffer = Buffer.concat(chunks);

            await sock.sendMessage(msg.key.remoteJid, {
                audio: buffer,
                mimetype: 'audio/mp4',
                fileName: `${video.title}.mp3`
            }, { quoted: msg });

            await sock.sendMessage(msg.key.remoteJid, { react: { text: '✅', key: msg.key } });
        } catch (err) {
            console.error('[song]', err);
            await sock.sendMessage(msg.key.remoteJid, { text: '❌ Failed to download audio. Try another song.' }, { quoted: msg });
        }
    }
};
