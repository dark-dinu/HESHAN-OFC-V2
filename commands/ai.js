const axios = require('axios');

module.exports = {
    name: 'ai',
    aliases: ['gpt', 'ask', 'bot'],
    description: 'Ask anything from AI Assistant',
    async execute({ sock, msg, text, settings }) {
        if (!text) {
            return await sock.sendMessage(msg.key.remoteJid, {
                text: `🤖 Usage: *${settings.prefix}ai <your question>*`
            }, { quoted: msg });
        }

        await sock.sendMessage(msg.key.remoteJid, { react: { text: '🧠', key: msg.key } });

        try {
            const res = await axios.get(`https://text.pollinations.ai/${encodeURIComponent(text)}`, {
                timeout: 25000
            });
            const answer = String(res.data || '').trim();

            await sock.sendMessage(msg.key.remoteJid, {
                text: `🤖 *${settings.botName} AI*\n\n${answer}`
            }, { quoted: msg });
        } catch (err) {
            console.error('[ai]', err);
            await sock.sendMessage(msg.key.remoteJid, { text: '❌ AI service is busy right now. Try again.' }, { quoted: msg });
        }
    }
};
