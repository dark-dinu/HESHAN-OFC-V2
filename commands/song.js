const axios = require('axios');
const fs = require('fs-extra');
const path = require('path');
const os = require('os');
const ffmpeg = require('fluent-ffmpeg');
const ffmpegPath = require('ffmpeg-static');

ffmpeg.setFfmpegPath(ffmpegPath);

// 👉 PUT YOUR CHAMA / YOUTUBE API KEY HERE
const API_KEY = process.env.CHAMA_API_KEY || 'chama_api_9c55e3c6d014abbdf65054f9046a920b';
const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';

// Key format: `${botKey}:${chatId}:${cardMsgId}` -> song item
const pendingByCard = new Map();
const boundSockets = new WeakSet();

function getBotKey(sock) {
    const num = String(sock?.user?.id || '').split(':')[0].split('@')[0];
    const lid = String(sock?.user?.lid || '').split(':')[0].split('@')[0];
    return sock?.sessionId || num || lid || 'default';
}

function getQuotedContext(msg) {
    const m = msg?.message?.ephemeralMessage?.message || msg?.message;
    const ctx =
        m?.extendedTextMessage?.contextInfo ||
        m?.imageMessage?.contextInfo ||
        m?.videoMessage?.contextInfo ||
        m?.documentMessage?.contextInfo ||
        null;
    const stanzaId = ctx?.stanzaId || null;
    const participant = ctx?.participant || null;
    return { stanzaId, participant };
}

function isMessageFromThisBot(sock, participantJid) {
    if (!participantJid) return false;
    const pNum = String(participantJid).split(':')[0].split('@')[0];
    const selfNum = String(sock?.user?.id || '').split(':')[0].split('@')[0];
    const selfLid = String(sock?.user?.lid || '').split(':')[0].split('@')[0];
    return Boolean(pNum && ((selfNum && pNum === selfNum) || (selfLid && pNum === selfLid)));
}

function extractUrl(payload) {
    if (!payload) return null;
    if (typeof payload === 'string' && /^https?:\/\//i.test(payload)) return payload;
    const list = [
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
    return list.find(u => typeof u === 'string' && /^https?:\/\//i.test(u)) || null;
}

async function searchSong(query) {
    const clean = String(query || '').trim();
    const ytMatch = clean.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i);
    if (ytMatch) {
        const vid = ytMatch[1];
        return {
            url: `https://www.youtube.com/watch?v=${vid}`,
            title: clean,
            thumbnail: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
            duration: 'N/A',
            author: 'YouTube'
        };
    }

    const endpoints = [
        `https://api.chamindu.site/api/v1/youtube/search?q=${encodeURIComponent(clean)}&api_key=${API_KEY}`,
        `https://api.siputzx.my.id/api/s/youtube?query=${encodeURIComponent(clean)}`,
        `https://api.ryzendesu.vip/api/search/yt?query=${encodeURIComponent(clean)}`
    ];

    for (const ep of endpoints) {
        try {
            const { data } = await axios.get(ep, { timeout: 15000 });
            const arr =
                data?.result?.videos ||
                data?.result?.results ||
                (Array.isArray(data?.result) ? data.result : null) ||
                data?.videos ||
                (Array.isArray(data?.data) ? data.data : null) ||
                [];
            const first = arr.find(x => x?.url || x?.videoId || x?.id);
            if (first) {
                const url = first.url || `https://www.youtube.com/watch?v=${first.videoId || first.id}`;
                const vid = url.match(/(?:v=|\/)([A-Za-z0-9_-]{11})/)?.[1] || first.videoId || first.id;
                return {
                    url,
                    title: first.title || clean,
                    thumbnail: first.thumbnail || first.image || (vid ? `https://i.ytimg.com/vi/${vid}/hqdefault.jpg` : null),
                    duration: first.duration || first.timestamp || 'N/A',
                    author: first.author?.name || first.channel?.name || first.channel || 'YouTube'
                };
            }
        } catch (_) {}
    }

    throw new Error('No song results found from search APIs');
}

async function fetchMp3Buffer(videoUrl) {
    const eps = [
        `https://api.chamindu.site/api/v1/youtube/mp3?url=${encodeURIComponent(videoUrl)}&quality=320kbps&api_key=${API_KEY}`,
        `https://api.chamindu.site/api/v1/youtube/mp3?url=${encodeURIComponent(videoUrl)}&api_key=${API_KEY}`
    ];

    let dlUrl = null;
    let lastErr = 'Could not get MP3 download link';

    for (const ep of eps) {
        try {
            const { data } = await axios.get(ep, { timeout: 25000 });
            dlUrl = extractUrl(data);
            if (dlUrl) break;
            if (data?.message || data?.error) lastErr = data.message || data.error;
        } catch (e) {
            lastErr = e.message;
        }
    }

    if (!dlUrl) throw new Error(lastErr);

    const res = await axios.get(dlUrl, {
        responseType: 'arraybuffer',
        timeout: 45000,
        headers: { 'User-Agent': 'Mozilla/5.0' }
    });

    const buf = Buffer.from(res.data);
    if (!buf || buf.length < 1024) {
        throw new Error('Downloaded audio file is empty or invalid');
    }
    return buf;
}

async function toPtt(mp3Buf) {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const inF = path.join(os.tmpdir(), `s_in_${id}.mp3`);
    const outF = path.join(os.tmpdir(), `s_out_${id}.ogg`);

    await fs.writeFile(inF, mp3Buf);
    try {
        await new Promise((resolve, reject) => {
            ffmpeg(inF)
                .audioCodec('libopus')
                .audioChannels(1)
                .audioFrequency(48000)
                .format('ogg')
                .on('end', resolve)
                .on('error', reject)
                .save(outF);
        });
        return await fs.readFile(outF);
    } finally {
        await fs.remove(inF).catch(() => {});
        await fs.remove(outF).catch(() => {});
    }
}

function attachListener(sock) {
    if (!sock?.ev || boundSockets.has(sock)) return;
    boundSockets.add(sock);

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify') return;
        const botKey = getBotKey(sock);

        for (const msg of messages) {
            try {
                if (!msg?.message || !msg?.key?.remoteJid) continue;
                const m = msg.message.ephemeralMessage?.message || msg.message;
                const choice = (m.conversation || m.extendedTextMessage?.text || '').trim();
                if (!['1', '2', '3'].includes(choice)) continue;

                const { stanzaId, participant } = getQuotedContext(msg);
                if (!stanzaId) continue;

                const chatId = msg.key.remoteJid;
                const cardKey = `${botKey}:${chatId}:${stanzaId}`;
                const item = pendingByCard.get(cardKey);

                // Only answer if the quoted message belongs to THIS bot and is in pendingByCard
                if (!item || !isMessageFromThisBot(sock, participant)) continue;
                if (Date.now() - item.at > 10 * 60 * 1000) {
                    pendingByCard.delete(cardKey);
                    continue;
                }

                await sock.sendMessage(chatId, { react: { text: '⬇️', key: msg.key } }).catch(() => {});

                const mp3 = await fetchMp3Buffer(item.url);
                const safeTitle = (item.title || 'HESHAN_OFC_SONG').replace(/[\\/:*?"<>|]/g, '').slice(0, 80);

                if (choice === '1') {
                    await sock.sendMessage(chatId, {
                        audio: mp3,
                        mimetype: 'audio/mpeg',
                        fileName: `${safeTitle}.mp3`
                    }, { quoted: msg });
                } else if (choice === '2') {
                    await sock.sendMessage(chatId, {
                        document: mp3,
                        mimetype: 'audio/mpeg',
                        fileName: `${safeTitle}.mp3`,
                        caption: `🎵 *${item.title}*\n🎧 _320kbps HQ • ${item.botName}_\n\n${FOOTER}`
                    }, { quoted: msg });
                } else if (choice === '3') {
                    const ptt = await toPtt(mp3);
                    await sock.sendMessage(chatId, {
                        audio: ptt,
                        mimetype: 'audio/ogg; codecs=opus',
                        ptt: true
                    }, { quoted: msg });
                }

                await sock.sendMessage(chatId, { react: { text: '✅', key: msg.key } }).catch(() => {});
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
    category: 'media',
    description: 'Search and download YouTube songs (1: MP3, 2: Document, 3: Voice Note)',
    attach: attachListener,
    async execute({ sock, msg, text, from, settings, reply, react }) {
        attachListener(sock);

        if (!text) {
            return reply(`🎵 *${settings.botName} MUSIC DOWNLOADER*\n\nUsage: *${settings.prefix}song <song name or YouTube link>*\n\n${FOOTER}`);
        }

        await react('🎶');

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
                    sentCard = await sock.sendMessage(from, {
                        image: { url: info.thumbnail },
                        caption: cardText
                    }, { quoted: msg });
                } catch (_) {}
            }

            if (!sentCard) {
                sentCard = await sock.sendMessage(from, { text: cardText }, { quoted: msg });
            }

            const cardId = sentCard?.key?.id;
            if (cardId) {
                const botKey = getBotKey(sock);
                pendingByCard.set(`${botKey}:${from}:${cardId}`, {
                    url: info.url,
                    title: info.title,
                    botName: settings.botName,
                    at: Date.now()
                });
            }
        } catch (err) {
            console.error('[song]', err.message);
            await react('❌');
            await reply(`❌ *Song Error:* ${err.message}\n\n${FOOTER}`);
        }
    }
};
