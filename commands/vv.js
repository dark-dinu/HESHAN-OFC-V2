const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const { unwrap } = require('../lib/utils');

module.exports = {
    name: 'vv',
    aliases: ['viewonce', 'readvo', 'rvo', 'openvo'],
    category: 'media',
    description: 'Reveal View-Once images, videos and voice notes (reply to one)',
    async execute({ sock, msg, settings, from, reply, react }) {
        const ctx = msg.message?.extendedTextMessage?.contextInfo
            || unwrap(msg.message)?.extendedTextMessage?.contextInfo;
        const quoted = unwrap(ctx?.quotedMessage);

        const media =
            (quoted?.imageMessage && { kind: 'image', m: quoted.imageMessage }) ||
            (quoted?.videoMessage && { kind: 'video', m: quoted.videoMessage }) ||
            (quoted?.audioMessage && { kind: 'audio', m: quoted.audioMessage });

        if (!media) {
            return reply(`👁️ Reply to a View-Once photo / video / voice note with *${settings.prefix}vv*`);
        }

        await react('👁️');
        try {
            const stream = await downloadContentFromMessage(media.m, media.kind);
            const chunks = [];
            for await (const c of stream) chunks.push(c);
            const buffer = Buffer.concat(chunks);
            if (!buffer.length) throw new Error('empty media (already expired)');

            if (media.kind === 'audio') {
                await sock.sendMessage(from, { audio: buffer, mimetype: media.m.mimetype || 'audio/ogg; codecs=opus', ptt: Boolean(media.m.ptt) }, { quoted: msg });
            } else {
                await sock.sendMessage(from, {
                    [media.kind]: buffer,
                    caption: media.m.caption || `_Revealed by ${settings.botName}_`
                }, { quoted: msg });
            }
            await react('✅');
        } catch (err) {
            console.error('[vv]', err.message);
            await reply(`❌ Failed to open the View-Once media: ${err.message}`);
        }
    }
};
