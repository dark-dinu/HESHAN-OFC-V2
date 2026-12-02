const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const { Sticker, StickerTypes } = require('wa-sticker-formatter');

module.exports = {
    name: 'sticker',
    aliases: ['s', 'stiker'],
    description: 'Convert an image or short video into a WhatsApp sticker',
    async execute({ sock, msg, settings }) {
        const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
        const targetMsg = quoted || msg.message;

        const isImage = !!targetMsg?.imageMessage;
        const isVideo = !!targetMsg?.videoMessage;

        if (!isImage && !isVideo) {
            return await sock.sendMessage(msg.key.remoteJid, {
                text: `🖼️ Reply to an image or short video with *${settings.prefix}sticker*`
            }, { quoted: msg });
        }

        await sock.sendMessage(msg.key.remoteJid, { react: { text: '✨', key: msg.key } });

        try {
            const mediaType = isImage ? 'image' : 'video';
            const mediaData = isImage ? targetMsg.imageMessage : targetMsg.videoMessage;

            const stream = await downloadContentFromMessage(mediaData, mediaType);
            let buffer = Buffer.from([]);
            for await (const chunk of stream) {
                buffer = Buffer.concat([buffer, chunk]);
            }

            const sticker = new Sticker(buffer, {
                pack: settings.botName || 'HESHAN OFC',
                author: 'HESHAN OFC BOT',
                type: StickerTypes.FULL,
                quality: 70
            });

            const stickerBuffer = await sticker.toBuffer();
            await sock.sendMessage(msg.key.remoteJid, { sticker: stickerBuffer }, { quoted: msg });
        } catch (err) {
            console.error('[sticker]', err);
            await sock.sendMessage(msg.key.remoteJid, { text: '❌ Failed to create sticker.' }, { quoted: msg });
        }
    }
};
