const axios = require('axios');
const fs = require('fs-extra');
const path = require('path');
const os = require('os');
const ffmpeg = require('fluent-ffmpeg');
const ffmpegPath = require('ffmpeg-static');

ffmpeg.setFfmpegPath(ffmpegPath);

const API_KEY = 'chama_api_9c55e3c6d014abbdf65054f9046a920b';
const pendingSongs = new Map();
const attachedSockets = new WeakSet();

// Convert MP3 buffer to real WhatsApp Opus Voice Note (PTT)
function convertToPTT(inputBuffer) {
    return new Promise((resolve, reject) => {
        const tmpIn = path.join(os.tmpdir(), `song_in_${Date.now()}.mp3`);
        const tmpOut = path.join(os.tmpdir(), `song_out_${Date.now()}.ogg`);
        fs.writeFileSync(tmpIn, inputBuffer);

        ffmpeg(tmpIn)
            .audioCodec('libopus')
            .audioChannels(1)
            .audioFrequency(48000)
            .format('ogg')
            .on('end', () => {
                const out = fs.readFileSync(tmpOut);
                fs.removeSync(tmpIn);
                fs.removeSync(tmpOut);
                resolve(out);
            })
            .on('error', (err) => {
                fs.removeSync(tmpIn);
                if (fs.existsSync(tmpOut)) fs.removeSync(tmpOut);
                reject(err);
            })
            .save(tmpOut);
    });
}

// Listen for 1 / 2 / 3 replies to the song selection card
function attachReplyListener(sock) {
    if (attachedSockets.has(sock)) return;
    attachedSockets.add(sock);

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify') return;
        for (const msg of messages) {
            try {
                if (!msg?.message) continue;
                const inner = msg.message.ephemeralMessage?.message || msg.message;
                const text = (
                    inner.conversation ||
                    inner.extendedTextMessage?.text ||
                    ''
                ).trim();

                if (!['1', '2', '3'].includes(text)) continue;

                const stanzaId = inner.extendedTextMessage?.contextInfo?.stanzaId;
                if (!stanzaId || !pendingSongs.has(stanzaId)) continue;

                const songData = pendingSongs.get(stanzaId);
                const chatId = msg.key.remoteJid;

                await sock.sendMessage(chatId, { react: { text: '⬇️', key: msg.key } });

                // Fetch MP3 from Chamindu 320kbps API
                const apiUrl = `https://api.chamindu.site/api/v1/youtube/mp3?url=${encodeURIComponent(songData.url)}&quality=320kbps&api_key=${API_KEY}`;
                const { data } = await axios.get(apiUrl, { timeout: 35000 });

                const dlUrl =
                    data?.result?.download_url ||
                    data?.result?.url ||
                    data?.result?.dl ||
                    data?.data?.download_url ||
                    data?.data?.url ||
                    data?.download_url ||
                    data?.url;

                if (!dlUrl) {
                    throw new Error(data?.message || 'Could not get 320kbps download link');
                }

                const audioRes = await axios.get(dlUrl, {
                    responseType: 'arraybuffer',
                    timeout: 60000
                });
                const mp3Buffer = Buffer.from(audioRes.data);
                const safeTitle = (songData.title || 'HESHAN_OFC_SONG').replace(/[\\/:*?"<>|]/g, '');

                if (text === '1') {
                    // 1️⃣ Normal Audio
                    await sock.sendMessage(chatId, {
                        audio: mp3Buffer,
                        mimetype: 'audio/mpeg',
                        fileName: `${safeTitle}.mp3`
                    }, { quoted: msg });
                } else if (text === '2') {
                    // 2️⃣ Document File
                    await sock.sendMessage(chatId, {
                        document: mp3Buffer,
                        mimetype: 'audio/mpeg',
                        fileName: `${safeTitle}.mp3`,
                        caption: `🎵 *${songData.title}*\n🎧 _320kbps HQ • ${songData.botName}_`
                    }, { quoted: msg });
                } else if (text === '3') {
                    // 3️⃣ Voice Note (PTT)
                    const pttBuffer = await convertToPTT(mp3Buffer);
                    await sock.sendMessage(chatId, {
                        audio: pttBuffer,
                        mimetype: 'audio/ogg; codecs=opus',
                        ptt: true
                    }, { quoted: msg });
                }

                await sock.sendMessage(chatId, { react: { text: '✅', key: msg.key } });
            } catch (err) {
                console.error('[song-reply]', err.message);
                await sock.sendMessage(msg.key.remoteJid, { react: { text: '❌', key: msg.key } }).catch(() => {});
                await sock.sendMessage(msg.key.remoteJid, {
                    text: `❌ *Download Failed:* ${err.message}`
                }, { quoted: msg }).catch(() => {});
            }
        }
    });
}

module.exports = {
    name: 'song',
    aliases: ['play', 'mp3', 'ytmp3'],
    description: 'Search and download YouTube songs (Audio, Document, or Voice Note)',
    async execute({ sock, msg, text, settings }) {
        attachReplyListener(sock);

        if (!text) {
            return await sock.sendMessage(msg.key.remoteJid, {
                text: `🎵 *${settings.botName} MUSIC DOWNLOADER*\n\nUsage: *${settings.prefix}song <song name or YouTube link>*\nExample: *${settings.prefix}song Neth Manema Dilu Beats*`
            }, { quoted: msg });
        }

        await sock.sendMessage(msg.key.remoteJid, { react: { text: '🎶', key: msg.key } });

        try {
            let videoUrl = text.trim();
            let title = text.trim();
            let thumbnail = null;
            let duration = 'N/A';
            let author = 'YouTube';

            // Search if user gave a song name instead of a direct link
            if (!/^https?:\/\/(www\.)?(youtube\.com|youtu\.be)\//i.test(videoUrl)) {
                let first = null;
                try {
                    const s1 = await axios.get(`https://api.siputzx.my.id/api/s/youtube?query=${encodeURIComponent(text)}`, { timeout: 15000 });
                    first = s1.data?.data?.[0];
                } catch (_) {}

                if (!first) {
                    const s2 = await axios.get(`https://api.ryzendesu.vip/api/search/yt?query=${encodeURIComponent(text)}`, { timeout: 15000 });
                    first = s2.data?.videos?.[0] || s2.data?.data?.[0];
                }

                if (!first || !first.url) {
                    return await sock.sendMessage(msg.key.remoteJid, {
                        text: '❌ Song not found! Try another keyword or paste the YouTube link.'
                    }, { quoted: msg });
                }

                videoUrl = first.url;
                title = first.title || title;
                thumbnail = first.thumbnail || first.image || null;
                duration = first.duration || first.timestamp || 'N/A';
                author = first.author?.name || first.channel || 'YouTube';
            }

            const cardText =
                `╭━━━〔 🎧 *${settings.botName} MUSIC* 〕━━━╮\n` +
                `┃\n` +
                `┃ 🎼 *Title:* ${title}\n` +
                `┃ 👤 *Channel:* ${author}\n` +
                `┃ ⏱️ *Duration:* ${duration}\n` +
                `┃ 🎚️ *Quality:* 320kbps HQ\n` +
                `┃\n` +
                `╰━━━━━━━━━━━━━━━━━━━━━━╯\n\n` +
                `🔢 *Reply with a number to download:*\n\n` +
                `1️⃣  *Audio File* 🎵 _(MP3)_\n` +
                `2️⃣  *Document File* 📄 _(HQ File)_\n` +
                `3️⃣  *Voice Note* 🎙️ _(PTT)_\n\n` +
                `_⚡ Powered by ${settings.botName}_`;

            const sentCard = thumbnail
                ? await sock.sendMessage(msg.key.remoteJid, { image: { url: thumbnail }, caption: cardText }, { quoted: msg })
                : await sock.sendMessage(msg.key.remoteJid, { text: cardText }, { quoted: msg });

            // Store song info mapped to the sent message ID (expires after 10 mins)
            if (sentCard?.key?.id) {
                pendingSongs.set(sentCard.key.id, {
                    url: videoUrl,
                    title,
                    botName: settings.botName
                });
                setTimeout(() => pendingSongs.delete(sentCard.key.id), 10 * 60 * 1000);
            }
        } catch (err) {
            console.error('[song]', err.message);
            await sock.sendMessage(msg.key.remoteJid, { react: { text: '❌', key: msg.key } });
            await sock.sendMessage(msg.key.remoteJid, {
                text: `❌ Error searching song: ${err.message}`
            }, { quoted: msg });
        }
    }
};
