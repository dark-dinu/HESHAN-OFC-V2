const fs = require('fs-extra');
const path = require('path');
const os = require('os');
const ffmpeg = require('fluent-ffmpeg');
const ffmpegPath = require('ffmpeg-static');
const webp = require('node-webpmux');
const { unwrap } = require('../lib/utils');

ffmpeg.setFfmpegPath(ffmpegPath);

const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';

function getMediaTarget(msg) {
    const inner = unwrap(msg.message || {});
    const ctx =
        inner.extendedTextMessage?.contextInfo ||
        inner.imageMessage?.contextInfo ||
        inner.videoMessage?.contextInfo ||
        inner.audioMessage?.contextInfo ||
        inner.documentMessage?.contextInfo ||
        {};

    const quotedRaw = ctx.quotedMessage ? unwrap(ctx.quotedMessage) : null;

    const currentMedia =
        inner.videoMessage ? { mtype: 'videoMessage', msg: inner.videoMessage }
        : inner.imageMessage ? { mtype: 'imageMessage', msg: inner.imageMessage }
        : inner.audioMessage ? { mtype: 'audioMessage', msg: inner.audioMessage }
        : null;

    const quotedMedia =
        quotedRaw?.videoMessage ? { mtype: 'videoMessage', msg: quotedRaw.videoMessage }
        : quotedRaw?.imageMessage ? { mtype: 'imageMessage', msg: quotedRaw.imageMessage }
        : quotedRaw?.audioMessage ? { mtype: 'audioMessage', msg: quotedRaw.audioMessage }
        : quotedRaw?.stickerMessage ? { mtype: 'stickerMessage', msg: quotedRaw.stickerMessage }
        : null;

    return { currentMedia, quotedMedia };
}

function hasAudioStream(filePath) {
    return new Promise((resolve) => {
        ffmpeg.ffprobe(filePath, (err, metadata) => {
            if (err || !metadata?.streams) return resolve(false);
            resolve(metadata.streams.some(s => s.codec_type === 'audio'));
        });
    });
}

function videoToAnimatedWebp(inputPath, outputPath, maxDuration = 8) {
    return new Promise((resolve, reject) => {
        ffmpeg(inputPath)
            .setDuration(maxDuration)
            .outputOptions([
                '-vcodec', 'libwebp',
                '-vf', 'scale=512:512:force_original_aspect_ratio=increase,crop=512:512,fps=15',
                '-loop', '0',
                '-preset', 'default',
                '-an',
                '-vsync', '0',
                '-quality', '75'
            ])
            .toFormat('webp')
            .on('end', resolve)
            .on('error', reject)
            .save(outputPath);
    });
}

function imageToWebp(inputPath, outputPath) {
    return new Promise((resolve, reject) => {
        ffmpeg(inputPath)
            .outputOptions([
                '-vcodec', 'libwebp',
                '-vf', 'scale=512:512:force_original_aspect_ratio=increase,crop=512:512',
                '-loop', '0',
                '-preset', 'picture',
                '-an',
                '-quality', '80'
            ])
            .toFormat('webp')
            .on('end', resolve)
            .on('error', reject)
            .save(outputPath);
    });
}

function extractOpusAudio(inputPath, outputPath, maxDuration = 8) {
    return new Promise((resolve, reject) => {
        ffmpeg(inputPath)
            .setDuration(maxDuration)
            .noVideo()
            .audioCodec('libopus')
            .audioChannels(1)
            .audioFrequency(48000)
            .audioBitrate('64k')
            .format('ogg')
            .on('end', resolve)
            .on('error', reject)
            .save(outputPath);
    });
}

async function addExifAndSoundChunk(webpPath, audioBuffer, packname, author) {
    const img = new webp.Image();
    await img.load(webpPath);

    // Build WhatsApp EXIF metadata
    const json = {
        'sticker-pack-id': `heshan-ofc-${Date.now()}`,
        'sticker-pack-name': packname,
        'sticker-pack-publisher': author,
        'emojis': ['🎵', '🔥']
    };
    const exifAttr = Buffer.from([
        0x49, 0x49, 0x2A, 0x00, 0x08, 0x00, 0x00, 0x00,
        0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00,
        0x00, 0x00, 0x16, 0x00, 0x00, 0x00
    ]);
    const jsonBuff = Buffer.from(JSON.stringify(json), 'utf-8');
    const exif = Buffer.concat([exifAttr, jsonBuff]);
    exif.writeUIntLE(jsonBuff.length, 14, 4);
    img.exif = exif;

    // Attach sound payload chunk if audio buffer is present
    if (audioBuffer && audioBuffer.length > 0 && typeof img.setChunk === 'function') {
        try {
            img.setChunk('AUDI', audioBuffer);
        } catch (_) {}
    }

    const outPath = `${webpPath}_final.webp`;
    await img.save(outPath);
    return outPath;
}

module.exports = {
    name: 'sticker',
    aliases: ['s', 'soundsticker', 'sstick', 'take'],
    description: 'Create stickers & sound stickers from any video, image, or audio',
    async execute({ sock, msg, args, from, settings, reply, react }) {
        const modeArg = (args[0] || '').toLowerCase();
        const forceSound =
            modeArg === 'sound' ||
            modeArg === 'audio' ||
            ['soundsticker', 'sstick'].includes(
                (msg.message?.conversation || msg.message?.extendedTextMessage?.text || '')
                    .slice(settings.prefix.length)
                    .trim()
                    .split(/\s+/)[0]
                    .toLowerCase()
            );

        const { currentMedia, quotedMedia } = getMediaTarget(msg);
        const media = quotedMedia || currentMedia;

        if (!media) {
            return reply(
                `🎨 *${settings.botName} STICKER & SOUND STICKER*\n\n` +
                `• Reply to a *Video* with *${settings.prefix}s* (or *${settings.prefix}soundsticker*) to make a *Sound Sticker*\n` +
                `• Reply to an *Image* or *Sticker* with *${settings.prefix}s*\n` +
                `• Add custom pack: *${settings.prefix}s PackName|Author*\n\n${FOOTER}`
            );
        }

        await react('🎧');

        const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const rawIn = path.join(os.tmpdir(), `st_in_${stamp}`);
        const webpOut = path.join(os.tmpdir(), `st_out_${stamp}.webp`);
        const oggOut = path.join(os.tmpdir(), `st_aud_${stamp}.ogg`);
        let finalWebp = null;

        try {
            const buffer = await sock.downloadMediaMessage(media);
            if (!buffer || buffer.length < 256) {
                throw new Error('Could not download media buffer');
            }

            await fs.writeFile(rawIn, buffer);

            const customText = args.join(' ');
            const [customPack, customAuthor] = customText.includes('|')
                ? customText.split('|').map(x => x.trim())
                : [null, null];

            const packname = customPack || settings.stickerPackName || settings.botName || 'HESHAN OFC';
            const author = customAuthor || settings.stickerAuthorName || 'HESHAN OFC BOT';

            let audioBuffer = null;

            if (media.mtype === 'videoMessage') {
                const hasAud = await hasAudioStream(rawIn);
                await videoToAnimatedWebp(rawIn, webpOut, 8);

                if (hasAud || forceSound) {
                    try {
                        await extractOpusAudio(rawIn, oggOut, 8);
                        if (await fs.pathExists(oggOut)) {
                            audioBuffer = await fs.readFile(oggOut);
                        }
                    } catch (_) {}
                }
            } else if (media.mtype === 'imageMessage') {
                await imageToWebp(rawIn, webpOut);
            } else if (media.mtype === 'stickerMessage') {
                await fs.copy(rawIn, webpOut);
            } else if (media.mtype === 'audioMessage') {
                await imageToWebp(rawIn, webpOut).catch(() => {});
                await extractOpusAudio(rawIn, oggOut, 8);
                if (await fs.pathExists(oggOut)) {
                    audioBuffer = await fs.readFile(oggOut);
                }
            }

            if (!(await fs.pathExists(webpOut))) {
                throw new Error('Failed to generate WebP sticker');
            }

            finalWebp = await addExifAndSoundChunk(webpOut, audioBuffer, packname, author);
            const stickerBuf = await fs.readFile(finalWebp);

            await sock.sendMessage(from, {
                sticker: stickerBuf
            }, { quoted: msg });

            // If user explicitly requested a sound sticker and audio was extracted, also provide clean audio/PTT if needed
            if (forceSound && audioBuffer && audioBuffer.length > 0 && media.mtype === 'videoMessage') {
                // Sound sticker sent above; keep output clean without spam
            }

            await react('✅');
        } catch (err) {
            console.error('[sticker]', err.message);
            await react('❌');
            await reply(`❌ *Sticker Error:* ${err.message}\n\n${FOOTER}`);
        } finally {
            for (const f of [rawIn, webpOut, oggOut, finalWebp]) {
                if (f) await fs.remove(f).catch(() => {});
            }
        }
    }
};
