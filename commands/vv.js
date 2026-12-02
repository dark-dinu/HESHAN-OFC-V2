const { downloadContentFromMessage } = require('@whiskeysockets/baileys');

module.exports = {
    name: 'vv',
    aliases: ['viewonce', 'readvo'],
    description: 'Reveal View-Once images and videos',
    async execute({ sock, msg, settings }) {
        const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
        const viewOnce =
            quoted?.viewOnceMessageV2?.message ||
            quoted?.viewOnceMessage?.message ||
            quoted?.viewOnceMessageV2Extension?.message ||
            quoted;

        const isImage = !!viewOnce?.imageMessage;
        const isVideo = !!viewOnce?.videoMessage;

        if (!isImage && !isVideo) {
            return await sock.sendMessage(msg.key.remoteJid, {
                text: `👁️ Reply to a View-Once photo or video with *${settings.prefix}vv*`
            }, { quoted: msg });
        }

        await sock.sendMessage(msg.key.remoteJid, { react: { text: '👁️', key: msg.key } });

        try {
            const type = isImage ? 'image' : 'video';
            const media = isImage ? viewOnce.imageMessage : viewOnce.videoMessage;
            const stream = await downloadContentFromMessage(media, type);

            let buffer = Buffer.from([]);
            for await (const chunk of stream) {
                buffer = Buffer.concat([buffer, chunk]);
            }

            await sock.sendMessage(msg.key.remoteJid, {
                [type]: buffer,
                caption: media.caption || `_Revealed by ${settings.botName}_`
            }, { quoted: msg });
        } catch (err) {
            console.error('[vv]', err);
            await sock.sendMessage(msg.key.remoteJid, { text: '❌ Failed to unlock View-Once media.' }, { quoted: msg });
        }
    }
};
