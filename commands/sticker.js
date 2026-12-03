const fs = require('fs-extra');
const path = require('path');
const os = require('os');
const ffmpeg = require('fluent-ffmpeg');
const ffmpegPath = require('ffmpeg-static');
const webp = require('node-webpmux');
const { findMedia, downloadMedia, unwrap } = require('../lib/utils');

ffmpeg.setFfmpegPath(ffmpegPath);
const FOOTER = '> *ᴩᴏᴡᴇᴇʀ ʙY ʜᴇꜱʜᴀɴ ᴏꜰᴄ*';

async function addExif(webpBuffer, packname, author) {
    const img = new webp.Image();
    await img.load(webpBuffer);
    const json = {
        'sticker-pack-id': 'heshan.ofc.md',
        'sticker-pack-name': packname || 'HESHAN OFC',
        'sticker-pack-publisher': author || 'HESHAN OFC'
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
    return img.save(null);
}

function mediaToWebp(inputBuf, isVideo) {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const inFile = path.join(os.tmpdir(), `stk_in_${id}.${isVideo ? 'mp4' : 'jpg'}`);
    const outFile = path.join(os.tmpdir(), `stk_out_${id}.webp`);

    return new Promise((resolve, reject) => {
        fs.writeFileSync(inFile, inputBuf);
        const cmd = ffmpeg(inFile);
        if (isVideo) {
            cmd.outputOptions([
                '-vcodec', 'libwebp',
                '-vf', "scale='min(512,iw)':'min(512,ih)':force_original_aspect_ratio=decrease,fps=12",
                '-loop', '0',
                '-preset', 'default',
                '-an',
                '-vsync', '0'
            ]);
        } else {
            cmd.outputOptions([
                '-vcodec', 'libwebp',
                '-vf', "scale='min(512,iw)':'min(512,ih)':force_original_aspect_ratio=decrease"
            ]);
        }
        cmd.on('end', () => {
            try {
                const out = fs.readFileSync(outFile);
                fs.removeSync(inFile);
                fs.removeSync(outFile);
                resolve(out);
            } catch (e) { reject(e); }
        }).on('error', (e) => {
            try { fs.removeSync(inFile); } catch (_) {}
            try { fs.removeSync(outFile); } catch (_) {}
            reject(e);
        }).save(outFile);
    });
}

function audioToOggSticker(audioBuf) {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const inFile = path.join(os.tmpdir(), `snd_in_${id}.mp3`);
    const outFile = path.join(os.tmpdir(), `snd_out_${id}.ogg`);

    return new Promise((resolve, reject) => {
        fs.writeFileSync(inFile, audioBuf);
        ffmpeg(inFile)
            .audioCodec('libopus')
            .audioChannels(1)
            .audioFrequency(48000)
            .format('ogg')
            .on('end', () => {
                try {
                    const out = fs.readFileSync(outFile);
                    fs.removeSync(inFile);
                    fs.removeSync(outFile);
                    resolve(out);
                } catch (e) { reject(e); }
            })
            .on('error', (e) => {
                try { fs.removeSync(inFile); } catch (_) {}
                try { fs.removeSync(outFile); } catch (_) {}
                reject(e);
            })
            .save(outFile);
    });
}

const stickerCmd = {
    name: 'sticker',
    aliases: ['s', 'stiker', 'stk'],
    category: 'media',
    description: 'Convert image or short video to sticker',
    async execute({ sock, msg, from, settings, reply, react }) {
        const media = findMedia(msg);
        if (!media || !['imageMessage', 'videoMessage'].includes(media.type)) {
            return reply(`❌ Reply to an image or video with *${settings.prefix}sticker*\n\n${FOOTER}`);
        }
        await react('🎨');
        const buf = await downloadMedia(media);
        const rawWebp = await mediaToWebp(buf, media.type === 'videoMessage');
        const finalWebp = await addExif(rawWebp, settings.botName, 'HESHAN OFC');
        await sock.sendMessage(from, { sticker: finalWebp }, { quoted: msg });
        await react('✅');
    }
};

const soundStickerCmd = {
    name: 'soundsticker',
    aliases: ['sstick', 'voicesticker', 'audsticker'],
    category: 'media',
    description: 'Convert audio/voice to sound sticker',
    async execute({ sock, msg, from, settings, reply, react }) {
        const media = findMedia(msg);
        if (!media || media.type !== 'audioMessage') {
            return reply(`❌ Reply to an audio/voice message with *${settings.prefix}soundsticker*\n\n${FOOTER}`);
        }
        await react('🔊');
        const buf = await downloadMedia(media);
        const ogg = await audioToOggSticker(buf);
        await sock.sendMessage(from, { audio: ogg, mimetype: 'audio/ogg; codecs=opus', ptt: false }, { quoted: msg });
        await react('✅');
    }
};

const toImgCmd = {
    name: 'toimg',
    aliases: ['toimage', 'png'],
    category: 'media',
    description: 'Convert sticker to image',
    async execute({ sock, msg, from, settings, reply, react }) {
        const media = findMedia(msg);
        if (!media || media.type !== 'stickerMessage') {
            return reply(`❌ Reply to a sticker with *${settings.prefix}toimg*\n\n${FOOTER}`);
        }
        await react('🖼️');
        const buf = await downloadMedia(media);
        await sock.sendMessage(from, { image: buf, caption: `${FOOTER}` }, { quoted: msg });
        await react('✅');
    }
};

const vvCmd = {
    name: 'vv',
    aliases: ['viewonce', 'rvo', 'openvo'],
    category: 'tools',
    description: 'Unlock ViewOnce media',
    async execute({ sock, msg, from, settings, reply, react }) {
        const ctx = msg.message?.extendedTextMessage?.contextInfo;
        const quoted = unwrap(ctx?.quotedMessage);
        if (!quoted) return reply(`❌ Reply to a ViewOnce message with *${settings.prefix}vv*\n\n${FOOTER}`);
        await react('🔓');
        await sock.copyNForward(from, {
            key: { remoteJid: from, id: ctx.stanzaId, participant: ctx.participant, fromMe: false },
            message: quoted
        }, false, { readViewOnce: true });
        await react('✅');
    }
};

module.exports = [stickerCmd, soundStickerCmd, toImgCmd, vvCmd];
