const googleTTS = require('google-tts-api');

module.exports = {
    name: 'tts',
    aliases: ['say', 'voice'],
    description: 'Convert text into a voice note (supports en & si)',
    async execute({ sock, msg, args, settings }) {
        if (args.length === 0) {
            return await sock.sendMessage(msg.key.remoteJid, {
                text: `🗣️ Usage:\n• *${settings.prefix}tts Hello everyone*\n• *${settings.prefix}tts si කොහොමද යාලුවනේ*`
            }, { quoted: msg });
        }

        let lang = 'en';
        let content = args.join(' ');

        if (args[0].length === 2 && args.length > 1) {
            lang = args[0].toLowerCase();
            content = args.slice(1).join(' ');
        }

        await sock.sendMessage(msg.key.remoteJid, { react: { text: '🎙️', key: msg.key } });

        try {
            const url = googleTTS.getAudioUrl(content.slice(0, 200), {
                lang,
                slow: false,
                host: 'https://translate.google.com'
            });

            await sock.sendMessage(msg.key.remoteJid, {
                audio: { url },
                mimetype: 'audio/mp4',
                ptt: true
            }, { quoted: msg });
        } catch (err) {
            console.error('[tts]', err);
            await sock.sendMessage(msg.key.remoteJid, { text: '❌ Failed to generate voice note.' }, { quoted: msg });
        }
    }
};
