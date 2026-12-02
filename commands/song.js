const axios = require('axios');
const fs = require('fs-extra');
const path = require('path');
const os = require('os');
const ffmpeg = require('fluent-ffmpeg');
const ffmpegPath = require('ffmpeg-static');

ffmpeg.setFfmpegPath(ffmpegPath);

const API_KEY = 'chama_api_9c55e3c6d014abbdf65054f9046a920b';
const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';
const pendingSongs = new Map();
const attachedSockets = new WeakSet();

function extractDownloadUrl(payload) {
    if (!payload) return null;
    if (typeof payload === 'string' && /^https?:\/\//i.test(payload)) return payload;

    const candidates = [
        payload?.result?.download_url,
        payload?.result?.downloadUrl,
        payload?.result?.url,
        payload?.result?.dl,
        payload?.result?.link,
        payload?.result?.audio,
        payload?.data?.download_url,
        payload?.data?.downloadUrl,
        payload?.data?.url,
        payload?.data?.dl,
        payload?.data?.link,
        payload?.download_url,
        payload?.downloadUrl,
        payload?.url,
        payload?.dl
    ];

    for (const c of candidates) {
        if (typeof c === 'string' && /^https?:\/\//i.test(c)) return c;
    }
    return null;
}

async function searchSong(query) {
    const cleanQuery = String(query || '').trim();
    const ytMatch = cleanQuery.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i);
    if (ytMatch) {
        const vid = ytMatch[1];
        return {
            url: `https://www.youtube.com/watch?v=${vid}`,
            title: cleanQuery,
            thumbnail: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
            duration: 'N/A',
            author: 'YouTube'
        };
    }

    const searchEndpoints = [
        `https://api.chamindu.site/api/v1/youtube/search?q=${encodeURIComponent(cleanQuery)}&api_key=${API_KEY}`,
        `https://api.siputzx.my.id/api/s/youtube?query=${encodeURIComponent(cleanQuery)}`,
        `https://api.ryzendesu.vip/api/search/yt?query=${encodeURIComponent(cleanQuery)}`
    ];

    for (const endpoint of searchEndpoints) {
        try {
            const { data } = await axios.get(endpoint, { timeout: 15000 });
            const list =
                data?.result?.videos ||
                data?.result?.results ||
                (Array.isArray(data?.result) ? data.result : null) ||
                data?.videos ||
                (Array.isArray(data?.data) ? data.data : null) ||
                [];

            const first = list.find(item => item?.url || item?.videoId || item?.id);
            if (first) {
                const url = first.url || `https://www.youtube.com/watch?v=${first.videoId || first.id}`;
                const vidId = url.match(/(?:v=|\/)([A-Za-z0-9_-]{11})/)?.[1] || first.videoId || first.id;
                return {
                    url,
                    title: first.title || cleanQuery,
                    thumbnail: first.thumbnail || first.image || (vidId ? `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg` : null),
                    duration: first.duration || first.timestamp || 'N/A',
                    author: first.author?.name || first.channel?.name || first.channel || 'YouTube'
                };
            }
        } catch (_) {}
    }

    throw new Error('No song results found from search APIs');
}

function convertToPTT(inputBuffer) {
    const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const tmpIn = path.join(os.tmpdir(), `h_in_${stamp}.mp3`);
    const tmpOut = path.join(os.tmpdir(), `h_out_${stamp}.ogg`);

    return new Promise((resolve, reject) => {
        fs.writeFileSync(tmpIn, inputBuffer);

        ffmpeg(tmpIn)
            .audioCodec('libopus')
            .audioChannels(1)
            .audioFrequency(48000)
            .format('ogg')
            .on('end', () => {
                try {
                    const out = fs.readFileSync(tmpOut);
                    fs.removeSync(tmpIn);
                    fs.removeSync(tmpOut);
                    resolve(out);
                } catch (e) {
                    reject(e);
                }
            })
            .on('error', (err) => {
                try { fs.removeSync(tmpIn); } catch (_) {}
                try { fs.removeSync(tmpOut); } catch (_) {}
                reject(err);
            })
            .save(tmpOut);
    });
}

async function fetchMp3Buffer(videoUrl) {
    const endpoints = [
        `https://api.chamindu.site/api/v1/youtube/mp3?url=${encodeURIComponent(videoUrl)}&quality=320kbps&api_key=${API_KEY}`,
        `https://api.chamindu.site/api/v1/youtube/mp3?url=${encodeURIComponent(videoUrl)}&api_key=${API_KEY}`
    ];

    let dlUrl = null;
    let lastErr = 'Could not get 320kbps download link';

    for (const ep of endpoints) {
        try {
            const { data } = await axios.get(ep, { timeout: 35000 });
            dlUrl = extractDownloadUrl(data);
            if (dlUrl) break;
            if (data?.message || data?.error) lastErr = data.message || data.error;
        } catch (e) {
            lastErr = e.message;
        }
    }

    if (!dlUrl) throw new Error(lastErr);

    const audioRes = await axios.get(dlUrl, {
        responseType: 'arraybuffer',
        timeout: 60000,
        headers: { 'User-Agent': 'Mozilla/5.0' }
    });

    const buf = Buffer.from(audioRes.data);
    if (!buf || buf.length < 1024) {
        throw new Error('Downloaded audio file is empty or invalid');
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
                    ''
                ).trim();

                if (!['1', '2', '3'].includes(choice)) continue;

                const stanzaId = inner.extendedTextMessage?.contextInfo?.stanzaId;
                if (!stanzaId || !pendingSongs.has(stanzaId)) continue;

                const songData = pendingSongs.get(stanzaId);
                const chatId = msg.key.remoteJid;

                await sock.sendMessage(chatId, { react: { text: '⬇️', key: msg.key } });

                const mp3Buffer = await fetchMp3Buffer(songData.url);
                const safeTitle = (songData.title || 'HESHAN_OFC_SONG').replace(/[\\/:*?"<>|]/g, '').slice(0, 80);

                if (choice === '1') {
                    await sock.sendMessage(chatId, {
                        audio: mp3Buffer,
                        mimetype: 'audio/mpeg',
                        fileName: `${safeTitle}.mp3`
                    }, { quoted: msg });
                } else if (choice === '2') {
                    await sock.sendMessage(chatId, {
                        document: mp3Buffer,
                        mimetype: 'audio/mpeg',
                        fileName: `${safeTitle}.mp3`,
                        caption: `🎵 *${songData.title}*\n🎧 _320kbps HQ • ${songData.botName}_\n\n${FOOTER}`
                    }, { quoted: msg });
                } else if (choice === '3') {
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
                    text: `❌ *Song Download Failed:* ${err.message}\n\n${FOOTER}`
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
                text: `🎵 *${settings.botName} MUSIC DOWNLOADER*\n\nUsage: *${settings.prefix}song <song name or YouTube link>*\n\n${FOOTER}`
            }, { quoted: msg });
        }

        await sock.sendMessage(msg.key.remoteJid, { react: { text: '🎶', key: msg.key } });

        try {
            const info = await searchSong(text);

            const cardText =
                `╭━━━〔 🎧 *${settings.botName} MUSIC* 〕━━━╮\n` +
                `┃\n` +
                `┃ 🎼 *Title:* ${info.title}\n` +
                `┃ 👤 *Channel:* ${info.author}\n` +
                `┃ ⏱️ *Duration:* ${info.duration}\n` +
                `┃ 🎚️ *Quality:* 320kbps HQ\n` +
                `┃\n` +
                `╰━━━━━━━━━━━━━━━━━━━━━━╯\n\n` +
                `🔢 *Reply with a number to download:*\n\n` +
                `1️⃣  *Audio File* 🎵 _(MP3)_\n` +
                `2️⃣  *Document File* 📄 _(HQ File)_\n` +
                `3️⃣  *Voice Note* 🎙️ _(PTT)_\n\n` +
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
                pendingSongs.set(sentCard.key.id, {
                    url: info.url,
                    title: info.title,
                    botName: settings.botName
                });
                setTimeout(() => pendingSongs.delete(sentCard.key.id), 10 * 60 * 1000);
            }
        } catch (err) {
            console.error('[song]', err.message);
            await sock.sendMessage(msg.key.remoteJid, { react: { text: '❌', key: msg.key } });
            await sock.sendMessage(msg.key.remoteJid, {
                text: `❌ *Song Error:* ${err.message}\n\n${FOOTER}`
            }, { quoted: msg });
        }
    }
};
